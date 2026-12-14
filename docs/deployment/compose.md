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
| `STUDIO_TLS` | An email address for automatic Let's Encrypt certificates, or `internal` for a local certificate (rehearsals only) |
| `STUDIO_HTTP_PORT`, `STUDIO_HTTPS_PORT` | Published ports (80 and 443 for production) |
| `STUDIO_FRONTEND_IMAGE`, `STUDIO_BACKEND_IMAGE`, `STUDIO_WORKER_IMAGE` | Images by digest, from the images workflow's job summary |
| `DJANGO_SECRET_KEY`, `POSTGRES_PASSWORD` | Generated per environment |
| `STUDIO_SAML_IDP_METADATA` | The identity provider's metadata URL |
| `STUDIO_SAML_FORM_ACTION` | The identity provider's address, allowed in the page's form-action policy |
| `STUDIO_SECRETS_DIR` | A host directory holding `saml.key` and `saml.crt` |
| `STUDIO_WORKER_CONCURRENCY` | Runs each worker container carries out at once |

Staging and production on the same host can't both publish ports 80 and 443.
The example gives staging 8080 and 8443. Automatic certificates need port 80
or 443, though, so on one host staging needs a certificate from Chalmers IT,
its own IP address, or a shared front proxy. This is decided on Studio day
(#61).

To replace the old deployment on epsm.chalmers.se, follow the
[cutover runbook](cutover.md).

## Releasing a version

1. Put the new image digests in the env file.
2. `docker compose ... pull`
3. Back up (below).
4. `docker compose ... run --rm migrate`: migrations run only as this step.
5. `docker compose ... up -d`
6. Check `https://<hostname>/api/ready` answers `{"status": "ready"}`.

The worker image needs outbound HTTPS to the SMHI and Open-Meteo hosts listed
in the [backend README](../../backend/README.md) for study weather.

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
