# Studio backend

The Django service behind Studio: accounts, and next private projects and
studies (#87), sign-in (#88) and simulation jobs (#89). It follows the
[architecture](../docs/rebuild/architecture.md).

What it does today:

- Accounts, each linked to one or more external identities (IdP issuer plus a
  stable subject). The first validated sign-in creates the account, and later
  ones reuse it (`accounts/identity.py`).
- `GET /api/health` answers when the process is up. `GET /api/ready` answers
  200 only when PostgreSQL is reachable and every migration is applied.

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

Migrations never run when a container starts. Run them as a deliberate release
step. Pull requests that change `backend/` run the **Backend checks** workflow:
ruff, a missing-migration check and the tests against PostgreSQL.
