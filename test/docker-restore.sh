#!/usr/bin/env bash
# Downloads a backup from the site in Docker, deletes everything, and sets the site up again as docs/hosting.md says.
# GitHub runs this (see .github/workflows/ci.yml). Never run it where a real site runs: it deletes the volumes.
set -euo pipefail
[ -n "${CI:-}" ] || { echo 'Only for GitHub: this deletes the data of the site.'; exit 1; }
site=http://127.0.0.1:3000/api
cookies=$(mktemp)

ask() { curl -fsS -b "$cookies" -c "$cookies" -H 'Content-Type: application/json' "$@"; }
sign_in() { ask "$site/login" -d "{\"email\":\"boss@x.org\",\"password\":\"$1\"}" > /dev/null; }
start() {
  docker compose up -d
  for _ in $(seq 30); do curl -fsS "$site/config" > /dev/null 2>&1 && return; sleep 1; done
  docker compose logs
  return 1
}

export SITE_OWNER="Ana O'Brien & Co" SMTP_PASS='50% of $HOME "#1" \n'
owner=$SITE_OWNER pass=$SMTP_PASS
start
first=$(docker compose exec -T app node create-admin.js boss@x.org Boss | sed -n 's/.*password: \([^ ]*\).*/\1/p')
sign_in "$first"
ask "$site/password" -d "{\"current\":\"$first\",\"next\":\"long-password-1\"}" > /dev/null
ask "$site/admin/backup" -d '{}' > /dev/null
for _ in $(seq 60); do
  ask "$site/admin/backup" | grep -q '"state":"ready"' && break
  sleep 1
done
ask "$site/admin/backup/file" -o backup.zip
docker compose down -v
unset SITE_OWNER SMTP_PASS

# The new server: only the code, the zip and the command from the docs
unzip -o backup.zip
command=$(grep -o 'docker compose run --rm .*' docs/hosting.md)
echo "$command"
bash -c "$command"
start
sign_in long-password-1
ask "$site/me" | grep -q '"name":"Boss"'
[ "$(docker compose exec -T app printenv SITE_OWNER)" = "$owner" ]
[ "$(docker compose exec -T app printenv SMTP_PASS)" = "$pass" ]
docker compose down -v
echo 'The site is back, with its people and settings.'
