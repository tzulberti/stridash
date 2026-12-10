#!/usr/bin/env bash
set -euo pipefail

# Start the Stridash development app with one command.
#
# Local toolchain (default): starts Postgres in Docker, applies migrations,
# then runs the API and Vite dashboard together. Ctrl-C stops the app (the
# database container is left running for the next start).
#
# Docker-only: delegates to scripts/docker-dev.sh, which runs Postgres, the API
# and Vite inside Compose.
#
# Usage:
#   ./scripts/start.sh
#   ./scripts/start.sh --docker
#   ./scripts/start.sh --docker down
#   ./scripts/start.sh --help

ROOT=$(unset CDPATH; cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

usage() {
  sed -n '3,17p' "$0" | sed 's/^# \{0,1\}//'
}

random_hex() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  else
    od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
  fi
}

ensure_env() {
  ENV_FILE="apps/server/.env"
  if [ -f "$ENV_FILE" ]; then
    if grep -q '^STRIDASH_JWT_SECRET="change-me"' "$ENV_FILE" ||
      grep -q '^STRIDASH_ENC_KEY="change-me"' "$ENV_FILE"; then
      echo "Warning: $ENV_FILE still contains placeholder secrets." >&2
      echo "         Replace STRIDASH_JWT_SECRET and STRIDASH_ENC_KEY before use." >&2
    fi
    return
  fi

  cp apps/server/.env.example "$ENV_FILE"
  JWT_SECRET=$(random_hex)
  ENC_KEY=$(random_hex)
  sed -i.bak \
    -e "s|^STRIDASH_JWT_SECRET=.*|STRIDASH_JWT_SECRET=\"$JWT_SECRET\"|" \
    -e "s|^STRIDASH_ENC_KEY=.*|STRIDASH_ENC_KEY=\"$ENC_KEY\"|" \
    "$ENV_FILE"
  rm -f "$ENV_FILE.bak"
  echo "Created $ENV_FILE with generated secrets."
}

if [ "${1:-}" = "--help" ] || [ "${1:-}" = "-h" ]; then
  usage
  exit 0
fi

ensure_env

if [ "${1:-}" = "--docker" ]; then
  shift
  if [ "$#" -eq 0 ]; then
    set -- up --build
  fi
  exec "$ROOT/scripts/docker-dev.sh" "$@"
fi

if [ "$#" -gt 0 ]; then
  echo "Unknown option: $1" >&2
  echo "Run ./scripts/start.sh --help for usage." >&2
  exit 2
fi

need() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

need npm
need docker
if ! docker compose version >/dev/null 2>&1; then
  echo "Docker Compose v2 is required (docker compose)." >&2
  exit 1
fi

port_in_use() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1
}

if [ ! -d node_modules ]; then
  echo "Installing workspace dependencies..."
  npm install
fi

if port_in_use 3000 && port_in_use 5173 &&
  curl -fsS --max-time 2 http://localhost:3000/api/health >/dev/null 2>&1; then
  echo "Stridash is already running:"
  echo "  dashboard: http://localhost:5173"
  echo "  API:       http://localhost:3000"
  echo "Use './scripts/docker-dev.sh down' to stop the Docker dev stack, or"
  echo "'./scripts/start.sh --docker logs -f' to inspect it."
  exit 0
fi

for port in 3000 5173; do
  if port_in_use "$port"; then
    echo "Port $port is already in use, but the Stridash app is not responding there." >&2
    echo "Stop the conflicting process/stack, then rerun ./scripts/start.sh." >&2
    exit 1
  fi
done

reuse_db=false
if port_in_use 5433; then
  reuse_db=true
  echo "Using the existing Postgres on port 5433."
else
  echo "Starting Postgres..."
  npm run db:up
fi

echo "Waiting for Postgres..."
ready=false
for _ in $(seq 1 30); do
  if [ "$reuse_db" = true ]; then
    port_in_use 5433 && ready=true && break
  elif docker compose exec -T db pg_isready -U stridash -d stridash >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done
if [ "$ready" != true ]; then
  echo "Postgres did not become ready in time." >&2
  exit 1
fi

echo "Applying database migrations..."
npm run prisma:generate -w @stridash/server
npm run prisma:migrate:deploy -w @stridash/server

server_pid=''
web_pid=''
cleanup() {
  trap - EXIT INT TERM
  if [ -n "$web_pid" ]; then
    kill "$web_pid" 2>/dev/null || true
  fi
  if [ -n "$server_pid" ]; then
    kill "$server_pid" 2>/dev/null || true
  fi
  wait "$web_pid" "$server_pid" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "Starting API on http://localhost:3000"
npm run dev:server &
server_pid=$!

echo "Starting dashboard on http://localhost:5173"
npm run dev:web &
web_pid=$!

echo
echo "Stridash is starting. Press Ctrl-C to stop the API and dashboard."
echo "Postgres stays running; stop it with: docker compose stop db"
echo

status=0
wait -n "$server_pid" "$web_pid" || status=$?
exit "$status"
