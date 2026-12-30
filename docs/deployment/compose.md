# Running Studio on a server

Studio runs on one host with Docker Compose: an HTTPS proxy (Caddy), the
frontend, the backend, workers and PostgreSQL. Staging and production use the
same file, [`deploy/compose.yml`](../../deploy/compose.yml), and never share
state.

## How staging and production stay apart

Each environment is its own compose project (`-p studio-staging`,
`-p studio-production`) with its own env file. Compose prefixes every
container, network and volume with the project name, so each environment has
its own database, run files and certificates. Each env file has its own
hostname, secrets, database password and image digests.

```sh
docker compose -p studio-staging    --env-file /etc/studio/staging.env    -f deploy/compose.yml up -d
docker compose -p studio-production --env-file /etc/studio/production.env -f deploy/compose.yml up -d
```

Start from [`deploy/env/staging.env.example`](../../deploy/env/staging.env.example)
and [`deploy/env/production.env.example`](../../deploy/env/production.env.example).
Keep the real files outside the repository, readable only by the deploy user
(`chmod 600`). Values marked FILL IN ON STUDIO DAY depend on the server (#61).

| Variable | Meaning |
| --- | --- |
| `STUDIO_ENV` | `staging` or `production` |
| `STUDIO_HOSTNAME` | The public name, for example `epsm.chalmers.se` |
| `STUDIO_TLS` | How the proxy gets its certificate, see [Certificates](#certificates) |
| `STUDIO_TLS_DIR` | A host directory holding certificate files, when `STUDIO_TLS` names them |
| `STUDIO_BIND_ADDRESS` | The address the proxy listens on (default `0.0.0.0`; `127.0.0.1` while installing next to another web server) |
| `STUDIO_HTTP_PORT`, `STUDIO_HTTPS_PORT` | Published ports (80 and 443 for production) |
| `STUDIO_FRONTEND_IMAGE`, `STUDIO_BACKEND_IMAGE`, `STUDIO_WORKER_IMAGE` | Images by digest, from the images workflow's job summary |
| `DJANGO_SECRET_KEY`, `POSTGRES_PASSWORD` | Generated per environment |
| `STUDIO_SAML_IDP_METADATA` | The identity provider's metadata URL |
| `STUDIO_SAML_FORM_ACTION` | The identity provider's address, allowed in the page's form-action policy |
| `STUDIO_SECRETS_DIR` | A host directory holding `saml.key` and `saml.crt`, owned by uid 10001 (the containers' user) |
| `STUDIO_WORKERS` | Worker containers (default 1); see [sizing](cutover.md#sizing-the-workers) |
| `STUDIO_WORKER_CONCURRENCY` | Runs each worker container carries out at once |

### Certificates

`STUDIO_TLS` takes one of three forms:

| Value | Use |
| --- | --- |
| An email address | Caddy gets and renews a Let's Encrypt certificate. It needs port 80 or 443 reachable from the internet. |
| `/certs/<certificate>.pem /certs/<key>.pem` | Certificate files, for example from Chalmers IT, kept in `STUDIO_TLS_DIR` (mounted read-only at `/certs`). They work on any port, so Studio can be tested under its real name before it takes over. Replace the files and restart the proxy when they are renewed. |
| `internal` | A local certificate that browsers don't trust (rehearsals only) |

Staging and production on the same host can't both publish ports 80 and 443.
The example gives staging 8080 and 8443, so on one host staging needs
certificate files (or its own IP address, or a shared front proxy).

To replace the old deployment on epsm.chalmers.se, follow the
[cutover runbook](cutover.md).

## Install, upgrade and roll back

Images are published to ghcr.io when a `v*` tag is pushed ([images](../images.md)).
[`deploy/deploy.sh`](../../deploy/deploy.sh) installs or upgrades one environment
to a released version:

```sh
deploy/deploy.sh studio-production /etc/studio/production.env 0.4.0 https://epsm.chalmers.se
```

It looks up the frontend, backend and worker digests for the tag, writes them
into the env file (keeping the old one as `production.env.previous`), pulls,
backs up (except on a first install), runs migrations, starts everything and
runs [`deploy/smoke.sh`](../../deploy/smoke.sh). The smoke test checks
`/api/health`, `/api/ready`, `/api/sign-in` and the frontend through the proxy,
and fails naming the first check that didn't pass. Run it on its own at any
time:

```sh
deploy/smoke.sh https://epsm.chalmers.se
```

The smoke test shows that the services answer. To check that a study really
runs end to end (drawn building, own construction, both engines, SMHI weather,
results and downloads), run the [journey test](journey-test.md) from your own
machine after an upgrade.

**First install.** Copy the env template (see above), fill it in, create the
secrets directory with `saml.key` and `saml.crt` (owned by uid 10001, the user
the backend and worker run as: `sudo chown -R 10001:10001 <dir>`), then run
`deploy.sh`. To rehearse an install on your own machine first, see
[rehearsal.md](rehearsal.md).

**Upgrade.** Run `deploy.sh` with the new version. Read the release notes
first: they say when a release changes the database.

**Roll back.** Put the previous env file back and deploy its digests (`-` keeps
the images in the env file):

```sh
cp /etc/studio/production.env.previous /etc/studio/production.env
deploy/deploy.sh studio-production /etc/studio/production.env - https://epsm.chalmers.se
```

If the failed version had already migrated the database, restore the backup
that `deploy.sh` took before it (below), and then deploy the previous images.

**Retire the old deployment.** See step 7 of the [cutover runbook](cutover.md).

The worker image needs outbound HTTPS to the SMHI and Open-Meteo hosts listed
in the [backend README](../../backend/README.md) for study weather. It keeps
what it downloads in `STUDIO_WEATHER_CACHE`, by default `weather-cache` on the
runs volume (`/data/runs/weather-cache`), shared by every run and left out of
backups. Studio before 16 December 2026 tried to write that cache to `/app`,
which the worker can't write, and every run failed at the weather step with
`Permission denied: '.smhi_cache'`.

## Run limits

A run may hold at most `STUDIO_MAX_CASES_PER_RUN` cases (default 200). A
study above that is refused before any case is prepared; the Run step says so
and links the [Vera guide](../vera-guide.md), which runs any size of study on
Chalmers' cluster.

To raise the limit for everyone, set `STUDIO_MAX_CASES_PER_RUN` in the env file
and run `deploy/deploy.sh` again. To raise it for one person, such as a teacher
or a researcher, run `manage.py run_limit` in the backend container. The person
must have signed in once; name them by email, user name or sign-in identity:

```sh
c() { docker compose -p studio-production --env-file /etc/studio/production.env -f deploy/compose.yml "$@"; }
c exec backend python manage.py run_limit                                  # who has their own limit
c exec backend python manage.py run_limit teacher@chalmers.se --set 1000   # one or more accounts
c exec backend python manage.py run_limit teacher@chalmers.se --default    # back to the default
```

A higher limit takes the same worker time: runs take turns, so one large run
doesn't hold up a class, but the class's results wait for the total.

## Building data

**Select from map** finds real buildings when the server is connected to the
EPSM data lake (epsm_db). Without it, the map shows 12 example buildings and
says they are made up.

Set `STUDIO_LAKE_URL` in the env file and start the backend again:

```bash
STUDIO_LAKE_URL=postgres://<account>:<password>@<host>:<port>/<database>
```

- **Give Studio its own account that can only read.** The lake's administrator
  creates it and runs epsm_db's `Lake.grant_reader` for it. Never use a person's
  account or the lake's owner.
- **The backend container must reach the lake's port.** Open a route to that port
  only. Add `?sslmode=require` unless the route itself is encrypted.
- Studio reads outlines, heights, construction years and building uses. It does
  not read owners, addresses or energy certificates. Check that everyone who can
  sign in may see this data.
- One search covers at most 4 km² and 1,500 buildings, and gives up after 15
  seconds. When the lake is off, the page says so. Existing projects keep working,
  because the chosen buildings are copied into them.

## Backups

```sh
deploy/backup.sh  studio-production /etc/studio/production.env /var/backups/studio
deploy/restore.sh studio-production /etc/studio/production.env /var/backups/studio/studio-production-<time>
```

A backup is a folder with `database.dump` (`pg_dump`, custom format),
`runs.tar.gz` (the run files) and `SHA256SUMS`. Restore checks the checksums,
stops the backend and workers, replaces the database and run files, and starts
them again. Copy backups off the host. How often to back up, and where to,
is decided with the server (#61).

## Rehearsed locally

On 14 Dec 2026, staging (`staging.localhost`, ports 18080/18443) and production
(`localhost`, 28080/28443) ran side by side from locally built images, with
`STUDIO_TLS=internal`. Both answered `/api/ready` through their proxies. A
project created in staging did not appear in production. A queued run went
from the staging backend to the staging worker. A staging backup was taken, the
project and run files were deleted, and the restore brought both back.

On 15 Dec 2026, `deploy.sh` with `-` (locally built images, `STUDIO_SKIP_PULL=1`)
did a first install of a fresh project, then an upgrade that took a backup
first. The smoke test passed both times and failed, naming `/api/health`, once
the backend was stopped. Looking up digests by tag needs published images, so
that part runs on the first release.
