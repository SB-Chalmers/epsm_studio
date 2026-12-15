# Container images

Studio is delivered as container images on the GitHub Container Registry.

| Image | What it is |
| --- | --- |
| `ghcr.io/sb-chalmers/epsm-studio-frontend` | The built Studio app, served by unprivileged nginx on port 8080 |
| `ghcr.io/sb-chalmers/epsm-studio-backend` | The Django service on gunicorn, port 8000, as a non-root user. Run `python manage.py migrate` as a release step |
| `ghcr.io/sb-chalmers/epsm-studio-worker` | The backend code plus the pinned EPSM packages, running Procrastinate workers that carry out study runs |

## When images are published

[`.github/workflows/images.yml`](../.github/workflows/images.yml) runs only when a
release tag such as `v0.1.0` is pushed. Pull requests and merges into `dev` or
`main` never build or publish images, which saves Actions minutes.

Before tagging, write the release version in `frontend/package.json`,
`frontend/package-lock.json` and `backend/pyproject.toml`. A backend test checks
that they match.

Each run publishes three tags: the version (`0.1.0`), the minor line (`0.1`) and
the full commit (`sha-…`). It also records the image digest in the job summary
and in a `digest-<image>` workflow artifact, and attaches a build provenance
attestation to the image. Deploy by digest, not by tag:

```sh
docker pull ghcr.io/sb-chalmers/epsm-studio-frontend@sha256:<digest>
gh attestation verify oci://ghcr.io/sb-chalmers/epsm-studio-frontend@sha256:<digest> --owner SB-Chalmers
```

New packages on ghcr.io start private. Set the package's visibility in the
organization's package settings once, after the first publish. The worker
build installs EPSM packages from public repositories, so it needs no token and
all three packages can be public.

## Build and run locally

Build from the repository root, because the build reads `design/` and
`LICENSE.md`:

```sh
docker build -f frontend/Dockerfile -t epsm-studio-frontend .
docker run --rm -p 8080:8080 epsm-studio-frontend
```

Open <http://localhost:8080>. `GET /healthz` answers `ok`. Unknown paths fall
back to `index.html`, so links such as `/projects/<id>/studies` work on reload.
The nginx settings are in [`deploy/frontend/nginx.conf`](../deploy/frontend/nginx.conf).

The server set-up for epsm.chalmers.se (compose file, TLS, sign-in and the
cutover from the old deployment) is separate work.

To run the images on a server, see [deployment/compose.md](deployment/compose.md).
