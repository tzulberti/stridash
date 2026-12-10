# Deployment & secret hygiene

Stridash handles provider account credentials (Garmin/Zwift/Omron tokens and
the iGPSPORT password, which that API requires reversibly). Treat the server
and its database as sensitive infrastructure.

### Fresh VPS bootstrap

For a new Ubuntu VPS, [`scripts/setup_ubuntu_vps.sh`](../scripts/setup_ubuntu_vps.sh)
automates the first deployment: dedicated `stridash` account, SSH key,
Docker/Compose, UFW, repository clone, generated secrets, production stack and
HTTPS health check. When another Dockerised Caddy already owns ports 80/443,
the script joins that Caddy's network and appends a marked Stridash site block
to its Caddyfile instead of starting a second proxy. See
[`scripts/UBUNTU_VPS_SETUP.md`](../scripts/UBUNTU_VPS_SETUP.md) for the runbook.

## Container image releases

Pushing a Git tag beginning with `v` runs
[`.github/workflows/docker-release.yml`](../.github/workflows/docker-release.yml).
It builds the production image for `linux/amd64` and `linux/arm64` and publishes
the exact tag to GitHub Container Registry:

```text
ghcr.io/<github-owner>/<repository>:<tag>
```

Deploy that exact tag or digest; the workflow does not publish `latest`. See
[`../.github/ACTIONS.md`](../.github/ACTIONS.md) for package visibility and
registry-login notes.

## Docker Compose (recommended for self-hosting)

`docker-compose.prod.yml` runs three services:

- `db` — Postgres with a named volume; no host port.
- `app` — the published application image (`STRIDASH_IMAGE`): a single Node
  image that serves both `/api/*` and the built Vite dashboard, and runs
  `prisma migrate deploy` on startup. Images are built by
  `.github/workflows/docker-release.yml` for `linux/amd64` and `linux/arm64`
  whenever a `v*` tag is pushed; Compose does not build on the VPS.
- `caddy` — automatic HTTPS, HSTS and the reverse proxy. Only Caddy publishes
  ports 80/443.

Prerequisites: Docker Engine with Compose v2, a DNS `A`/`AAAA` record pointing
at the host, and inbound 80/443 (Caddy needs 80 for the ACME challenge).

```bash
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
# edit deploy/.env: STRIDASH_IMAGE tag, domain, POSTGRES_PASSWORD,
# JWT/encryption keys
./scripts/docker-prod.sh pull app
./scripts/docker-prod.sh up -d

./scripts/docker-prod.sh ps
curl https://your.domain.example/api/health
```

Pin `STRIDASH_IMAGE` to an exact release tag (or digest), for example
`ghcr.io/your-github-user/stridash:v0.1.0`. Do not use `latest`. If the GHCR
package is private, authenticate the deployment user first:

```bash
docker login ghcr.io -u YOUR_GITHUB_USER
```

Generate the two required application secrets (and the database password)
with `openssl rand -hex 32`. Caddy obtains the certificate automatically; to
receive ACME expiry notices, add a global `email you@example.com` block to
`deploy/Caddyfile`. The compose file sets `STRIDASH_TRUST_PROXY=true` because
Caddy overwrites `X-Forwarded-For`; the `app` port is not published, so
nothing reaches Node over plain HTTP.

Data lives in the `pgdata18` volume and Caddy's certificate state in
`caddy_data` / `caddy_config`. `docker compose ... down` keeps them;
`down -v` deletes them. The Compose project is named `stridash-prod`, so its
volumes and containers do not collide with the local dev `pgdata18` stack.
Back up Postgres before upgrades and before running the activity-merge cleanup
below.

To upgrade, update `STRIDASH_IMAGE` in `deploy/.env` to the new release tag,
then pull and recreate:

```bash
git pull --ff-only
# edit deploy/.env: STRIDASH_IMAGE=...:vX.Y.Z
./scripts/docker-prod.sh pull app
./scripts/docker-prod.sh up -d
```

The app applies pending migrations before starting. Run **one app replica**:
the sync queue is deliberately single-node (see below). If the dashboard is
served separately, point `STRIDASH_WEB_DIST` at its build directory; when the
directory is absent the server runs the API only.

