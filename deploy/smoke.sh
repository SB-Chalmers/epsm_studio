#!/bin/sh
# Check a running Studio environment from outside, through its proxy.
#
#   deploy/smoke.sh https://epsm.chalmers.se
#   deploy/smoke.sh https://localhost:28443 --insecure   (rehearsals with STUDIO_TLS=internal)
#
# Set STUDIO_SMOKE_CONNECT_TO to check a proxy on another port under its real
# name before it takes over, for example
#   STUDIO_SMOKE_CONNECT_TO=epsm.chalmers.se:443:127.0.0.1:28443 deploy/smoke.sh https://epsm.chalmers.se
#
# Exits non-zero, naming the first check that failed.
set -eu
base=${1:?give the environment URL, for example https://epsm.chalmers.se}
base=${base%/}
curl_opts="--silent --show-error --max-time 20 --retry 5 --retry-delay 3 --retry-all-errors"
[ "${2:-}" = "--insecure" ] && curl_opts="$curl_opts --insecure"
[ -n "${STUDIO_SMOKE_CONNECT_TO:-}" ] && curl_opts="$curl_opts --connect-to $STUDIO_SMOKE_CONNECT_TO"

check() {
  name=$1 path=$2 expect=$3
  # shellcheck disable=SC2086
  body=$(curl $curl_opts --fail "$base$path") || { echo "FAIL $name: $base$path did not answer 200"; exit 1; }
  case $body in
    *"$expect"*) echo "ok   $name" ;;
    *) echo "FAIL $name: $base$path answered without '$expect'"; exit 1 ;;
  esac
}

check "backend is up"            /api/health  '"status"'
check "database and migrations"  /api/ready   '"ready"'
check "sign-in options"          /api/sign-in '"saml"'
check "SAML metadata and key"    /saml2/metadata/ 'EntityDescriptor'
check "frontend"                 /            '<div id="root">'
echo "Studio at $base passed the smoke test."
