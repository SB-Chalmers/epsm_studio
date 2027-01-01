# SPDX-License-Identifier: MIT
# Studio backend image. Build from the repository root:
#   docker build -f backend/Dockerfile -t epsm-studio-backend .
# Migrations are not run at start; run `python manage.py migrate` as a release step.

FROM python:3.13-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 GIT_LFS_SKIP_SMUDGE=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/*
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
RUN python -m venv /venv && /venv/bin/pip install .
# EPSM Data and Core, at the worker's pins, check the constructions and
# footprints students make (Core needs smhi2epw, which isn't on PyPI at its floor).
COPY worker/epsm-packages.json worker/install_epsm.py ./
RUN /venv/bin/python install_epsm.py epsm-packages.json epsm_data epsm_core smhi2epw

FROM python:3.13-slim
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="EPSM Studio backend" \
      org.opencontainers.image.source="https://github.com/SB-Chalmers/epsm_studio" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
ENV PATH=/venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 STUDIO_ENV=production STUDIO_RUNS_DIR=/data/runs
# xmlsec1 checks SAML signatures (djangosaml2 / pysaml2).
RUN apt-get update \
 && apt-get install -y --no-install-recommends xmlsec1 \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --uid 10001 --home /app studio \
 && mkdir -p /data/runs && chown studio /data/runs
COPY --from=build /venv /venv
WORKDIR /app
COPY backend/manage.py ./
USER studio
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
# The largest Excel download takes longer than gunicorn's default 30 seconds.
CMD ["gunicorn", "studio.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3", "--timeout", "120", "--access-logfile", "-"]
