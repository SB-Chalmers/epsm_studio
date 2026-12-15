#!/bin/sh
# Install or upgrade one Studio environment to a released version.
#
#   deploy/deploy.sh studio-production /etc/studio/production.env 0.4.0 https://epsm.chalmers.se
#
# 1. Looks up the frontend, backend and worker image digests for the version's
#    tag on ghcr.io and writes them into the env file. The previous env file is
#    kept as <env file>.previous for rollback.
# 2. Pulls the images, backs up the database and run files (skipped on a first
#    install), runs migrations, starts everything and runs deploy/smoke.sh.
#
# Pass "-" as the version to deploy the digests already in the env file, for
# example to roll back to <env file>.previous. Set STUDIO_BACKUP_DIR to change
# where backups go (default /var/backups/studio), and STUDIO_SMOKE_FLAGS to
# --insecure for rehearsals with internal certificates. STUDIO_SKIP_PULL=1 skips
# the pull, for rehearsals with locally built images, and STUDIO_COMPOSE_EXTRA
# adds a compose file (deploy/compose.rehearsal.yml in rehearsals).
set -eu
project=${1:?give the compose project, for example studio-production}
env_file=${2:?give the env file, for example /etc/studio/production.env}
version=${3:?give the version, for example 0.4.0, or - to keep the env file images}
url=${4:?give the public URL, for example https://epsm.chalmers.se}
here=$(cd "$(dirname "$0")" && pwd)
backups=${STUDIO_BACKUP_DIR:-/var/backups/studio}
compose() { docker compose -p "$project" --env-file "$env_file" -f "$here/compose.yml" ${STUDIO_COMPOSE_EXTRA:+-f "$STUDIO_COMPOSE_EXTRA"} "$@"; }

if [ "$version" != "-" ]; then
  version=${version#v}
  cp -p "$env_file" "$env_file.previous"
  for image in frontend backend worker; do
    ref="ghcr.io/sb-chalmers/epsm-studio-$image:$version"
    digest=$(docker buildx imagetools inspect "$ref" --format '{{.Manifest.Digest}}')
    case $digest in
      sha256:*) ;;
      *) echo "No digest found for $ref"; exit 1 ;;
    esac
    variable=$(echo "STUDIO_${image}_IMAGE" | tr '[:lower:]' '[:upper:]')
    sed -i "s|^$variable=.*|$variable=ghcr.io/sb-chalmers/epsm-studio-$image@$digest|" "$env_file"
    echo "$variable=ghcr.io/sb-chalmers/epsm-studio-$image@$digest"
  done
fi

[ "${STUDIO_SKIP_PULL:-}" = 1 ] || compose pull --quiet
if [ -n "$(compose ps --quiet db 2>/dev/null)" ]; then
  echo "Backing up before the upgrade:"
  "$here/backup.sh" "$project" "$env_file" "$backups"
else
  compose up -d --wait db
fi
compose run --rm migrate
compose up -d --wait --remove-orphans
# shellcheck disable=SC2086
"$here/smoke.sh" "$url" ${STUDIO_SMOKE_FLAGS:-}
