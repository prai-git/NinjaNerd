#!/usr/bin/env bash
# Steps 2 and 5 — the regression evidence that no test was removed, renamed away, or skipped.
#
#   capture <file>              write the sorted list of test names
#   compare <baseline> <post>   exit non-zero if any baseline test has disappeared
#
# Uses --test-reporter=tap deliberately: the default reporter prints "ℹ pass N", not "# pass N",
# and emits no per-test "ok" lines to harvest names from.
set -uo pipefail
cd "${NN_ROOT:-$(git rev-parse --show-toplevel)}" || exit 1

case "${1:-}" in
  capture)
    out="${2:?usage: test-names.sh capture <file>}"
    node --test --test-reporter=tap 2>/dev/null \
      | grep -E "^ok |^not ok " | sed -E 's/^(not )?ok [0-9]+ - //' | sort > "$out"
    echo "captured $(wc -l < "$out" | tr -d ' ') test names -> $out"
    ;;
  compare)
    a="${2:?usage: test-names.sh compare <baseline> <post>}"
    b="${3:?usage: test-names.sh compare <baseline> <post>}"
    echo "--- MISSING since baseline (MUST be empty) ---"; comm -23 "$a" "$b"
    echo "--- ADDED ---";                                   comm -13 "$a" "$b"
    echo "--- counts: baseline $(wc -l < "$a" | tr -d ' ')  post $(wc -l < "$b" | tr -d ' ') ---"
    missing=$(comm -23 "$a" "$b" | wc -l | tr -d ' ')
    if [ "$missing" -ne 0 ]; then
      echo "RED: $missing baseline test(s) disappeared. Never narrow, skip or delete a test to reach green." >&2
      exit 1
    fi
    ;;
  *) echo "usage: test-names.sh capture <file> | compare <baseline> <post>" >&2; exit 2 ;;
esac