## Sharing an existing Caddy with another app

If the VPS already runs a Dockerised Caddy on ports 80/443, Stridash can use
that same Caddy rather than publishing a second proxy. The bootstrap script
detects this automatically and writes these settings to `deploy/.env`:

```dotenv
STRIDASH_CADDY_MODE=shared
SHARED_CADDY_NETWORK=other-app_web
```

`scripts/docker-prod.sh` then uses `docker-compose.shared-caddy.yml`: Postgres
and the app start normally, but there is no `caddy` service. The app joins the
existing Caddy's network under the alias `stridash`, and the script adds a
marked Stridash site block to the existing host-mounted
`/etc/caddy/Caddyfile`, validates it and issues a Caddy reload:

```caddyfile
# BEGIN STRIDASH MANAGED (setup_ubuntu_vps.sh)
https://stridash.example.com {
	encode zstd gzip
	reverse_proxy stridash:3000
	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains"
		-Server
	}
}
# END STRIDASH MANAGED
```

The previous Caddyfile is saved as `Caddyfile.stridash.bak`. Re-running the
setup script replaces the marked block instead of adding duplicates. The
existing Caddy must:

- be a Docker container publishing ports 80/443;
- be attached to a normal Docker bridge network; and
- bind-mount `/etc/caddy/Caddyfile` from a regular host file.

A host-installed Caddy, or a Caddy with no host-mounted Caddyfile, is not
auto-integrated. If Stridash's own standalone Caddy is already running, the
script keeps standalone mode. If `deploy/.env` selects shared mode but no
Caddy is listening, setup stops with an explanation rather than starting a
competing proxy.

If the other app's repository replaces its Caddyfile (for example during a
manual `git pull`/merge), rerun `setup_ubuntu_vps.sh` to restore the managed
block. Caddy certificate state remains in the existing Caddy's `caddy_data` and
`caddy_config` volumes.

## TLS is mandatory

The API must never be exposed over plain HTTP. Run it behind a TLS-terminating
reverse proxy on the same host/private network, and only publish the proxy's
443 port:

```
Internet ──TLS──> Caddy/nginx ──HTTP──> 127.0.0.1:3000 (Stridash)
```

Caddy example:

```caddyfile
stridash.example.com {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000
  header {
    Strict-Transport-Security "max-age=31536000; includeSubDomains"
  }
}
```

nginx example:

```nginx
server {
  listen 443 ssl http2;
  server_name stridash.example.com;
  # ssl_certificate / ssl_certificate_key ...
  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto https;
  }
}
```

- Set `STRIDASH_TRUST_PROXY=true` **only** when the proxy overwrites
  `X-Forwarded-For`; otherwise clients can spoof their IP and bypass the
  auth/connection rate limiters.
- Registration is separately rate-limited per IP
  (`STRIDASH_REGISTER_RATE_LIMIT`). It still returns `409` for an existing
  email; that enumeration risk is explicitly accepted until verification
  email exists (see `docs/risks-todo.md`, S5).
- The mobile app's `http://localhost:3000` default is for local development
  only. Point `EXPO_PUBLIC_API_URL` at the HTTPS host before testing from a
  phone.

## Web dashboard headers

The production app image serves `apps/web/dist` itself and sets the same CSP
and hardening headers in `apps/server/src/index.ts`. `npm run build -w
@stridash/web` also emits `dist/_headers` for Netlify/Cloudflare Pages; if you
serve the build with nginx, repeat the same headers:

```nginx
root /srv/stridash/apps/web/dist;

location / {
  try_files $uri /index.html;
  add_header Content-Security-Policy "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'" always;
  add_header X-Content-Type-Options "nosniff" always;
  add_header X-Frame-Options "DENY" always;
  add_header Referrer-Policy "strict-origin-when-cross-origin" always;
  add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
}

location /api/ {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto https;
}
```

The CSP assumes the API is on the same origin (`connect-src 'self'`); add the
API origin explicitly if the dashboard is hosted separately. The API also
checks `Origin`/`Referer` on browser mutations against the request origin or
`STRIDASH_PUBLIC_URL`: preserve the incoming `Host` in the reverse proxy, or
set `STRIDASH_PUBLIC_URL` to the browser-facing origin if the proxy rewrites it.
`style-src` must
keep `'unsafe-inline'` because the dashboard writes inline style attributes for
chart colours — scripts stay locked to `'self'` with no `'unsafe-eval'`.

