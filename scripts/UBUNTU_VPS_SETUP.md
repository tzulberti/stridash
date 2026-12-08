# Ubuntu VPS bootstrap and first deployment

`setup_ubuntu_vps.sh` automates the fresh-server path in
[`docs/deployment.md`](../docs/deployment.md): it creates a dedicated
`stridash` Linux account, installs Docker, configures the host firewall, clones
the repository into `/opt/stridash`, generates production secrets, builds the
Compose stack and verifies HTTPS.

It deliberately uses a **different account and directory from the
crown-and-grimoire deployment**: `stridash` and `/opt/stridash`.

## Prerequisites

- Ubuntu 22.04, 24.04, 26.04 or 26.10, with systemd.
- Root SSH access to the VPS.
- A DNS `A` record (and `AAAA` if using IPv6) for the Stridash hostname,
  pointing at the VPS **before** you run the script.
- Inbound TCP 80 and 443 open in both UFW and the VPS provider firewall.
- The **public** SSH key you want to use for the deployment account.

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

```bash
bash /root/setup_ubuntu_vps.sh \
  /root/stridash_vps_ed25519.pub \
  stridash.example.com
```

The optional third argument overrides the deployment username, but the default
is `stridash` and the `crown` account is explicitly rejected:

```bash
bash /root/setup_ubuntu_vps.sh /root/key.pub stridash.example.com stridash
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
6. Creates `/opt/stridash/deploy/.env` with random values for
   `POSTGRES_PASSWORD`, `STRIDASH_JWT_SECRET` and `STRIDASH_ENC_KEY`, plus the
   public URL.
7. Builds the production stack, applies migrations through the container
   entrypoint, and polls `https://DOMAIN/api/health`.

If `deploy/.env` already exists, it is preserved only when it targets the same
domain and no longer contains `change-me` placeholders.

## Port conflicts

The production stack runs its own Caddy container and publishes host ports
`80` and `443`. The script checks these ports before starting and aborts rather
than disrupting another service.

If the VPS already runs another stack on those ports — for example the
crown-and-grimoire staging Caddy — use a separate VPS or put Stridash behind the
existing shared reverse proxy. That shared-proxy layout is not automated here.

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
./scripts/docker-prod.sh logs -f app caddy
./scripts/docker-prod.sh restart app

git pull --ff-only
./scripts/docker-prod.sh up -d --build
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

Take a backup before every upgrade. `docker compose down` keeps the Postgres
and Caddy volumes; `down -v` deletes them.

## Security notes

- Keep the root session open until you have tested the new `stridash` login.
- Docker group membership grants root-equivalent control. Do not add untrusted
  users to that group.
- Do not publish Postgres or the app container port. The production Compose
  file keeps both private.
- UFW is only the host firewall. Also configure the VPS provider's firewall or
  security group.
- Keep `deploy/.env` at mode `0600` and never commit it.
- Caddy's certificate state lives in the `caddy_data` and `caddy_config`
  volumes; keep them across restarts and upgrades.
