# SPDX-License-Identifier: MIT
# Studio worker image: the backend code plus the EPSM packages, running
# Procrastinate workers that carry out study runs. Build from the repository
# root:
#   docker build -f worker/Dockerfile -t epsm-studio-worker .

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
COPY backend/constructions ./constructions
COPY backend/programmes ./programmes
COPY backend/footprints ./footprints
COPY backend/lake ./lake
COPY backend/catalogue ./catalogue
COPY worker/epsm-packages.json worker/install_epsm.py ./
RUN python -m venv /venv && /venv/bin/pip install .
RUN /venv/bin/python install_epsm.py epsm-packages.json
# EnergyPlus 24.2.0, the version EPSM Core is tested with: the official re-release
# (tag v24.2.0a, build 94a887817b), which fixes two bugs in the original 24.2.0 and
# is the build every EPSM package uses. The archive is checked against its SHA-256.
# Documentation, examples and weather files are left out.
ARG ENERGYPLUS_URL=https://github.com/NatLabRockies/EnergyPlus/releases/download/v24.2.0a/EnergyPlus-24.2.0-94a887817b-Linux-Ubuntu22.04-x86_64.tar.gz
ARG ENERGYPLUS_SHA256=f1404a264f6483b1e4c9c6f37d174974a39a9c6cd2282acc2110f48e60755e30
RUN mkdir /opt/energyplus \
 && curl -sSfL "$ENERGYPLUS_URL" -o /tmp/energyplus.tar.gz \
 && echo "$ENERGYPLUS_SHA256  /tmp/energyplus.tar.gz" | sha256sum --check --strict \
 && tar -xzf /tmp/energyplus.tar.gz -C /opt/energyplus --strip-components=1 \
 && rm -rf /tmp/energyplus.tar.gz /opt/energyplus/Documentation /opt/energyplus/ExampleFiles \
      /opt/energyplus/WeatherData /opt/energyplus/PreProcess/IDFVersionUpdater

FROM python:3.13-slim
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="EPSM Studio worker" \
      org.opencontainers.image.source="https://github.com/SB-Chalmers/epsm_studio" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
ENV PATH=/venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    STUDIO_ENV=production STUDIO_RUNS_DIR=/data/runs STUDIO_WORKER_CONCURRENCY=2 \
    ENERGYPLUS_EXE=/opt/energyplus/energyplus
# EnergyPlus needs OpenMP and X11 client libraries.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libgomp1 libx11-6 \
 && rm -rf /var/lib/apt/lists/*
COPY --from=build /opt/energyplus /opt/energyplus
RUN useradd --system --uid 10001 --home /app studio \
 && mkdir -p /data/runs && chown studio /data/runs
COPY --from=build /venv /venv
WORKDIR /app
COPY backend/manage.py ./
USER studio
# Each worker runs at most STUDIO_WORKER_CONCURRENCY runs at once; add worker
# containers for more. Each case runs in its own process with a time limit.
CMD ["sh", "-c", "exec python manage.py procrastinate worker --queues runs --concurrency \"$STUDIO_WORKER_CONCURRENCY\""]
