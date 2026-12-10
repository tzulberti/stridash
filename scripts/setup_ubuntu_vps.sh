#!/usr/bin/env bash
# Bootstrap an Ubuntu VPS and deploy the Stridash production Compose stack.
# Run on the VPS as root, not on your workstation.
set -euo pipefail
umask 022

REPO_URL=${STRIDASH_REPO_URL:-https://github.com/tzulberti/stridash.git}
BRANCH=${STRIDASH_BRANCH:-main}
DEPLOY_ROOT=/opt/stridash
DEFAULT_USER=stridash

usage() {
    cat <<'EOF'
Usage: bash setup_ubuntu_vps.sh SSH_PUBLIC_KEY_FILE DOMAIN IMAGE [DEPLOY_USER]

Creates a dedicated deployment account (default: stridash), installs Docker
Engine and Compose from Docker's official Ubuntu apt repository, configures UFW
for SSH and HTTP/HTTPS, clones Stridash into /opt/stridash, generates
deploy/.env with random secrets, pulls the published application image, and
verifies HTTPS.

IMAGE is the exact image tag (or digest) produced by the v* release workflow:

  ghcr.io/your-github-user/stridash:v0.1.0
  ghcr.io/your-github-user/stridash@sha256:...

If another Dockerised Caddy already owns ports 80/443, Stridash joins that
Caddy's Docker network and the script appends a marked site block to its
Caddyfile. Otherwise Stridash runs its own Caddy container.

Private registry images must already be accessible to the deployment user's
Docker login, or set STRIDASH_REGISTRY_USERNAME / STRIDASH_REGISTRY_TOKEN in the
environment running this script.

Example:
  bash setup_ubuntu_vps.sh /root/stridash-vps.pub stridash.example.com \
    ghcr.io/your-github-user/stridash:v0.1.0

The DOMAIN must already resolve to this VPS (A/AAAA record) so Caddy can obtain
a certificate. Run as root on Ubuntu 22.04, 24.04, 26.04 or 26.10 with systemd.
Existing authorized keys are preserved. The deployment user gets Docker access
(equivalent to root privileges) but not sudo.
EOF
}

die() { printf 'Error: %s\n' "$*" >&2; exit 1; }
warn() { printf 'Warning: %s\n' "$*" >&2; }

set_env_value() {
    local file=$1 key=$2 value=$3
    if grep -q "^${key}=" "$file"; then
        sed -i "s|^${key}=.*|${key}=${value}|" "$file"
    else
        printf '\n%s=%s\n' "$key" "$value" >> "$file"
    fi
}

registry_for_image() {
    local first=${1%%/*}
    if [[ $first == *.* || $first == *:* || $first == localhost ]]; then
        printf '%s\n' "$first"
    else
        printf 'docker.io\n'
    fi
}

# Add/update a clearly marked site block in an existing Caddyfile. The marker
# allows safe reruns without accumulating duplicate site definitions.
configure_shared_caddy() {
    local domain=$1 caddyfile=$2 container=$3
    local start_marker='# BEGIN STRIDASH MANAGED (setup_ubuntu_vps.sh)'
    local end_marker='# END STRIDASH MANAGED'

    [[ -f $caddyfile && ! -L $caddyfile ]] || die "Existing Caddy config is not a regular file: $caddyfile"

    local backup="${caddyfile}.stridash.bak"
    local tmp
    tmp=$(mktemp)
    cp -p "$caddyfile" "$backup"
    awk -v start="$start_marker" -v end="$end_marker" '
        $0 == start { skip = 1; next }
        $0 == end { skip = 0; next }
        !skip { print }
    ' "$caddyfile" > "$tmp"

    cat >> "$tmp" <<EOF

$start_marker
https://$domain {
	encode zstd gzip
	reverse_proxy stridash:3000
	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains"
		-Server
	}
}
$end_marker
EOF

    cat "$tmp" > "$caddyfile"
    rm -f "$tmp"

    if ! docker exec "$container" caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; then
        cat "$backup" > "$caddyfile"
        docker exec "$container" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || true
        die "Caddy rejected the merged config; restored $backup."
    fi
    if ! docker exec "$container" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; then
        cat "$backup" > "$caddyfile"
        docker exec "$container" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || true
        die "Caddy reload failed; restored $backup."
    fi
    echo "Updated existing Caddy config: $caddyfile"
}

if [[ ${1:-} == --help || ${1:-} == -h ]]; then
    usage
    exit 0
fi
[[ $# -ge 3 && $# -le 4 ]] || { usage >&2; exit 1; }

public_key_file=$1
domain=${2,,}
image=$3
deploy_user=${4:-$DEFAULT_USER}

[[ $EUID == 0 ]] || die 'Run this script as root on the VPS.'
[[ -f $public_key_file && -r $public_key_file ]] || die 'SSH public key file is missing or unreadable.'
if grep -q 'PRIVATE KEY' "$public_key_file"; then
    die 'Provide the .pub file, never the private key.'
fi
[[ $domain =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ && $domain == *.* ]] ||
    die 'DOMAIN must be a bare hostname such as stridash.example.com (no scheme or path).'
[[ $image =~ ^[A-Za-z0-9._/@:-]+$ ]] ||
    die 'IMAGE must be a container image reference such as ghcr.io/owner/stridash:v1.2.3 or an @sha256 digest.'
if [[ $image != *@* && ${image##*/} != *:* ]]; then
    die 'IMAGE must include an exact tag or digest; do not deploy an implicit latest.'
