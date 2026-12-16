#!/bin/sh
# Back up one Studio environment: the database and the run files.
#
#   deploy/backup.sh studio-production /etc/studio/production.env /var/backups/studio
#
# Writes <destination>/<project>-<UTC time>/ with database.dump (pg_dump custom
# format) and runs.tar.gz, plus SHA256SUMS. Containers keep running; the dump
# is a consistent snapshot of the database.
set -eu
project=$1
env_file=$2
destination=$3
here=$(cd "$(dirname "$0")" && pwd)
compose() { docker compose -p "$project" --env-file "$env_file" -f "$here/compose.yml" ${STUDIO_COMPOSE_EXTRA:+-f "$STUDIO_COMPOSE_EXTRA"} "$@"; }

target="$destination/$project-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$target"
compose exec -T db pg_dump -U studio -d studio -Fc > "$target/database.dump"
docker run --rm -v "${project}_runs:/data/runs:ro" -v "$target:/backup" alpine:3 \
  tar -czf /backup/runs.tar.gz --exclude=runs/weather-cache -C /data runs
(cd "$target" && sha256sum database.dump runs.tar.gz > SHA256SUMS)
echo "$target"
