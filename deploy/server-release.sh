#!/usr/bin/env bash
set -Eeuo pipefail

# This script is copied to the production host and invoked by GitHub Actions.
# It never receives or writes the production .env from GitHub.

ROOT="${DEPLOY_PATH:-/opt/daodaorv-prod}"
SITE="${ADMIN_SITE_PATH:-/www/wwwroot/zulin.daodaorv.com}"
RELEASE_SHA="${RELEASE_SHA:?RELEASE_SHA is required}"
PACKAGE="${RELEASE_PACKAGE:?RELEASE_PACKAGE is required}"
RELEASE_DIR="$ROOT/releases/$RELEASE_SHA"
FRONTEND_DIR="$SITE/releases/$RELEASE_SHA"

test -f "$PACKAGE/frontend/index.html"
test -d "$PACKAGE/frontend/assets"
test -f "$PACKAGE/backend.tar.gz"
mkdir -p "$ROOT/releases" "$SITE/releases"
rm -rf "$RELEASE_DIR" "$FRONTEND_DIR"
mkdir -p "$RELEASE_DIR" "$FRONTEND_DIR"
tar -xzf "$PACKAGE/backend.tar.gz" -C "$RELEASE_DIR" --strip-components=1
cp -a "$PACKAGE/frontend/." "$FRONTEND_DIR/"

cd "$ROOT"
test -f .env
docker compose config >/tmp/daodao-compose-config-$RELEASE_SHA.txt

# Production Compose intentionally keeps the image-only contract and the private
# .env on the server. Build the release source into the image tag consumed by it.
BACKEND_BASE_IMAGE="${BACKEND_BASE_IMAGE:-daodao-backend-base:24-alpine}"
docker image inspect "$BACKEND_BASE_IMAGE" >/dev/null
docker build --build-arg "BASE_IMAGE=$BACKEND_BASE_IMAGE" \
  -t daodaorv-prod-backend:release "$RELEASE_DIR"

docker compose run --rm backend npx prisma migrate deploy --schema /app/prisma/schema.prisma
docker compose up -d backend

for attempt in $(seq 1 30); do
  if curl --fail --silent --show-error http://127.0.0.1:3101/ready | grep -q 'ready'; then
    break
  fi
  sleep 2
done
curl --fail --silent --show-error http://127.0.0.1:3101/ready >/dev/null

ln -sfn "$FRONTEND_DIR" "$SITE/current"
curl --fail --silent --show-error -I "https://${DEPLOY_DOMAIN:-zulin.daodaorv.com}/" >/dev/null
printf 'released %s\n' "$RELEASE_SHA"
