# Ubuntu VPS bootstrap and first deployment

`setup_ubuntu_vps.sh` automates the fresh-server path in
[`docs/deployment.md`](../docs/deployment.md): it creates a dedicated
`stridash` Linux account, installs Docker, configures the host firewall, clones
the repository into `/opt/stridash`, generates production secrets, builds the
Compose stack and verifies HTTPS.

It uses the dedicated account and directory `stridash` and `/opt/stridash`.
If another Dockerised Caddy already runs on ports 80/443, Stridash joins that
same Caddy instead of trying to start a second proxy.

## Prerequisites

- Ubuntu 22.04, 24.04, 26.04 or 26.10, with systemd.
- Root SSH access to the VPS.
- A DNS `A` record (and `AAAA` if using IPv6) for the Stridash hostname,
  pointing at the VPS **before** you run the script.
- Inbound TCP 80 and 443 open in both UFW and the VPS provider firewall.
- The **public** SSH key you want to use for the deployment account.
- A published Stridash image tag from the `v*` release workflow, for example
  `ghcr.io/your-github-user/stridash:v0.1.0`.

Caddy obtains the TLS certificate automatically over HTTP/HTTPS. If the domain
is behind Cloudflare, start with the DNS record set to **DNS only** unless you
already have a proxy-aware certificate setup.

## Run it

From your workstation, copy the script and public key to the VPS:

```bash
scp -i ~/.ssh/stridash_vps_ed25519 \
  scripts/setup_ubuntu_vps.sh \
  ~/.ssh/stridash_vps_ed25519.pub \
  root@VPS_IP:/root/
ssh -i ~/.ssh/stridash_vps_ed25519 root@VPS_IP
```

On the VPS:

Create a tagged release first so the image exists in GHCR, then pass that exact
image reference:

```bash
bash /root/setup_ubuntu_vps.sh \
  /root/stridash_vps_ed25519.pub \
  stridash.example.com \
  ghcr.io/your-github-user/stridash:v0.1.0
```

The optional fourth argument overrides the deployment username; the default is
`stridash`:

```bash
bash /root/setup_ubuntu_vps.sh \
  /root/key.pub stridash.example.com ghcr.io/your-github-user/stridash:v0.1.0 stridash
```

For a private GHCR package, either make the package public or let the script
log in the deployment user with registry credentials supplied in the
environment:

```bash
STRIDASH_REGISTRY_USERNAME=your-github-user \
STRIDASH_REGISTRY_TOKEN=github_pat_... \
bash /root/setup_ubuntu_vps.sh ... ghcr.io/your-github-user/stridash:v0.1.0
```

The script:

1. Creates the `stridash` account with `/bin/bash` and installs the supplied
   public key, preserving any existing authorized keys.
2. Installs Docker Engine, Buildx and Compose from Docker's official apt
   repository, and enables them at boot.
3. Adds `stridash` to the `docker` group. Docker access is **root-equivalent**;
   the account still does not get sudo.
4. Enables UFW, allowing the detected SSH port(s), HTTP 80 and HTTPS 443
   TCP/UDP. Existing firewall rules are preserved.
5. Clones or fast-forwards `https://github.com/tzulberti/stridash.git` into
   `/opt/stridash`.
6. Creates `/opt/stridash/deploy/.env` with the supplied `STRIDASH_IMAGE`,
   random values for `POSTGRES_PASSWORD`, `STRIDASH_JWT_SECRET` and
   `STRIDASH_ENC_KEY`, plus the public URL.
7. Pulls the published application image, starts the production stack, applies
   migrations through the container entrypoint, and polls
   `https://DOMAIN/api/health`.
8. If another Dockerised Caddy already owns ports 80/443, joins that Caddy's
   network and adds a marked Stridash site block to its host-mounted
   `/etc/caddy/Caddyfile` instead of starting a second Caddy.

If `deploy/.env` already exists, it is preserved only when it targets the same
domain and no longer contains `change-me` placeholders. Rerunning the script
updates `STRIDASH_IMAGE` to the image argument, which is the intended upgrade
path.

## Shared Caddy mode

