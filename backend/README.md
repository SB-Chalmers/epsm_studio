# Studio backend

The Django service behind Studio: accounts, private projects and studies, and
next sign-in (#88) and simulation jobs (#89). It follows the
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

Staging and production refuse to start when a required variable is missing.
Secrets never go in Git or in images.

## Run and test

Use Python 3.13 and a local PostgreSQL, for example from the dev compose file:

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