## Sync worker

Manual syncs run in an in-process queue, not in the HTTP request path:
`POST /api/connections/:id/sync` claims the per-connection DB lock, queues the
job and returns `202`. The dashboard polls `GET /api/connections/:id/syncs`
until `inProgress` is false.

The queue is deliberately single-node. On startup the server clears locks (and
marks unfinished logs) older than 15 minutes, and `SIGINT`/`SIGTERM` drain
in-flight jobs for up to 30 seconds before exiting. Run **one server process**
against a database; multiple replicas would not corrupt data thanks to the DB
claim, but one replica's startup recovery could mark another replica's
long-running sync as interrupted.

## Encryption keys

| Variable | Purpose |
|---|---|
| `STRIDASH_ENC_KEY` | Required. Legacy/app key; always decrypts `v1` rows. |
| `STRIDASH_PROVIDER_ENC_KEY` | Optional dedicated key for new provider-token writes. |
| `STRIDASH_ENC_KEY_ID` | Id recorded in `v2` ciphertext (default `app-v1`). |
| `STRIDASH_PROVIDER_ENC_KEY_ID` | Provider key id (default `provider-v1`). |
| `STRIDASH_ENC_SALT` | KDF salt for new `v2` writes; embedded in the ciphertext. A random per-process salt is used if unset. |
| `STRIDASH_ENC_OLD_KEYS` | JSON `{ "<id>": "<key>" }`; decrypt-only retirement keys. |

Generate key material with `openssl rand -hex 32`; generate the salt with
`openssl rand -base64 16`. Keep these out of git and back them up separately
from the database — losing them makes the encrypted provider credentials
unrecoverable.

Ciphertext is versioned:

- `v1:<iv>:<tag>:<ciphertext>` — legacy rows; fixed KDF salt, app key only.
- `v2:<keyId>:<salt>:<iv>:<tag>:<ciphertext>` — the key id and KDF salt are
  embedded, so a deployment can rotate keys or salts and still read old rows.

New writes use `STRIDASH_PROVIDER_ENC_KEY` when set, otherwise
`STRIDASH_ENC_KEY`. Existing `v1` rows keep working without a migration.

## Rotating a key

1. Generate the new key and pick a new key id, e.g. `provider-2`.
2. Put the previous key in `STRIDASH_ENC_OLD_KEYS` and point
   `STRIDASH_PROVIDER_ENC_KEY` / `STRIDASH_PROVIDER_ENC_KEY_ID` at the new pair.
3. Restart the server (new writes now use the new key).
4. Re-encrypt existing rows:

   ```bash
   npm run crypto:reencrypt -w @stridash/server -- --dry-run
   npm run crypto:reencrypt -w @stridash/server
   ```

5. Verify the run reports `failed 0`, then remove the old entry from
   `STRIDASH_ENC_OLD_KEYS` and restart.

Take a database backup before step 4. The script rewrites `accessTokenEnc` and
`refreshTokenEnc`; rows that cannot be decrypted are reported and left
untouched, and the process exits non-zero.

## One-time dedup cleanup

Take a backup before either pass. The measurement cleanup runs automatically as
part of migration `20261120150000_measurement_provider_identity`; it keeps the
most-populated then oldest row per `(user, provider, kind, measured_at)` and
changes the unique key so Omron reconnects no longer duplicate weigh-ins.

Activities stored before the tolerance matcher landed need an explicit operator
run. It is dry-run by default:

```bash
npm run data:merge-activities -w @stridash/server
npm run data:merge-activities -w @stridash/server -- --user <uuid>
```

Review the reported canonical/duplicate ids, then apply (optionally for one
user):

```bash
npm run data:merge-activities -w @stridash/server -- --apply
npm run data:merge-activities -w @stridash/server -- --user <uuid> --apply
```

The pass keeps the earliest row, moves all `activity_sources` onto it, keeps the
richer series per provider and never merges two activities from the same
provider connection. It is safe to re-run; a clean run reports zero groups.
