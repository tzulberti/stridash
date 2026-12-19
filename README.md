# Stridash

**One dashboard for every stride.** Stridash is an open-source, self-hosted fitness
aggregator that pulls all of your health and activity data — Garmin, Zwift, weight
scales (e.g. Omron), iGPSPORT bike computers — into a single place you control.

Instead of juggling four apps (and losing data between them), Stridash syncs from
each service's cloud into your own database and shows you unified trends:
activities, weight, body composition, blood pressure, and more.

| | |
|---|---|
| **Status** | Server integrations + web dashboard landed; M6 extras in progress — see the [Roadmap](docs/roadmap.md) |
| **Platforms** | Android · iOS (Expo) · Web dashboard (Vite + React) |
| **License** | AGPL-3.0-or-later — see [License notes](#license-notes) |

## How it works

```
 Garmin ─────────────┐
 Zwift ──► Strava ───┤          ┌──────────────────────────┐
 Omron scale ────────┼── sync ──►│  Stridash server (Node)  │
 iGPSPORT ──► Strava ┘           │  + PostgreSQL            │
                                 └────────────┬─────────────┘
                                              │ REST API
                                 ┌────────────┴─────────────┐
                                 │  Stridash clients        │
                                 │  Web dashboard · Expo    │
                                 │  Android · iOS           │
                                 └──────────────────────────┘
```

Key design principles:

- **Sync logic lives server-side**, never in the app. Third-party cloud APIs
  (Garmin, Omron) are unofficial and need token refresh jobs and credentials —
  those must not ship inside a mobile app.
- **Manual syncs are queued**, not request-bound: `POST /connections/:id/sync`
  returns `202` and clients poll `GET /connections/:id/syncs`; Garmin history
  scans can take minutes. When `STRIDASH_SYNC_INTERVAL_MS > 0` (default 6
  hours) the server also queues due active connections automatically.
- **The app is stateless** relative integrations; it talks only to the Stridash
  API. That keeps web/Android/iOS at feature parity except for device-level
  things (e.g. Bluetooth scale pairing, mobile-only).
- **Web is dashboard-first.** No browser BLE dependencies; the full experience
  (including device pairing) lives on mobile.

## Stack

| Layer | Technology |
|---|---|
| Web dashboard | Vite + React + TypeScript |
| Mobile apps (Android / iOS) | Expo + React Native — TypeScript |
| Backend API | Node.js + Hono — TypeScript |
| Database | PostgreSQL + Prisma |
| Monorepo | npm workspaces |

```
stridash/
├── apps/
│   ├── mobile/        # Expo app (iOS, Android)
│   ├── web/           # Web dashboard (Vite + React)
│   └── server/        # Hono API + sync services + manual-sync queue
├── packages/
│   └── types/         # Shared API/domain types (single source of truth)
└── docs/
```

## Roadmap

See [`docs/roadmap.md`](docs/roadmap.md) for the full plan. Milestone summary:

1. ✅ **M1 – Monorepo skeleton** — workspaces, shared types, server boilerplate
2. 🔨 **M2 – Strava integration** — OAuth, encrypted tokens, incremental sync and gear are built; live-account smoke test pending
3. ▶ **M3 – Garmin Connect integration** — server-side activities, wellness, gear, sleep, weight/body composition and blood pressure built; live health-endpoint smoke test remains
4. ✅ **M4 – Omron scale integration** — weight + body composition time series (server side)
5. ✅ **M5 – App dashboard** — web dashboard, onboarding, manual entry, overview health, mobile UI, responsive layout and primary-navigation design pass are live
6. ☐ **M6 – Extras** — CSV export, OpenAPI spec/types, push notifications, Strava webhooks, multi-user caps, near-real-time sync and advanced activity search are live; direct BLE scale support remains
7. ✅ **M7 – MCP server** — stdio + stateless Streamable HTTP, read-only activity/measurement/wellness/gear tools and API-token auth

## Docs

- [Architecture](docs/architecture.md) — components, data flow and deployment shape
- [Data model](docs/data-model.md) — PostgreSQL/Prisma schema and dedup rules
- [Deployment](docs/deployment.md) — production Compose, TLS and key rotation
- [Ubuntu VPS bootstrap](scripts/UBUNTU_VPS_SETUP.md) — automated first deployment
- [Container image releases](.github/ACTIONS.md) — tag-driven GHCR publishing
- [Strava](docs/strava.md) — OAuth setup, scopes and sync behaviour
- [Provider ToS risk](docs/provider-tos-risk.md) — per-provider terms/risk notes
- [Advanced search](docs/advanced-search.md) — query builder and activity API filters
- [Running records](docs/records.md) — fastest running times for standard distance marks
- [OpenAPI](docs/openapi.json) — API spec (also served at `/api/openapi.json`)
- [API tokens](docs/api-tokens.md) — long-lived tokens for MCP/automation
- [MCP server](docs/mcp.md) — read-only LLM tools over stdio
- [Push notifications](docs/push-notifications.md) — Expo token registration
- [Risks & TODO](docs/risks-todo.md) — open security/correctness/maintainability work
- [Roadmap](docs/roadmap.md) — milestones and known feature gaps

## Development

Requirements: Docker (both paths below). Node ≥ 26 and npm ≥ 11 are only
needed for the local-toolchain path (`.nvmrc` pins the exact LTS patch).

### One-command start

```bash
npm start
# or: ./scripts/start.sh
```

This creates `apps/server/.env` with random secrets if needed, starts Postgres
on port 5433, applies migrations, and runs the API and dashboard together.
Open <http://localhost:5173>. Press Ctrl-C to stop the API and dashboard;
Postgres stays running for the next start (`docker compose stop db` stops it).

Use the Docker-only stack instead (no local Node required after this script
starts it) with:

```bash
./scripts/start.sh --docker
```

### Docker-only development (no local Node/Prisma)

If you only have Docker, the dev image includes Node, npm, Prisma and the
workspace dependencies. The checkout is bind-mounted for hot reload; Postgres,
the API and Vite all run in Compose:

```bash
# once: create the server env file (skip if apps/server/.env already exists)
cp apps/server/.env.example apps/server/.env
# replace STRIDASH_JWT_SECRET and STRIDASH_ENC_KEY with 32+ char random values

./scripts/docker-dev.sh up --build
```

`npm run dev:docker` is the same command if you already have Node/npm. Then open
<http://localhost:5173>; the API is on <http://localhost:3000>.
Postgres is published on `localhost:5433`.

Stop everything with:

```bash
./scripts/docker-dev.sh down
```

The API container generates the Prisma client and applies committed migrations
on every start. Source changes hot-reload through the bind mount. If
`package.json`/`package-lock.json` change, rebuild the image and replace the
dependency volume:

```bash
./scripts/docker-dev.sh down
docker volume rm stridash-dev-node_modules
./scripts/docker-dev.sh up --build
```

Run checks inside the containers, for example:

```bash
./scripts/docker-dev.sh exec server npm run typecheck
./scripts/docker-dev.sh exec server npm run lint
./scripts/docker-dev.sh exec server npm test -w @stridash/server -- --project unit
./scripts/docker-dev.sh exec web npm test -w @stridash/web
```

The integration test tier starts its own Postgres via testcontainers and is not
wired to the host Docker socket by default; run that tier on the host or add the
socket explicitly if you need it.

The Node runtime is defined once in `.nvmrc`. The `docker-dev.sh` /
`docker-prod.sh` wrappers read it and pass it to Docker as a build argument, so
Dockerfiles and Compose files never duplicate the version.

### Local toolchain

```bash
npm install                         # install all workspace dependencies

npm run db:up                       # start local Postgres on port 5433
npm run db:migrate                  # apply Prisma migrations
npm run dev:server                  # API on http://localhost:3000

npm run dev:mobile                  # Expo app: Android / iOS
npm run dev:web                     # Vite dashboard on http://localhost:5173

npm run typecheck                   # typecheck all workspaces
npm run lint                        # ESLint: server, web, shared types, mobile
npm test                            # all tests: unit + integration + web
npm run test:ci                     # same, with the integration Postgres reused
npm run audit:ci                    # fail on high/critical production-dep CVEs
```

Tests run in three tiers: pure unit tests (provider mappings, sync
orchestration — mocked, milliseconds), route integration tests (the real
Hono app in-process against a throwaway Postgres started by
testcontainers, with every migration applied), and web helper tests.
`npm test` needs Docker for the integration tier; the dev database is
never touched. `npm run audit:ci` gates production dependencies on
high/critical advisories; `scripts/audit-allowlist.json` starts empty and is
only for a reviewed exception with a documented reason. `npm run test:ci` sets
`STRIDASH_TEST_REUSE=1`, which keeps the container between runs
(~5.6s → ~1s warm-up) — useful in GitHub Actions and for repeated local runs:

```yaml
- run: npm ci
- run: npm run test:ci
```

Server configuration lives in `apps/server/.env` (copy from
`.env.example`; secrets can be regenerated with `openssl rand -hex 32`).
**Production must sit behind a TLS-terminating reverse proxy** — see
[`docs/deployment.md`](docs/deployment.md) for the proxy example and key
rotation procedure. The Expo app targets the API via `EXPO_PUBLIC_API_URL` —
set it to your machine's LAN IP to test from a phone.

For a self-hosted production deployment, tag a release so GitHub Actions
publishes the app image, then run that exact image behind Caddy with automatic
HTTPS:

```bash
cp deploy/.env.example deploy/.env
# edit STRIDASH_IMAGE (ghcr.io/your-github-user/stridash:vX.Y.Z),
# domain, Postgres password, JWT/encryption secrets
./scripts/docker-prod.sh pull app
./scripts/docker-prod.sh up -d
```

The app applies migrations on startup and only Caddy publishes ports 80/443;
Compose pulls the published image instead of building locally. See
[`docs/deployment.md`](docs/deployment.md) for backups, upgrades, and key
rotation.

## License notes

Stridash is licensed under **AGPL-3.0-or-later** (see `package.json`). The
Omron integration was written after observing the protocol that the official
Omron Connect app speaks, with [omramin](https://github.com/bugficks/omramin)
(GPLv2) consulted for **protocol facts only — no omramin code is used** (the
TypeScript implementation is independent, see [`docs/omron.md`](docs/omron.md)).
