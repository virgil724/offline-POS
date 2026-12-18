#!/usr/bin/env bash
# Repo-specific part of the Stitch PR pipeline (offline-POS).
#   ci.sh setup  install dependencies so Claude can build and test
#   ci.sh check  the merge gate; exit 0 = pass. Writes $RUNNER_TEMP/stitch-ci.md
# Gate: `npm run build` (tsc -b + vite build) passes, and ESLint reports no more
# errors than on main (main itself is not lint-clean yet), and `npm test` (Vitest) passes
# if package.json has a test script.
set -uo pipefail
out="${RUNNER_TEMP:-/tmp}/stitch-ci.md"

case "${1:-}" in
setup)
  npm ci --no-audit --no-fund
  ;;
check)
  log="${RUNNER_TEMP:-/tmp}/stitch-build.log"
  npm run build >"$log" 2>&1
  build_rc=$?
  tlog="${RUNNER_TEMP:-/tmp}/stitch-test.log"
  has_test=$(node -p "Boolean(require('./package.json').scripts?.test)")
  test_rc=0
  [ "$has_test" = true ] && { CI=true npm test >"$tlog" 2>&1; test_rc=$?; }

  lint_count() { # dir -> number of ESLint errors
    (cd "$1" && npx eslint . -f json -o "$2" >/dev/null 2>&1) || true
    jq '[.[].errorCount] | add // 0' "$2" 2>/dev/null || echo 999999
  }
  head_err=$(lint_count . "${RUNNER_TEMP:-/tmp}/lint-head.json")
  base="${RUNNER_TEMP:-/tmp}/stitch-base"
  rm -rf "$base"
  git worktree add -f -q "$base" origin/main
  ln -s "$PWD/node_modules" "$base/node_modules"
  base_err=$(lint_count "$base" "${RUNNER_TEMP:-/tmp}/lint-base.json")
  git worktree remove --force "$base"

  rc=0
  {
    echo "### Gate: offline-POS"
    if [ "$build_rc" = 0 ]; then echo "- build: pass"; else echo "- build: **FAIL**"; rc=1; fi
    if [ "$has_test" != true ]; then
      echo "- tests: none (no test script)"
    elif [ "$test_rc" = 0 ]; then
      echo "- tests (vitest): pass ($(sed 's/\x1b\[[0-9;]*m//g' "$tlog" | grep -Eo 'Tests +[0-9]+ passed' | tail -1))"
    else
      echo "- tests (vitest): **FAIL**"; echo; echo '```'; tail -60 "$tlog"; echo '```'; rc=1
    fi
    if [ "$head_err" -le "$base_err" ]; then
      echo "- eslint errors: $head_err (main: $base_err): pass"
    else
      echo "- eslint errors: **$head_err** (main: $base_err): **FAIL**, new lint errors"; rc=1
      echo; echo '```'
      # Errors whose file/rule/message is not on main (line numbers ignored).
      jq -r --arg h "$PWD/" --arg b "$base/" --slurpfile base "${RUNNER_TEMP:-/tmp}/lint-base.json" '
        def rows($root): [.[] | (.filePath | ltrimstr($root)) as $f | .messages[] | select(.severity == 2)
                          | {f: $f, line, rule: .ruleId, msg: (.message | split("\n")[0])}];
        ($base[0] | rows($b) | map("\(.f)|\(.rule)|\(.msg)")) as $known
        | rows($h)[] | select(("\(.f)|\(.rule)|\(.msg)") as $k | $known | index($k) | not)
        | "\(.f):\(.line) \(.rule) \(.msg)"' "${RUNNER_TEMP:-/tmp}/lint-head.json" | head -40
      echo '```'
    fi
    if [ "$build_rc" != 0 ]; then echo; echo '```'; tail -40 "$log"; echo '```'; fi
  } >"$out"
  cat "$out"
  exit $rc
  ;;
*)
  echo "usage: $0 setup|check" >&2; exit 2
  ;;
esac
