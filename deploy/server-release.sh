#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
# Root-owned entrypoint. SSH can invoke only this fixed release command.
ROOT=/opt/daodaorv-prod
SITE=/www/wwwroot/zulin.daodaorv.com
DOMAIN=zulin.daodaorv.com
SHA="${1:?commit SHA required}"
RUN="${2:?run ID and attempt required}"
[[ "$SHA" =~ ^[0-9a-f]{40}$ && "$RUN" =~ ^[0-9]+-[0-9]+$ ]] || exit 12
ID="$SHA-$RUN"
PACKAGE="$ROOT/incoming/$ID"
RELEASE="$ROOT/releases/$ID"
FRONTEND="$SITE/releases/$ID"
BACKUP="$ROOT/backups/$ID"
BASE=daodao-backend-base:24-alpine
IMAGE=daodaorv-prod-backend:release
NEW_IMAGE="daodaorv-prod-backend:$ID"
mkdir -p "$ROOT/backups" "$ROOT/releases" "$SITE/releases"
exec 9>"$ROOT/.deploy.lock"
flock -n 9 || { echo 'another deployment is running' >&2; exit 11; }
cd "$ROOT"
test -f .env
docker compose config --quiet
# Never render expanded production credentials into logs or /tmp.
test -L "$SITE/current"
PREVIOUS_FRONTEND="$(readlink -f "$SITE/current")"
test -f "$PREVIOUS_FRONTEND/index.html"
[[ "$PREVIOUS_FRONTEND" == "$SITE/releases/"* ]]
OLD_IMAGE="$(docker inspect -f '{{.Image}}' daodaorv-prod-backend)"
docker image inspect "$BASE" >/dev/null
test ! -e "$RELEASE"
test ! -e "$FRONTEND"
test ! -e "$BACKUP"
cmp "$PACKAGE/server-release.sh" "$0" || { echo 'server entrypoint differs; provision reviewed script first' >&2; exit 13; }
# Reject links, traversal, secrets and unexpected package members before extraction.
python3 - "$PACKAGE" "$SHA" <<'PY'
import hashlib,pathlib,sys,tarfile
p=pathlib.Path(sys.argv[1]); sha=sys.argv[2]
assert p.is_dir() and not p.is_symlink()
for x in p.rglob('*'):
 assert not x.is_symlink(), 'package contains symlink'
assert (p/'frontend/version.txt').read_text().strip()==sha
assert (p/'frontend/index.html').is_file() and (p/'frontend/assets').is_dir()
manifest=(p/'SHA256SUMS').read_text().splitlines()
expected=set()
for line in manifest:
 digest,name=line.split('  ',1); q=pathlib.PurePosixPath(name)
 assert not q.is_absolute() and '..' not in q.parts
 assert name not in expected
 expected.add(name)
 assert hashlib.sha256((p/name).read_bytes()).hexdigest()==digest, name
actual={x.relative_to(p).as_posix() for x in p.rglob('*') if x.is_file() and x.name!='SHA256SUMS'}
assert actual==expected
with tarfile.open(p/'backend.tar.gz') as t:
 for m in t.getmembers():
  q=pathlib.PurePosixPath(m.name)
  assert q.parts and q.parts[0]=='backend' and '..' not in q.parts
  assert m.isdir() or m.isfile()
  assert not any(x.startswith('.env') or x in ('storage','node_modules','.git') for x in q.parts)
