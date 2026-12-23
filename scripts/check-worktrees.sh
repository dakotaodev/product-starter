#!/usr/bin/env bash
# Only use with ephemeral CI checkouts. Reset the second project, never the first.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" = true ]] || exit 1
second=$(mktemp -d)
git worktree add --detach "$second" HEAD
trap 'git worktree remove --force "$second"' EXIT
project() { awk -F'"' '/^project_id =/ {print $2}' supabase/config.toml; }
first=$(project)
[[ "$first" == starter-* ]]
count() {
  docker exec "supabase_db_$first" psql -U postgres -d postgres -Atc 'select count(*) from public.notes'
}
before=$(count)
# Playwright wrote a note to the first project.
[[ "$before" -gt 0 ]]
(
  cd "$second"
  export STARTER_SLOT=2
  node scripts/local.mjs config
  [[ "$(project)" != "$first" ]]
  pnpm run setup
  trap 'pnpm db:stop' EXIT
  pnpm db:reset
  pnpm test:integration
)
[[ "$(count)" == "$before" ]]
