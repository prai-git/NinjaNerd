#!/usr/bin/env bash
# Step 1 — confirm the branch.
#
# Prints the branch and the working-tree state, then exits non-zero when HEAD is not
# ninjanerd-static. Being on the wrong branch is a fact to REPORT, never one to tidy away:
# the script refuses rather than switching.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 1

BRANCH=$(git rev-parse --abbrev-ref HEAD)
echo "branch: $BRANCH"
echo "--- working tree (dirty files must be shown to the owner before proceeding) ---"
git status --porcelain
echo "--- end ---"

if [ "$BRANCH" != "ninjanerd-static" ]; then
  echo "RED: HEAD is '$BRANCH', not 'ninjanerd-static'. Stop and report; do not switch." >&2
  exit 1
fi
