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
LOCK_FILE="$ROOT/.deploy.lock"
BACKUP_DIR="$ROOT/backups/$RELEASE_SHA"
mkdir -p "$ROOT/backups" "$ROOT/releases" "$SITE/releases"
exec 9>"$LOCK_FILE"
flock -n 9 || { echo 'another deployment is already running' >&2; exit 11; }

test -f "$PACKAGE/frontend/index.html"
test -d "$PACKAGE/frontend/assets"
test -f "$PACKAGE/backend.tar.gz"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
cp -a "$ROOT/docker-compose.yml" "$BACKUP_DIR/docker-compose.yml"
cp -a "$ROOT/.env" "$BACKUP_DIR/.env"
chmod 600 "$BACKUP_DIR/.env"
if docker ps --format '{{.Names}}' | grep -qx 'daodaorv-prod-postgres'; then
  docker exec daodaorv-prod-postgres pg_dump -U daodaorv -d daodaorv -Fc > "$BACKUP_DIR/production.dump"
  chmod 600 "$BACKUP_DIR/production.dump"
fi
for volume in daodaorv-prod_daodaorv-prod-uploads daodaorv-prod_daodaorv-prod-contracts daodaorv-prod_daodaorv-prod-acceptance daodaorv-prod_daodaorv-prod-finance; do
  if docker volume inspect "$volume" >/dev/null 2>&1; then
    docker run --rm -v "$volume:/source:ro" -v "$BACKUP_DIR:/backup" alpine:3.20 tar -czf "/backup/$volume.tgz" -C /source .
  fi
done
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
test "$(cat "$SITE/current/version.txt")" = "$RELEASE_SHA"
curl --fail --silent --show-error -I "https://${DEPLOY_DOMAIN:-zulin.daodaorv.com}/" >/dev/null
printf 'released %s\n' "$RELEASE_SHA"
