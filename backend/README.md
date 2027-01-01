# Studio backend

The Django service behind Studio: accounts and SAML sign-in, private projects
and studies, and study runs carried out by workers. See [how Studio works](../docs/architecture.md)
for how the parts fit.

What it does today:

- Accounts, each linked to one or more external identities (IdP issuer plus a
  stable subject). The first validated sign-in creates the account, and later
  ones reuse it (`accounts/identity.py`).
- Private projects and saved studies, each owned by one account. Another
  account's project answers 404, as if it did not exist. Project updates carry
  the revision they were based on, and a stale one answers 409.
- Display settings per account.
- Constructions students make in the Material Database (`constructions/`): a
  building type's constructions with one building part changed. EPSM Data,
  installed at the worker's pin, builds and checks every value
  (`constructions/authoring.py`); Studio adds no physics rules. Saved ones are
  private to their account, like projects.
- Real buildings on the map (`lake/`): a read-only search of the EPSM data lake
  (epsm_db) when `STUDIO_LAKE_URL` is set. See
  [building data](../docs/deployment/compose.md#building-data).
- Footprints students draw (`footprints/`): EPSM Core, installed at the
  worker's pin, reads the outline and extrudes it with the storeys and storey
  height, the same steps Workflows takes for a drawn building. The answer is
  Core's figures or Core's message; Studio adds no geometry rules.
- The open catalogue (`catalogue/`): EPSM Data for anyone, without signing in
  and for reading only. It is its own API with no way to reach accounts or
  saved work. See [the open catalogue API](../docs/catalogue-api.md).
- `GET /api/health` answers when the process is up. `GET /api/ready` answers
  200 only when PostgreSQL is reachable and every migration is applied.

## API

JSON under `/api`, signed in with the Django session cookie. Writes need the
`X-CSRFToken` header, from the `csrftoken` cookie that `GET /api/csrf` sets.
Errors are `{"code": ..., "message": ...}`, where `code` is `AUTH_REQUIRED`,
`NOT_FOUND`, `REVISION_CONFLICT` or `INVALID_INPUT` and `message` can be shown
to the user.

| Method and path | Does |
| --- | --- |
| `GET /api/sign-in` | Available ways to sign in |
| `GET /api/session`, `POST /api/session/sign-out` | Who is signed in, sign out |
| `GET`, `PATCH /api/settings` | Display settings |
| `GET`, `POST /api/projects` | List and create projects |
| `GET`, `PATCH`, `DELETE /api/projects/{id}` | One project (`PATCH` needs `expectedRevision`) |
| `GET`, `POST /api/projects/{id}/studies` | List and create studies (`recipeId`, `document`) |
| `GET`, `PUT`, `DELETE /api/projects/{id}/studies/{studyId}` | One study |
| `POST /api/projects/{id}/studies/{studyId}/runs` | Start a run of the study as it is now |
| `GET /api/projects/{id}/studies/{studyId}/runs` | The study's runs, newest first |
| `GET /api/runs/{runId}` | One run: status, reason, cases done, package versions |
| `POST /api/runs/{runId}/cancel`, `POST /api/runs/{runId}/retry` | Cancel a run; run its failed and unfinished cases again |
| `GET /api/runs/{runId}/cases` | One row per case: building, version, engine, status or reason, delivered energy, and Boverket's energy class from EPSM (or why there is none) |
| `GET /api/runs/{runId}/results.xlsx` | The results as an Excel workbook (`runs/workbook.py`): the table, then one sheet per hourly result with the hours down and one column per case |
| `GET /api/runs/{runId}/results.csv` | The same as CSV, energy in kWh per year |
| `GET /api/runs/{runId}/files.zip` | The saved evaluation bundles of the finished cases |
| `POST /api/constructions/check` | Apply layer edits to one building part of a building type (`archetype`, `state`, `part`, `edits`) and return its layers and U-value, or EPSM Data's message |
| `GET`, `POST /api/constructions` | List and save constructions (`name` plus the edits); the server rebuilds the set from the edits |
| `PATCH`, `DELETE /api/constructions/{id}` | Rename or delete one |
| `GET /api/buildings/source` | Whether this server is connected to the data lake |
| `GET /api/buildings?west=&south=&east=&north=` | The real buildings that touch a box in degrees: outline, height, construction year and use. At most 4 km² and 1,500 buildings |
| `POST /api/footprints/check` | Check a drawn outline in local metres (`exterior`, `holes`, `storeys`, `storeyHeightM`) and return EPSM Core's footprint area, perimeter, floor area, volume and height, or Core's message |
| `GET /api/catalogue/...`, `GET /api/constructions/`, `GET /api/materials/` | The open catalogue, no sign-in. The last two, with the final slash, are the old EPSM's addresses. See [the open catalogue API](../docs/catalogue-api.md) |
| `GET /api/dev/accounts`, `POST /api/dev/sign-in` | Example accounts, development and test only |

A study document is checked for its shape (`epsm-study-spec/1`, a name, an
`epsm-workflow/1` workflow, at most 2 MB) before it is saved. The worker
checks it against the EPSM packages when the run starts, and a study that isn't
ready fails with the reason epsm_workflows gives.

## Runs and workers

Starting a run copies the study document into a `Run` row and queues it in the
same transaction (`runs/`). Workers in the worker image (`worker/Dockerfile`)
pick runs up with `python manage.py procrastinate worker --queues runs`, and
carry them out through epsm_workflows: the study is prepared into a plan
directory, then each case runs in its own process with a time limit.

- **Queue:** [Procrastinate](https://procrastinate.readthedocs.io/), which keeps
  jobs in PostgreSQL, so there is no Redis to run. The rest of the backend uses
  only `runs.queues.run_queue()`, so changing queue means one new class and the
  `STUDIO_RUN_QUEUE` setting.
- **A worker dies:** finished cases stay in the plan directory. Every two
  minutes a periodic job requeues runs whose worker stopped sending heartbeats,
  and the next worker carries on from the first unfinished case.
- **Cancel:** a waiting run stops at once; a running one stops after its current
  case. **Retry** reruns only failed and unfinished cases.
- **Limits:** runs waiting or running per person, cases per run, and time per
  case, all set below.
- Each run records the EPSM package versions that carried it out.
- **Results:** after each case the worker stores one `RunCase` row per case:
  its building, version, engine and weather, how it went, and the energy
  summary read from the case's saved evaluation bundle (delivered energy per
  carrier and the annual total, which follows `epsm.EnergyResult` and is empty
  for incomplete or part-year results). The bundles stay in the run's
  directory. The backend serves them as a zip only to the run's owner, so it
  mounts the runs volume read-only. They are never public static files.
- **Weather:** a study names a year of SMHI measured weather at the project's
  location. The worker fetches it with smhi2epw when the run starts, so worker
  containers need outbound HTTPS to `opendata-download-metobs.smhi.se`,
  `opendata-download-metanalys.smhi.se` and, for gaps, `archive-api.open-meteo.com`.

The worker image installs the EPSM packages pinned in
`worker/epsm-packages.json`: dev revisions tested together for Studio's drawn
buildings (the file's comment says which). All of those repositories are
public, so the build needs no token. When you change a pin, install the pinned
packages and run `scripts/export_output_catalogue.py` and
`scripts/update_data_catalogue.py`, so the Outputs step and the Material
Database match what the worker runs. `scripts/update_municipalities.py` writes
the project page's municipality list from epsm_db and epsm_data.

Each case's energy class comes from epsm's `EnergyResult.energy_class`, with
the building's type from the study and the project's municipality, which the
run copies into its document as `site.municipality_code`. Studio does no energy
arithmetic. A worker whose epsm has no `energy_class` says so on each case
instead of giving a class.

## Configuration

All settings come from environment variables (`studio/settings.py`):

| Variable | Needed on | Meaning |
| --- | --- | --- |
| `STUDIO_ENV` | all | `development`, `test`, `staging` or `production` |
| `DJANGO_SECRET_KEY` | staging, production | Session signing key |
| `DJANGO_ALLOWED_HOSTS` | staging, production | Comma-separated host names |
| `DATABASE_URL` | staging, production | `postgres://user:password@host:5432/name` |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | when served over HTTPS | For example `https://epsm.chalmers.se` |
| `STUDIO_RUNS_DIR` | worker | Where plan directories are kept (`/data/runs` in the images) |
| `STUDIO_WEATHER_EPW` | development, test only | Path to an EPW used for every weather request in a run, for machines without SMHI access (see docs/deployment/journey-test.md). Staging and production refuse it |
| `STUDIO_MAX_ACTIVE_RUNS` | optional | Runs one person can have waiting or running (default 2) |
| `STUDIO_WEATHER_CACHE` | optional | Folder the worker writes downloaded SMHI data to, shared by every run. Default `<STUDIO_RUNS_DIR>/weather-cache`; must be writable by the worker |
| `STUDIO_MAX_CASES_PER_RUN` | optional | Most cases in one run, default 200. Per account: `manage.py run_limit <account> --set N` |
| `STUDIO_CASE_TIMEOUT_SECONDS` | optional | Time limit per case (default 3600) |
| `STUDIO_WORKER_CONCURRENCY` | worker | Runs one worker container carries out at once (default 2) |
| `STUDIO_RUN_SLICE_SECONDS` | optional | After this long a run gives its worker to the next waiting run and carries on later (default 120) |
| `STUDIO_PUBLIC_URL` | with SAML | The address people open, for example `https://epsm.chalmers.se` (default `http://localhost:8080`) |
| `STUDIO_SAML_IDP_METADATA` | staging, production | The identity provider's metadata, as a URL or a file path. Turns SAML on |
| `STUDIO_SAML_SP_KEY_FILE`, `STUDIO_SAML_SP_CERT_FILE` | staging, production | Studio's SAML signing key and certificate (mounted secrets) |
| `STUDIO_SAML_SUBJECT_ATTRIBUTE` | optional | The stable attribute that identifies a person (default `subject-id`, which Chalmers sends; `name_id` uses a persistent NameID) |
| `STUDIO_SAML_EMAIL_ATTRIBUTE`, `STUDIO_SAML_NAME_ATTRIBUTE` | optional | Default `mail` and `displayName` |
| `STUDIO_SAML_ENTITY_ID` | optional | Default `<STUDIO_PUBLIC_URL>/saml/metadata/` |

Staging and production refuse to start when a required variable is missing.
Secrets never go in Git or in images.

## Sign-in

SAML 2.0 through [djangosaml2](https://github.com/IdentityPython/djangosaml2)
(`accounts/saml.py`). Everything about the identity provider comes from the
variables above, so moving from the local test provider to Chalmers is a
change of configuration only. The first sign-in creates an account, keyed on
the provider's entity ID and the subject attribute, and later sign-ins reuse it.

- `/saml/login/?next=/home` starts sign-in; the frontend sends people there.
- `/saml/acs/` receives the provider's answer.
- `/saml/metadata/` is Studio's service provider metadata, for registering
  Studio with the provider (#61).
- `GET /api/sign-in` tells the frontend whether SAML is set up and whether the
  development example accounts exist.

Signing out ends the Studio session only, not the session at the provider.
The SAML session cookie is `SameSite=None` when deployed, because the provider
posts back from another site, so staging and production must use HTTPS.

To test sign-in end to end without Chalmers, add the local test provider:

```sh
docker compose -f deploy/compose.dev.yml -f deploy/compose.saml.yml up --build
```

Open http://localhost:8080 (`localhost`, not `127.0.0.1`) and sign in as
`user1` / `user1pass`.

## Run and test

Use Python 3.13, `xmlsec1` (from your package manager) and a local PostgreSQL, for example from the dev compose file:

```sh
docker compose -f deploy/compose.dev.yml up -d db
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -e '.[dev]'
python manage.py migrate
python -m pytest
```

To run everything in containers:

```sh
docker compose -f deploy/compose.dev.yml up --build
docker compose -f deploy/compose.dev.yml run --rm backend python manage.py migrate
```

Then open http://127.0.0.1:8080 and sign in with an example account.

Migrations never run when a container starts. Run them as a deliberate release
step. Pull requests that change `backend/` run the **Backend checks** workflow:
ruff, a missing-migration check and the tests against PostgreSQL.
