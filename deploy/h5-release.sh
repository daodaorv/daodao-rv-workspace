#!/usr/bin/env bash
set -Eeuo pipefail
umask 022
SHA="${1:?commit required}"
RUN="${2:?run required}"
[[ "$SHA" =~ ^[0-9a-f]{40}$ && "$RUN" =~ ^[0-9]+-[0-9]+$ ]] || exit 12
ROOT=/opt/daodaorv-prod
ID="$SHA-$RUN"
PACKAGE="$ROOT/incoming/$ID"
exec 9>"$ROOT/.h5-deploy.lock"
flock -n 9
cmp "$PACKAGE/h5-release.sh" "$0"
cd "$PACKAGE"
sha256sum -c SHA256SUMS >/dev/null
declare -a previous targets sites
sites=(/www/wwwroot/ydadmin.daodaorv.com /www/wwwroot/h5.daodaorv.com)
domains=(ydadmin.daodaorv.com h5.daodaorv.com)
projects=(mobile-admin miniprogram)
for i in 0 1; do
  source="$PACKAGE/h5/${projects[$i]}"
  test "$(cat "$source/version.txt")" = "$SHA"
  test -f "$source/index.html"
  test -z "$(find "$source" -type l -print -quit)"
  previous[$i]="$(readlink -f "${sites[$i]}/current")"
  targets[$i]="${sites[$i]}/releases/$ID"
  test -f "${previous[$i]}/index.html"
  test ! -e "${targets[$i]}"
  mkdir -p "${targets[$i]}"
  cp -a "$source/." "${targets[$i]}/"
  find "${targets[$i]}" -type d -exec chmod 755 {} +
  find "${targets[$i]}" -type f -exec chmod 644 {} +
done
mkdir -p "$ROOT/backups/$ID"
printf '%s\n' "${previous[@]}" > "$ROOT/backups/$ID/previous-h5.txt"
rollback() {
  code=$?
  trap - ERR
  for i in 0 1; do
    ln -sfn "${previous[$i]}" "${sites[$i]}/.rollback-$ID"
    mv -Tf "${sites[$i]}/.rollback-$ID" "${sites[$i]}/current"
  done
  exit "$code"
}
trap rollback ERR
for i in 0 1; do
  ln -s "${targets[$i]}" "${sites[$i]}/.current-$ID"
  mv -Tf "${sites[$i]}/.current-$ID" "${sites[$i]}/current"
done
for i in 0 1; do
  test "$(curl -fsS --max-time 20 "https://${domains[$i]}/version.txt?release=$ID")" = "$SHA"
  curl -fsS --max-time 20 "https://${domains[$i]}/?release=$ID" | cmp - "${targets[$i]}/index.html"
  curl -fsS --max-time 20 "https://${domains[$i]}/api/ready" >/dev/null
done
trap - ERR
printf '%s\n' "$SHA" > "$ROOT/deployed-h5-sha"
printf 'H5 sites released %s\n' "$SHA"
