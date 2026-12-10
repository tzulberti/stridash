# GitHub Actions releases

## Container image releases

`.github/workflows/docker-release.yml` runs when a Git tag beginning with `v`
is pushed. It builds the production `Dockerfile` for `linux/amd64` and
`linux/arm64`, publishes the exact tag to GitHub Container Registry, and writes
the image digest to the Actions run summary.

The image is:

```text
ghcr.io/<github-owner>/<repository>:<tag>
```

No Docker Hub secrets are required. The workflow uses the repository's
`GITHUB_TOKEN` with `packages: write`.

### Before the first release

1. Merge the workflow and any deployment changes before tagging.
2. Push a valid Docker tag without slashes, for example:
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
3. Wait for **Publish container image** to finish.
4. If the GHCR package is private, either:
   - make the package public in GitHub → Packages, or
   - log the VPS deployment user in with a GitHub token that has
     `read:packages`.

The workflow does not publish `latest`; deploy an exact version tag or digest.

### Deploy the published image

Set `STRIDASH_IMAGE` in `deploy/.env`:

```dotenv
STRIDASH_IMAGE=ghcr.io/<owner>/<repository>:v0.1.0
```

Then:

```bash
./scripts/docker-prod.sh pull app
./scripts/docker-prod.sh up -d
```

The VPS no longer needs the source tree to build the application image. It only
needs the Compose files, `deploy/.env`, and the Caddyfile.

To upgrade, change `STRIDASH_IMAGE` to a new release tag, pull, and recreate:

```bash
git pull --ff-only
# edit deploy/.env
./scripts/docker-prod.sh pull app
./scripts/docker-prod.sh up -d
```
