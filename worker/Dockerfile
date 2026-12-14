# SPDX-License-Identifier: MIT
# Studio worker image: the backend code plus the EPSM packages, running
# Procrastinate workers that carry out study runs. Build from the repository
# root, passing a token that can read the private EPSM repositories:
#   docker build -f worker/Dockerfile --secret id=github_token,env=GITHUB_TOKEN \
#     -t epsm-studio-worker .

FROM python:3.13-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 GIT_LFS_SKIP_SMUDGE=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends git build-essential curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
# epsm_rc is built from source with Rust (maturin).
RUN curl -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
ENV PATH=/root/.cargo/bin:$PATH
WORKDIR /src
COPY backend/pyproject.toml ./
COPY backend/studio ./studio
COPY backend/accounts ./accounts
COPY backend/health ./health
COPY backend/workspace ./workspace
COPY backend/runs ./runs
COPY worker/epsm-packages.json worker/install_epsm.py ./
RUN python -m venv /venv && /venv/bin/pip install .
RUN --mount=type=secret,id=github_token /venv/bin/python install_epsm.py epsm-packages.json

FROM python:3.13-slim
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="EPSM Studio worker" \
      org.opencontainers.image.source="https://github.com/SB-Chalmers/epsm_studio" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
ENV PATH=/venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    STUDIO_ENV=production STUDIO_RUNS_DIR=/data/runs STUDIO_WORKER_CONCURRENCY=2
RUN useradd --system --uid 10001 --home /app studio \
 && mkdir -p /data/runs && chown studio /data/runs
COPY --from=build /venv /venv
WORKDIR /app
COPY backend/manage.py ./
USER studio
# Each worker runs at most STUDIO_WORKER_CONCURRENCY runs at once; add worker
# containers for more. Each case runs in its own process with a time limit.
CMD ["sh", "-c", "exec python manage.py procrastinate worker --queues runs --concurrency \"$STUDIO_WORKER_CONCURRENCY\""]
