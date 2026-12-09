#!/bin/bash
# Runs on deveu (staging). Mints a 1-hour control-plane session for the test team's
# owner inside the API container (JWT_SECRET never leaves it), writes it to a 0600 env
# file, runs provision-and-run.mjs in a throwaway node container, deletes the file.
#
#   SDK_TGZ=/path/naijacloud-backend-x.y.z.tgz ./run-contract.sh     (default: npm latest)
set -uo pipefail
D="$(cd "$(dirname "$0")/../../.." && pwd)"
TEAM_ID=121aee33-25ce-4b5c-a032-afe5868c3a0a
OWNER=6536a7bb-bb30-4529-a8be-f23a5bf95d0b
API=$(docker ps --format '{{.Names}}' | grep -E '^nc-staging-api-' | head -1)
umask 077
ENVF=$(mktemp)
trap 'rm -f "$ENVF"' EXIT
TOKEN=$(docker exec -e OWNER="$OWNER" "$API" node -e '
  const jwt = require("jsonwebtoken");
  process.stdout.write(jwt.sign({ sub: process.env.OWNER, email: "owner@golden-path.test" }, process.env.JWT_SECRET, { expiresIn: "1h" }));
')
[ -n "$TOKEN" ] || { echo "could not mint a session"; exit 1; }
printf 'CP_TOKEN=%s\nTEAM_ID=%s\nKEEP=%s\nNC_SKIP_FUNCTION=%s\n' "$TOKEN" "$TEAM_ID" "${KEEP:-}" "${NC_SKIP_FUNCTION:-}" > "$ENVF"
unset TOKEN
SDK_MOUNT=()
SDK_SPEC="@naijacloud/backend"
if [ -n "${SDK_TGZ:-}" ]; then SDK_MOUNT=(-v "$SDK_TGZ:/sdk.tgz:ro"); SDK_SPEC=/sdk.tgz; fi
docker run --rm --network host --env-file "$ENVF" -v "$D":/repo:ro "${SDK_MOUNT[@]}" \
  -e HOME=/tmp -e npm_config_cache=/tmp/npm -e SDK_SPEC="$SDK_SPEC" node:24 bash -c '
    set -e; mkdir -p /tmp/w/test && cp -r /repo/test/contract /tmp/w/test/ && cd /tmp/w
    npm init -y >/dev/null
    npm i --no-audit --no-fund --loglevel=error "$SDK_SPEC" @supabase/supabase-js@2.120.0 jsonwebtoken@9 fflate@0.8 >/dev/null
    node test/contract/staging/provision-and-run.mjs'
