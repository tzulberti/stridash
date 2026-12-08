#!/bin/sh
set -eu

# Run the production Compose stack with the Node version from .nvmrc.
ROOT=$(unset CDPATH; cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

NODE_VERSION=$(tr -d '[:space:]' < .nvmrc)
if [ -z "$NODE_VERSION" ]; then
  echo "Could not read the Node version from .nvmrc" >&2
  exit 1
fi
export NODE_VERSION

# `setup_ubuntu_vps.sh` records whether Stridash owns ports 80/443 (standalone)
# or joins an existing Caddy network (shared). Existing deployments without the
# key continue to use the standalone stack.
CADDY_MODE=$(sed -n 's/^STRIDASH_CADDY_MODE=//p' deploy/.env 2>/dev/null | tail -n 1 | tr -d '"')
case "${CADDY_MODE:-standalone}" in
  standalone) COMPOSE_FILE=docker-compose.prod.yml ;;
  shared) COMPOSE_FILE=docker-compose.shared-caddy.yml ;;
  *)
    echo "Invalid STRIDASH_CADDY_MODE in deploy/.env: $CADDY_MODE" >&2
    exit 1
    ;;
esac

exec docker compose --env-file deploy/.env -f "$COMPOSE_FILE" "$@"
