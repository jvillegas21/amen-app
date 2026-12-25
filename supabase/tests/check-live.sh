#!/usr/bin/env bash
# Read-only checks of the live Supabase project. Passes only when every file in supabase/migrations has been
# applied: the baseline, the lockdown and the hardening (three versions).
# The project ref is passed on every call, so the directory does not need to be linked.
set -euo pipefail
cd "$(dirname "$0")/../.."

ref=wcyyildftjwlnkgvzdee
# Prints one column of the one row the query returns. Non-zero if the CLI fails or the row has no such value.
# The file is passed with -f: SQL given as an argument is read as a flag when it starts with a comment.
column() { # column <sql file> <column name>
  supabase db query --remote="$ref" --read-only --output-format json -f "$1" | jq -er --arg c "$2" '.rows[0][$c]'
}

fail=0

if ! out=$(column supabase/tests/check-live.sql result); then
  echo "FAIL access: the query did not run: $out"
  fail=1
elif [ "$out" != ACCESS_OK ]; then
  echo "FAIL access: $out"
  fail=1
fi
column supabase/tests/check-live.sql note || true

# A migration's version is the digits before the first underscore of its file name.
names=$(ls supabase/migrations)
unversioned=$(grep -Ev '^[0-9]+_.*\.sql$' <<<"$names" || true)
if [ -n "$unversioned" ]; then
  echo "FAIL migration files without a version:" $unversioned
  fail=1
fi
versions=$(sed -En 's/^([0-9]+)_.*\.sql$/\1/p' <<<"$names" | sort | paste -sd, -)
if ! out=$(column supabase/tests/check-history.sql result); then
  echo "FAIL migration history: the query did not run: $out"
  fail=1
elif [ "$out" != "HISTORY[$versions]" ]; then
  echo "FAIL migration history: expected [$versions], got $out"
  fail=1
fi

[ "$fail" -eq 0 ] && echo "PASS live checks"
exit "$fail"