PY
mkdir -m 700 "$BACKUP" "$RELEASE"
mkdir -m 755 "$FRONTEND"
cp -a docker-compose.yml .env "$BACKUP/"
printf '%s\n' "$OLD_IMAGE" > "$BACKUP/previous-image.txt"
printf '%s\n' "$PREVIOUS_FRONTEND" > "$BACKUP/previous-frontend.txt"
docker tag "$OLD_IMAGE" "daodaorv-prod-backend:rollback-$ID"
tar -xzf "$PACKAGE/backend.tar.gz" -C "$RELEASE" --strip-components=1
cp -a "$PACKAGE/frontend/." "$FRONTEND/"
find "$FRONTEND" -type d -exec chmod 755 {} +
find "$FRONTEND" -type f -exec chmod 644 {} +
test -f "$RELEASE/package.json"
test -f "$RELEASE/prisma/schema.prisma"
docker build --build-arg "BASE_IMAGE=$BASE" --label "org.opencontainers.image.revision=$SHA" -t "$NEW_IMAGE" "$RELEASE"
# Backups are mandatory. No missing database/volume is silently skipped.
docker inspect daodaorv-prod-backend --format '{{json .Mounts}}' > "$BACKUP/mounts.json"
python3 - "$BACKUP/mounts.json" > "$BACKUP/volumes.txt" <<'PY'
import json,sys
mounts=json.load(open(sys.argv[1])); volumes=[m['Name'] for m in mounts if m['Type']=='volume' and m['Destination'].startswith('/app/storage/')]
assert len(volumes)==4, 'expected all four private media volumes'
print('\n'.join(volumes))
PY
STOPPED=0
SWITCHED=0
ADDRESS_GUARD="$ROOT/.account-address-rollback-blocked"
GUARD_CREATED=0
arm_address_guard() {
 local before
 before="$(address_table_exists)" || return 1
 [[ "$before" =~ ^[01]$ ]] || return 1
 if [ "$before" = 1 ] && [ ! -e "$ADDRESS_GUARD" ]; then
  printf '%s\n' "$BACKUP" > "$ADDRESS_GUARD"
  GUARD_CREATED=1
 fi
}
address_table_exists() {
 docker exec -i daodaorv-prod-mysql sh -c 'mysql -u root -p"$MYSQL_ROOT_PASSWORD" -N -B "$MYSQL_DATABASE"' <<'SQL'
SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND LOWER(table_name)='accountaddress';
SQL
}
rollback() {
 code=$?
 trap - ERR
 set +e
 # Capture the failing container before restoring the previous image.
 docker logs --tail 200 daodaorv-prod-backend > "$BACKUP/backend-failure.log" 2>&1
 # Only the attempt which armed the guard may prove it did not drop the table.
 if [ "$GUARD_CREATED" = 1 ] && address_after="$(address_table_exists)" && [ "$address_after" = 1 ]; then
  rm -f -- "$ADDRESS_GUARD"
 fi
 if [ -e "$ADDRESS_GUARD" ]; then
  docker compose stop backend || echo '紧急告警：无法停止后端，请立即隔离写入！' >&2
  original_backup="$(cat "$ADDRESS_GUARD")"
  printf '发布失败（退出码 %s），AccountAddress 删除风险尚未解除，已阻止旧镜像自动启动。请保持停写，核对首次备份 %s/production.sql 和 _prisma_migrations，在隔离库恢复并验证表结构、数据和迁移账本，经授权后恢复兼容版本或前向修复。\n' "$code" "$original_backup" >&2
  exit "$code"
 fi
 if [ "$SWITCHED" = 1 ]; then
  ln -s "$PREVIOUS_FRONTEND" "$SITE/.rollback-$ID"
  mv -Tf "$SITE/.rollback-$ID" "$SITE/current"
 fi
 if [ "$STOPPED" = 1 ]; then
  docker tag "$OLD_IMAGE" "$IMAGE"
  docker compose up -d --no-deps --force-recreate backend
 fi
 docker logs --tail 100 daodaorv-prod-backend > "$BACKUP/backend-rollback.log" 2>&1
 printf 'failed (exit %s); application rollback attempted; database NOT restored; backups: %s\n' "$code" "$BACKUP" >&2
 exit "$code"
}
trap rollback ERR
# Pause application writes for a consistent database + media snapshot.
STOPPED=1
docker compose stop backend
# MySQL logical backup with a single-transaction consistent snapshot.
# Credentials are read from the container's own environment, never rendered on the host command line.
docker exec daodaorv-prod-mysql sh -c 'mysqldump -u root -p"$MYSQL_ROOT_PASSWORD" --single-transaction --routines --triggers --databases "$MYSQL_DATABASE"' > "$BACKUP/production.sql"
test -s "$BACKUP/production.sql"
# Structural sanity check: a valid dump must contain DDL, not just an error payload.
grep -q 'CREATE TABLE' "$BACKUP/production.sql"
while IFS= read -r volume; do
 docker run --rm --network none -v "$volume:/source:ro" -v "$BACKUP:/backup" "$BASE" tar -czf "/backup/$volume.tgz" -C /source .
 tar -tzf "$BACKUP/$volume.tgz" >/dev/null
done < "$BACKUP/volumes.txt"
arm_address_guard
docker tag "$NEW_IMAGE" "$IMAGE"
docker compose run --rm --no-deps backend npx prisma migrate deploy --schema /app/prisma/schema.prisma
docker compose up -d --no-deps --force-recreate backend
ready() {
 curl --fail --silent --max-time 5 http://127.0.0.1:3101/ready | python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if d.get("data",{}).get("status")=="ready" else 1)'
}
for attempt in $(seq 1 45); do
 if ready 2>/dev/null; then break; fi
 sleep 2
done
ready
[ "$(docker inspect -f '{{.Image}}' daodaorv-prod-backend)" = "$(docker image inspect -f '{{.Id}}' "$NEW_IMAGE")" ]
docker compose exec -T backend npx prisma migrate status --schema /app/prisma/schema.prisma
ln -s "$FRONTEND" "$SITE/.current-$ID"
mv -Tf "$SITE/.current-$ID" "$SITE/current"
SWITCHED=1
[ "$(curl -fsS --max-time 20 "https://$DOMAIN/version.txt?release=$ID")" = "$SHA" ]
curl -fsS --max-time 20 "https://$DOMAIN/?release=$ID" > "$BACKUP/public-index.html"
cmp "$FRONTEND/index.html" "$BACKUP/public-index.html"
python3 - "$FRONTEND/index.html" "$DOMAIN" <<'PY'
import re,sys,urllib.request
html=open(sys.argv[1]).read()
assets=re.findall(r'(?:src|href)="(/assets/[^"?]+)',html)
assert assets
for asset in assets:
 with urllib.request.urlopen('https://'+sys.argv[2]+asset,timeout=20) as r:
  assert r.status==200 and r.read(1)
PY
printf '%s\n' "$SHA" > "$ROOT/deployed-sha"
printf '%s\n' "$ID" > "$ROOT/deployed-release"
rm -f -- "$ADDRESS_GUARD"
trap - ERR
# Keep three newest releases plus the current and previous rollback targets.
python3 - "$ROOT/releases" "$SITE/releases" "$RELEASE" "$FRONTEND" "$PREVIOUS_FRONTEND" <<'PY'
import pathlib,re,shutil,sys
protected=set(sys.argv[3:]); previous=pathlib.Path(sys.argv[5]).name
for base in sys.argv[1:3]:
 root=pathlib.Path(base)
 dirs=sorted((p for p in root.iterdir() if p.is_dir() and not p.is_symlink() and re.fullmatch(r'[a-f0-9]{40}-[0-9]+-[0-9]+',p.name)),key=lambda p:p.stat().st_mtime,reverse=True)
 for p in dirs[3:]:
  if str(p) not in protected and p.name!=previous:
   shutil.rmtree(p)
PY
printf 'released %s; backups %s\n' "$SHA" "$BACKUP"
