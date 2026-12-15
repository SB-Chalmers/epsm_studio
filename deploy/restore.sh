#!/bin/sh
# Restore one Studio environment from a backup made by deploy/backup.sh.
# This replaces the environment's database and run files.
#
#   deploy/restore.sh studio-production /etc/studio/production.env /var/backups/studio/studio-production-20261221T080000Z
#
# The backend and worker are stopped during the restore and started again after.
set -eu
project=$1
env_file=$2
source=$3
here=$(cd "$(dirname "$0")" && pwd)
compose() { docker compose -p "$project" --env-file "$env_file" -f "$here/compose.yml" ${STUDIO_COMPOSE_EXTRA:+-f "$STUDIO_COMPOSE_EXTRA"} "$@"; }

(cd "$source" && sha256sum -c SHA256SUMS)
compose stop backend worker
compose exec -T db dropdb -U studio --if-exists --force studio
compose exec -T db createdb -U studio studio
compose exec -T db pg_restore -U studio -d studio --no-owner < "$source/database.dump"
docker run --rm -v "${project}_runs:/data/runs" -v "$source:/backup:ro" alpine:3 \
  sh -c 'rm -rf /data/runs/* && tar -xzf /backup/runs.tar.gz -C /data'
compose start backend worker
echo "Restored $project from $source"