This is the expected path when the same VPS already runs another app behind
Caddy.

The script detects a Docker container publishing 80/443 whose image name
includes `caddy`. It then:

- records `STRIDASH_CADDY_MODE=shared` and the Caddy Docker network in
  `deploy/.env`;
- starts Stridash through `docker-compose.shared-caddy.yml` with **no Caddy
  service of its own**;
- attaches the Stridash app to the existing Caddy network as `stridash:3000`;
- appends one marked site block to the existing Caddyfile, backs up the previous
  file as `Caddyfile.stridash.bak`, runs `caddy validate`, and reloads Caddy.

The existing Caddy must publish 80/443, be on a normal Docker bridge network,
and bind-mount `/etc/caddy/Caddyfile` from a host file. Host-installed Caddy and
Caddy instances without a host-mounted Caddyfile are not auto-integrated.

If Stridash's own standalone Caddy is already running, the script keeps the
standalone stack. If `deploy/.env` selects shared mode but no Caddy is running,
setup stops with an explanation rather than starting a conflicting proxy.

If the other app rewrites its Caddyfile later, rerun this script to restore the
managed block. The Stridash app and database volumes are preserved.

To inspect the selected mode:

```bash
grep -E '^STRIDASH_CADDY_MODE=|^SHARED_CADDY_NETWORK=' /opt/stridash/deploy/.env
```

Logs in shared mode:

```bash
cd /opt/stridash
./scripts/docker-prod.sh logs -f app
docker logs -f <existing-caddy-container>
```

## After the first deployment

Open:

```text
https://stridash.example.com
```

Create your account, then connect providers from the dashboard.

Test the deployment account in a new terminal before closing the root session:

```bash
ssh -i ~/.ssh/stridash_vps_ed25519 stridash@VPS_IP
docker info
docker compose version
```

Provider credentials and OAuth settings can be added later to
`/opt/stridash/deploy/.env`, then applied with:

```bash
cd /opt/stridash
./scripts/docker-prod.sh up -d
```

For Strava, set the callback URL in the Strava app to match:

```text
https://stridash.example.com/api/strava/callback
```

## Operations

```bash
cd /opt/stridash

./scripts/docker-prod.sh ps
./scripts/docker-prod.sh logs -f app
./scripts/docker-prod.sh restart app

# Only in standalone mode:
./scripts/docker-prod.sh logs -f caddy

git pull --ff-only
# edit deploy/.env: STRIDASH_IMAGE=...:vX.Y.Z
./scripts/docker-prod.sh pull app
./scripts/docker-prod.sh up -d
```

Database migrations run automatically on app startup. Run only **one app
replica**; the sync queue is single-node.

## Backups

Back up the database daily and copy the dump off the VPS:

```bash
mkdir -p /var/backups/stridash
cd /opt/stridash
./scripts/docker-prod.sh exec -T db \
  pg_dump -U stridash -Fc stridash \
  > "/var/backups/stridash/stridash-$(date +%F).dump"
```

Also back up `/opt/stridash/deploy/.env` securely and separately. Losing
`STRIDASH_ENC_KEY` makes stored provider credentials unrecoverable; you would
have to reconnect the providers.

Take a backup before every upgrade. `docker compose down` keeps Stridash's
volumes; `down -v` deletes them. In shared mode Caddy's certificate volumes
belong to the other app and are not touched by Stridash Compose commands.

## Security notes

- Keep the root session open until you have tested the new `stridash` login.
- Docker group membership grants root-equivalent control. Do not add untrusted
  users to that group.
- Do not publish Postgres or the app container port. The production Compose
  file keeps both private.
- UFW is only the host firewall. Also configure the VPS provider's firewall or
  security group.
- Keep `deploy/.env` at mode `0600` and never commit it.
- In standalone mode Caddy's certificate state lives in Stridash's
  `caddy_data` and `caddy_config` volumes. In shared mode it belongs to the
  existing Caddy stack; keep those volumes across restarts and upgrades.
- In shared mode the script modifies another app's host-mounted Caddyfile. It
  keeps a `Caddyfile.stridash.bak` backup and only touches its marked block.
