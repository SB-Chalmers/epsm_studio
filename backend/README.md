# Studio backend

The Django service behind Studio: accounts and SAML sign-in, private projects
and studies, and next simulation jobs (#89). It follows the
[architecture](../docs/rebuild/architecture.md).

What it does today:

- Accounts, each linked to one or more external identities (IdP issuer plus a
  stable subject). The first validated sign-in creates the account, and later
  ones reuse it (`accounts/identity.py`).
- Private projects and saved studies, each owned by one account. Another
  account's project answers 404, as if it did not exist. Project updates carry
  the revision they were based on, and a stale one answers 409.
- Display settings per account.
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
| `GET /api/dev/accounts`, `POST /api/dev/sign-in` | Example accounts, development and test only |

A study document is checked for its shape (`epsm-study-spec/1`, a name, an
`epsm-workflow/1` workflow, at most 2 MB) before it is saved. Checking it
against the EPSM packages comes with the job queue (#89).

## Configuration

All settings come from environment variables (`studio/settings.py`):

| Variable | Needed on | Meaning |
| --- | --- | --- |
| `STUDIO_ENV` | all | `development`, `test`, `staging` or `production` |
| `DJANGO_SECRET_KEY` | staging, production | Session signing key |
| `DJANGO_ALLOWED_HOSTS` | staging, production | Comma-separated host names |
| `DATABASE_URL` | staging, production | `postgres://user:password@host:5432/name` |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | when served over HTTPS | For example `https://epsm.chalmers.se` |
| `STUDIO_PUBLIC_URL` | with SAML | The address people open, for example `https://epsm.chalmers.se` (default `http://localhost:8080`) |
| `STUDIO_SAML_IDP_METADATA` | staging, production | The identity provider's metadata, as a URL or a file path. Turns SAML on |
| `STUDIO_SAML_SP_KEY_FILE`, `STUDIO_SAML_SP_CERT_FILE` | staging, production | Studio's SAML signing key and certificate (mounted secrets) |
| `STUDIO_SAML_SUBJECT_ATTRIBUTE` | optional | The stable attribute that identifies a person (default `eduPersonPrincipalName`; `name_id` uses a persistent NameID) |
| `STUDIO_SAML_EMAIL_ATTRIBUTE`, `STUDIO_SAML_NAME_ATTRIBUTE` | optional | Default `mail` and `displayName` |
| `STUDIO_SAML_ENTITY_ID` | optional | Default `<STUDIO_PUBLIC_URL>/saml2/metadata/` |

Staging and production refuse to start when a required variable is missing.
Secrets never go in Git or in images.

## Sign-in

SAML 2.0 through [djangosaml2](https://github.com/IdentityPython/djangosaml2)
(`accounts/saml.py`). Everything about the identity provider comes from the
variables above, so moving from the local test provider to Chalmers is a
change of configuration only. The first sign-in creates an account, keyed on
the provider's entity ID and the subject attribute, and later sign-ins reuse it.

- `/saml2/login/?next=/home` starts sign-in; the frontend sends people there.
- `/saml2/acs/` receives the provider's answer.
- `/saml2/metadata/` is Studio's service provider metadata, for registering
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