fi
[[ $deploy_user =~ ^[a-z][a-z0-9_-]{0,30}$ && $deploy_user != root ]] ||
    die 'Choose a non-root Linux username (1–31 characters).'

# shellcheck disable=SC1091
source /etc/os-release
[[ ${ID:-} == ubuntu ]] || die 'Only Ubuntu is supported.'
case ${VERSION_ID:-} in
    22.04|24.04|26.04|26.10) ;;
    *) die 'Use Ubuntu 22.04, 24.04, 26.04 or 26.10.' ;;
esac
[[ -d /run/systemd/system ]] || die 'A running systemd host is required.'
architecture=$(dpkg --print-architecture)
case $architecture in
    amd64|arm64|armhf|s390x|ppc64el) ;;
    *) die "Unsupported Docker architecture: $architecture" ;;
esac

# Do not silently remove another container runtime from an existing server.
conflicts=()
for package in docker.io docker-compose docker-compose-v2 docker-doc docker-buildx podman-docker containerd runc; do
    if [[ $(dpkg-query -W -f='${Status}' "$package" 2>/dev/null || true) == 'install ok installed' ]]; then
        conflicts+=("$package")
    fi
done
[[ ${#conflicts[@]} == 0 ]] || die "Conflicting packages installed: ${conflicts[*]}. Review/remove them before rerunning."

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git openssh-client openssl ufw

command -v ssh-keygen >/dev/null || die 'Install openssh-client before running this script.'
ssh-keygen -lf "$public_key_file" >/dev/null || die 'The supplied file is not an SSH public key.'

# ─── Dedicated deployment account ────────────────────────────────────────────

if id "$deploy_user" >/dev/null 2>&1; then
    [[ $(id -u "$deploy_user") -ge 1000 ]] || die 'Refusing to modify a system account.'
    user_home=$(getent passwd "$deploy_user" | cut -d: -f6)
    user_shell=$(getent passwd "$deploy_user" | cut -d: -f7)
    [[ $user_shell == /bin/bash ]] || die 'Existing deployment account must use /bin/bash.'
else
    useradd --create-home --shell /bin/bash "$deploy_user"
    user_home=$(getent passwd "$deploy_user" | cut -d: -f6)
fi
[[ $user_home == /* && $user_home != / && -d $user_home && ! -L $user_home ]] ||
    die 'Deployment account needs a regular absolute home directory.'
deploy_group=$(id -gn "$deploy_user")
ssh_dir="$user_home/.ssh"
authorized_keys="$ssh_dir/authorized_keys"
[[ ! -L $ssh_dir && ! -L $authorized_keys ]] || die 'Refusing to modify symlinked SSH files.'
install -d -m 0700 -o "$deploy_user" -g "$deploy_group" "$ssh_dir"
touch "$authorized_keys"
chown "$deploy_user:$deploy_group" "$authorized_keys"
chmod 0600 "$authorized_keys"
# Add a separator first so a pre-existing final line without a newline is safe.
while IFS= read -r key || [[ -n $key ]]; do
    [[ -z $key || $key == \#* ]] && continue
    if ! grep -qxF -- "$key" "$authorized_keys"; then
        printf '\n%s\n' "$key" >> "$authorized_keys"
    fi
done < "$public_key_file"

# ─── Docker Engine + Compose ─────────────────────────────────────────────────

install -m 0755 -d /etc/apt/keyrings
key_temp=$(mktemp)
trap 'rm -f "$key_temp"' EXIT
curl --fail --silent --show-error --location --retry 3 \
    https://download.docker.com/linux/ubuntu/gpg -o "$key_temp"
install -m 0644 "$key_temp" /etc/apt/keyrings/docker.asc
cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $architecture
Signed-By: /etc/apt/keyrings/docker.asc
EOF
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now containerd.service docker.service
for _ in $(seq 1 20); do
    docker info >/dev/null 2>&1 && break
    sleep 1
done
getent group docker >/dev/null || groupadd docker
usermod -aG docker "$deploy_user"
runuser -u "$deploy_user" -- docker info --format 'Docker Engine: {{.ServerVersion}}'
runuser -u "$deploy_user" -- docker compose version

# ─── Host firewall ───────────────────────────────────────────────────────────

# Preserve non-web rules, but make sure a new VPS is not left wide open.
ssh_ports=$(sshd -T 2>/dev/null | awk '$1 == "port" { print $2 }' | sort -u)
[[ -n $ssh_ports ]] || ssh_ports=22
for port in $ssh_ports; do
    ufw allow "$port/tcp" >/dev/null
done
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw --force enable >/dev/null
printf 'UFW enabled: SSH port(s) %s, HTTP 80, HTTPS 443/tcp+udp.\n' "$ssh_ports"

# ─── Clone/update Stridash ──────────────────────────────────────────────────

[[ ! -L $DEPLOY_ROOT ]] || die 'Refusing to modify a symlinked deployment directory.'
if [[ -d $DEPLOY_ROOT/.git ]]; then
    [[ $(stat -c %U "$DEPLOY_ROOT") == "$deploy_user" ]] ||
        die "$DEPLOY_ROOT is not owned by $deploy_user."
    runuser -u "$deploy_user" -- git -C "$DEPLOY_ROOT" fetch --prune origin
    runuser -u "$deploy_user" -- git -C "$DEPLOY_ROOT" checkout "$BRANCH"
    runuser -u "$deploy_user" -- git -C "$DEPLOY_ROOT" pull --ff-only origin "$BRANCH"
elif [[ -e $DEPLOY_ROOT && -n $(ls -A "$DEPLOY_ROOT" 2>/dev/null) ]]; then
    die "$DEPLOY_ROOT exists and is not a Stridash git checkout."
else
    install -d -m 0750 -o "$deploy_user" -g "$deploy_group" "$DEPLOY_ROOT"
    runuser -u "$deploy_user" -- git clone --branch "$BRANCH" "$REPO_URL" "$DEPLOY_ROOT"
fi

# ─── Production secrets ─────────────────────────────────────────────────────

env_file="$DEPLOY_ROOT/deploy/.env"
if [[ -e $env_file ]]; then
    current_domain=$(sed -n 's/^STRIDASH_DOMAIN=//p' "$env_file" | head -n 1 | tr -d '"')
    [[ $current_domain == "$domain" ]] ||
        die "$env_file already exists for domain '${current_domain:-<unset>}'. Edit it or remove it before rerunning."
    if grep -q 'change-me' "$env_file"; then
        die "$env_file still contains placeholder secrets; fix it before rerunning."
    fi
    echo "Keeping existing $env_file"
else
    postgres_password=$(openssl rand -hex 32)
    jwt_secret=$(openssl rand -hex 32)
    encryption_key=$(openssl rand -hex 32)
    cat > "$env_file" <<EOF
# Generated by setup_ubuntu_vps.sh. Keep this file private and backed up.
STRIDASH_DOMAIN=$domain
STRIDASH_PUBLIC_URL=https://$domain
STRIDASH_IMAGE=$image

POSTGRES_USER=stridash
POSTGRES_PASSWORD=$postgres_password
POSTGRES_DB=stridash

STRIDASH_JWT_SECRET=$jwt_secret
STRIDASH_ENC_KEY=$encryption_key
STRIDASH_VERSION=0.1.0
STRIDASH_CADDY_MODE=standalone

# Provider/OAuth settings can be added later, then restart with:
#   ./scripts/docker-prod.sh up -d
EOF
fi
set_env_value "$env_file" STRIDASH_IMAGE "$image"
chown "$deploy_user:$deploy_group" "$env_file"
chmod 0600 "$env_file"

# ─── Caddy mode, port and DNS preflight ─────────────────────────────────────

caddy_mode=standalone
shared_caddy_container=''
shared_caddy_network=''
shared_caddyfile=''
existing_mode=$(sed -n 's/^STRIDASH_CADDY_MODE=//p' "$env_file" | tail -n 1 | tr -d '"')

if ss -ltn | tail -n +2 | awk '$4 ~ /:80$/ || $4 ~ /:443$/' | grep -E '.' >/dev/null; then
    caddy_row=$(docker ps --format '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Ports}}' |
        awk -F'\t' '($4 ~ /:80->/ || $4 ~ /:443->/) && tolower($3) ~ /caddy/ { print; exit }')
    shared_caddy_container=$(printf '%s' "$caddy_row" | cut -f1)
    if [[ -z $shared_caddy_container ]]; then
        die 'Ports 80/443 are already in use, but no Caddy container owns them. This script only supports sharing an existing Dockerised Caddy.'
    fi

    caddy_project=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$shared_caddy_container" 2>/dev/null || true)
    caddy_service=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.service"}}' "$shared_caddy_container" 2>/dev/null || true)
    if [[ $caddy_project == stridash-prod && $caddy_service == caddy ]]; then
        # Already deployed in standalone mode.
        caddy_mode=standalone
        shared_caddy_container=''
    else
        caddy_mode=shared
        shared_caddy_network=$(docker inspect -f \
            '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}}{{"\n"}}{{end}}' \
            "$shared_caddy_container" |
            awk 'NF && $0 != "bridge" && $0 != "host" && $0 != "none" { print; exit }')
        [[ -n $shared_caddy_network ]] ||
            die "Could not determine a Docker network for existing Caddy container $shared_caddy_container."
        shared_caddyfile=$(docker inspect -f \
            '{{range .Mounts}}{{if eq .Destination "/etc/caddy/Caddyfile"}}{{.Source}}{{end}}{{end}}' \
            "$shared_caddy_container")
        [[ -n $shared_caddyfile ]] ||
            die "Could not find the host Caddyfile mounted into $shared_caddy_container. Mount /etc/caddy/Caddyfile from a host file and rerun."
    fi
elif [[ $existing_mode == shared ]]; then
    die 'deploy/.env selects shared Caddy mode, but no Caddy is listening on ports 80/443. Start the shared Caddy or set STRIDASH_CADDY_MODE=standalone.'
fi

set_env_value "$env_file" STRIDASH_CADDY_MODE "$caddy_mode"
if [[ $caddy_mode == shared ]]; then
    set_env_value "$env_file" SHARED_CADDY_NETWORK "$shared_caddy_network"
    echo "Using existing Caddy container $shared_caddy_container on network $shared_caddy_network"
else
    echo 'Using the standalone Caddy container from docker-compose.prod.yml'
fi

public_ip=$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)
if [[ -z $public_ip ]]; then
    public_ip=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{ print $7; exit }' || true)
fi
resolved_ip=$(getent ahostsv4 "$domain" 2>/dev/null | awk 'NR == 1 { print $1 }')
if [[ -z $resolved_ip ]]; then
    warn "$domain does not resolve yet. Caddy may keep retrying the certificate challenge."
elif [[ -n $public_ip && $resolved_ip != "$public_ip" ]]; then
    warn "$domain resolves to $resolved_ip, not this host ($public_ip). This is normal behind Cloudflare, but HTTPS verification may need DNS-only mode or a proxy-aware setup."
else
    echo "DNS check: $domain → $resolved_ip"
fi

# ─── Pull, migrate, start, verify ───────────────────────────────────────────

if [[ -n ${STRIDASH_REGISTRY_USERNAME:-} || -n ${STRIDASH_REGISTRY_TOKEN:-} ]]; then
    [[ -n ${STRIDASH_REGISTRY_USERNAME:-} && -n ${STRIDASH_REGISTRY_TOKEN:-} ]] ||
        die 'Set both STRIDASH_REGISTRY_USERNAME and STRIDASH_REGISTRY_TOKEN, or neither.'
    registry=$(registry_for_image "$image")
    printf '%s' "$STRIDASH_REGISTRY_TOKEN" |
        runuser -u "$deploy_user" -- docker login "$registry" -u "$STRIDASH_REGISTRY_USERNAME" --password-stdin
fi

echo "Pulling published image: $image"
runuser -u "$deploy_user" -- bash -lc \
    "cd $(printf '%q' "$DEPLOY_ROOT") && ./scripts/docker-prod.sh pull app"
echo 'Starting Stridash...'
runuser -u "$deploy_user" -- bash -lc \
    "cd $(printf '%q' "$DEPLOY_ROOT") && ./scripts/docker-prod.sh up -d"

if [[ $caddy_mode == shared ]]; then
    configure_shared_caddy "$domain" "$shared_caddyfile" "$shared_caddy_container"
fi

health_ok=false
for _ in $(seq 1 60); do
    if curl -fsS --max-time 5 "https://$domain/api/health" >/dev/null 2>&1; then
        health_ok=true
        break
    fi
    sleep 2
done

if [[ $health_ok != true ]]; then
    echo 'Recent app/Caddy logs:' >&2
    runuser -u "$deploy_user" -- bash -lc \
        "cd $(printf '%q' "$DEPLOY_ROOT") && ./scripts/docker-prod.sh logs --tail=100 app" >&2 || true
    if [[ $caddy_mode == shared ]]; then
        docker logs --tail=100 "$shared_caddy_container" >&2 || true
    else
        runuser -u "$deploy_user" -- bash -lc \
            "cd $(printf '%q' "$DEPLOY_ROOT") && ./scripts/docker-prod.sh logs --tail=100 caddy" >&2 || true
    fi
    die "The stack started, but https://$domain/api/health is not healthy. Check DNS, the provider firewall, and the logs above."
fi

printf '\nStridash is deployed at https://%s\n' "$domain"
printf 'Deployment user: %s\n' "$deploy_user"
printf 'Deployment dir:  %s\n' "$DEPLOY_ROOT"
printf 'Environment:     %s\n' "$env_file"
printf 'Image:           %s\n' "$image"
printf 'Caddy mode:      %s\n' "$caddy_mode"
if [[ $caddy_mode == shared ]]; then
    printf 'Shared Caddy:    %s\n' "$shared_caddy_container"
    printf 'Shared network:  %s\n' "$shared_caddy_network"
fi
printf '\nTest the new login before closing this root session:\n'
printf '  ssh %s@%s\n' "$deploy_user" "${public_ip:-VPS_IP}"
printf '\nUseful commands:\n'
printf '  cd %s\n' "$DEPLOY_ROOT"
printf '  ./scripts/docker-prod.sh ps\n'
printf '  ./scripts/docker-prod.sh logs -f app\n'
if [[ $caddy_mode == shared ]]; then
    printf '  docker logs -f %s\n' "$shared_caddy_container"
else
    printf '  ./scripts/docker-prod.sh logs -f caddy\n'
fi
printf '  git pull --ff-only\n'
printf '  # update STRIDASH_IMAGE in deploy/.env, then:\n'
printf '  ./scripts/docker-prod.sh pull app && ./scripts/docker-prod.sh up -d\n'
printf '\nDocker access is root-equivalent. Keep %s off untrusted accounts.\n' "$deploy_user"
