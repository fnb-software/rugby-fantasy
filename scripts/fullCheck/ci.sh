#!/usr/bin/env bash
# The jobs of .github/workflows/full-check.yml, kept here so that changing a check
# needs no change to the workflow.
#   bash head/scripts/fullCheck/ci.sh <app|extension> <base branch sha>
# Run from the folder that holds the pull request's checkout, head/.
set -euo pipefail
export NEXT_TELEMETRY_DISABLED=1
failed=()

main() {
  local job=$1 base_sha=$2 merge_base
  merge_base=$(git -C head merge-base HEAD "$base_sha")
  git -C head worktree add --detach ../base "$merge_base"
  "job_$job"
  if ((${#failed[@]})); then
    printf '::error::Failed: %s\n' "${failed[@]}"
    exit 1
  fi
}

job_app() {
  local tree
  for tree in head base; do
    (cd "$tree" && npm ci)
  done
  check 'Test the comparison' in_dir head node_modules/.bin/tsx --test 'scripts/fullCheck/*.test.ts'
  check 'Lint' compare lint
  check 'Types' compare tsc
  check 'Tests' compare test
  # last: it writes files that lint and tsc would read
  check 'Build' in_dir head npm run build
}

# Always run: telling whether an app/ file the extension imports changed is not worth it
job_extension() {
  local tree
  # the app/ files the extension imports resolve their packages at the root
  for tree in head base; do
    (cd "$tree" && npm ci && cd extension && npm ci)
  done
  check 'Types' compare extension-tsc
  check 'Build for Chrome' in_dir head/extension npm run build:chrome
  check 'Build for Firefox' in_dir head/extension npm run build:firefox
}

# Each check reports, whatever the ones before it gave. The command must be a
# single one: errexit does not apply inside it
check() {
  local title=$1
  shift
  echo "::group::$title"
  "$@" || failed+=("$title")
  echo '::endgroup::'
}

compare() {
  head/node_modules/.bin/tsx head/scripts/fullCheck/run.ts "$1" head base
}

in_dir() {
  (cd "$1" && shift && "$@")
}

main "$@"
