# SPDX-License-Identifier: MIT
# Studio frontend image: builds the Vite app, then serves it as static files.
# Build from the repository root, because the build reads design/, LICENSE.md
# and worker/epsm-packages.json (a test checks the Data catalogue against it):
#   docker build -f frontend/Dockerfile -t epsm-studio-frontend .

FROM node:22-alpine AS build
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
COPY frontend/vendor ./vendor
RUN npm ci --no-audit --no-fund
COPY LICENSE.md /src/LICENSE.md
COPY design /src/design
COPY worker/epsm-packages.json /src/worker/epsm-packages.json
COPY frontend ./
# server: talk to the Studio backend at /api (the reverse proxy routes it).
# demo: the browser-only demonstration that keeps everything in IndexedDB.
ARG STUDIO_API=server
RUN VITE_STUDIO_API="${STUDIO_API}" npm run build

FROM nginxinc/nginx-unprivileged:1.29-alpine
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="EPSM Studio frontend" \
      org.opencontainers.image.source="https://github.com/SB-Chalmers/epsm_studio" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
COPY deploy/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/frontend/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
