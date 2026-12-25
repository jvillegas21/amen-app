#!/usr/bin/env bash
# Rehearses the live apply path on a throwaway local copy of the backup: mark the baseline applied, push the
# lockdown with the Supabase CLI (the state live is in now), push the hardening, then undo both.
# Only ever connects to its own container on 127.0.0.1.
# The backup holds account data: this script prints counts and checksums, never rows, and copies nothing out.
set -euo pipefail
cd "$(dirname "$0")/../.."

backup=${1:-$HOME/dev/amen-app-backups/2026-12-25-pre-lockdown}
baseline=supabase/migrations/20261225000001_baseline.sql
lockdown=supabase/migrations/20261225000002_access_lockdown.sql
hardening=supabase/migrations/20261225000003_access_hardening.sql
image=public.ecr.aws/supabase/postgres:17.6.1.127
name="amen-rehearse-push-$$-$RANDOM"
tmp=$(mktemp -d)
fail=0

cleanup() {
  if docker inspect "$name" >/dev/null 2>&1 && ! docker rm -f -v "$name" >/dev/null; then
    echo "WARNING: could not remove container $name" >&2
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

docker run -d --pull=never --name "$name" -p 127.0.0.1::5432 -e POSTGRES_PASSWORD=postgres "$image" >/dev/null
ready=0
for _ in $(seq 90); do
  if docker logs "$name" 2>&1 | grep -q "PostgreSQL init process complete" &&
    docker exec "$name" pg_isready -q -h 127.0.0.1; then
    ready=1
    break
  fi
  sleep 1
done
[ "$ready" -eq 1 ] || { echo "database did not start" >&2; exit 1; }
port=$(docker port "$name" 5432 | sed 's/.*://')
url="postgresql://postgres:postgres@127.0.0.1:$port/postgres"
echo "container $name on 127.0.0.1:$port"

db() { # db <database role> [psql args]
  local role=$1
  shift
  docker exec -i -e PGPASSWORD=postgres "$name" psql -h 127.0.0.1 -U "$role" -d postgres -X -q -v ON_ERROR_STOP=1 "$@"
}
problem() {
  echo "FAIL: $1"
  fail=1
}
# Runs the CLI against the container and nothing else. Output goes to a log that is shown only on failure.
cli() { # cli <workdir> <supabase args>
  local dir=$1
  shift
  supabase "$@" --remote="$url" --workdir "$dir" --yes >"$tmp/cli.out" 2>"$tmp/cli.err"
}
must() { "$@" || { cat "$tmp/cli.out" "$tmp/cli.err" >&2; echo "FAIL: $*" >&2; exit 1; }; }
# The same call and JSON path as check-live.sh, pointed at the container.
column() { # column <sql file> <column name>
  supabase db query --remote="$url" --read-only --output-format json -f "$1" 2>/dev/null | jq -er --arg c "$2" '.rows[0][$c]'
}
history() { column supabase/tests/check-history.sql result || echo "query failed"; }
access() { column supabase/tests/check-live.sql result || echo "query failed"; }
# True only when the access check ran and listed open access (a failed query is not proof of anything).
reports_open_access() {
  local a
  a=$(access)
  [ -n "$a" ] && [ "$a" != ACCESS_OK ] && [ "$a" != "query failed" ]
}
# One line per public table: name|row count|checksum of its rows.
# With "kept", the checksum leaves out the columns the hardening changes for good (see changed_beyond_allowed).
rows() { # rows [kept]
  local row="t::text"
  [ "${1:-}" != kept ] || row="case relname when 'groups' then (to_jsonb(t) - 'invite_code')::text
    when 'prayers' then (to_jsonb(t) - array['location_lat', 'location_lon', 'location_city'])::text else t::text end"
  db supabase_admin -At -c "select relname || '|' || (xpath('/row/c/text()', x))[1]::text || '|' || coalesce((xpath('/row/h/text()', x))[1]::text, '')
    from (select relname, query_to_xml(format('select count(*) c, md5(string_agg(r, chr(10) order by r)) h from (select %s r from public.%I t, (select %L::text relname) n) s',
            \$\$$row\$\$, relname, relname), false, true, '') x
          from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') s order by 1"
}
# Everything pg_dump sees in the app schemas, plus the access snapshot. The dump lines are sorted because
# revoking and re-granting changes the order in which pg_dump lists the same grants.
structure() {
  docker exec -e PGPASSWORD=postgres "$name" pg_dump -h 127.0.0.1 -U supabase_admin -d postgres --schema-only \
    -n public -n private -n storage | grep -Ev '^\\(un)?restrict ' | sort
  db supabase_admin -At <supabase/tests/snapshot.sql
}
workdir_with() { # workdir_with <dir> [migration file ...]: a copy of supabase/migrations (or only the named files)
  mkdir -p "$1/supabase/migrations"
  local dir=$1
  shift
  if [ $# -eq 0 ]; then cp supabase/migrations/* "$dir/supabase/migrations/"; else cp "$@" "$dir/supabase/migrations/"; fi
}
# Copies $1 to $2 with a failing statement planted just before its commit.
break_migration() {
  awk '$0 == "commit;" { print "select 1/0;" } { print }' "$1" >"$2"
  [ "$(tail -n 2 "$2" | paste -sd' ' -)" = "select 1/0; commit;" ] || { echo "FAIL: could not build the failing migration" >&2; exit 1; }
}
# The only data the hardening may change for good, checked row by row against the values kept in rehearse.*:
# coordinates rounded to one decimal for "city", coordinates and city removed for a hidden or unset granularity,
# nothing for "precise"; and a new 12 character invite code for every group, in the place named by $1
# (hardened: private.group_codes, with the groups column empty; undone: back in the groups column).
# Prints the number of rows that break this. Must be 0.
changed_beyond_allowed() { # changed_beyond_allowed hardened|undone
  local code="g.invite_code is null and exists (select 1 from private.group_codes c where c.group_id = g.id and c.invite_code ~ '^[A-HJKMNP-Z2-9]{12}\$' and c.invite_code is distinct from o.invite_code)"
  [ "$1" = hardened ] || code="g.invite_code ~ '^[A-HJKMNP-Z2-9]{12}\$' and g.invite_code is distinct from o.invite_code"
  db supabase_admin -At -c "select
    (select count(*) from public.prayers p full join rehearse.prayers o using (id) where p.id is null or o.id is null or not
       case coalesce(p.location_granularity::text, 'hidden')
         when 'precise' then p.location_lat is not distinct from o.location_lat and p.location_lon is not distinct from o.location_lon
           and p.location_city is not distinct from o.location_city
         when 'city' then p.location_lat is not distinct from round(o.location_lat::numeric, 1)
           and p.location_lon is not distinct from round(o.location_lon::numeric, 1) and p.location_city is not distinct from o.location_city
         else num_nonnulls(p.location_lat, p.location_lon, p.location_city) = 0 end)
    + (select count(*) from public.groups g full join rehearse.groups o using (id) where g.id is null or o.id is null or not ($code))"
}
changed_counts() {
  db supabase_admin -At -c "select
    (select count(*) from public.prayers p join rehearse.prayers o using (id) where (p.location_lat, p.location_lon) is distinct from (o.location_lat, o.location_lon))
    || ' prayers with coarser coordinates, ' ||
    (select count(*) from public.prayers p join rehearse.prayers o using (id) where p.location_city is distinct from o.location_city)
    || ' with the city removed, ' || (select count(*) from rehearse.groups) || ' invite codes reissued'"
}

# 1. Restore the backup. The baseline migration must be the structure that is restored here.
diff -q <(tail -n +4 "$baseline") "$backup/schema.sql" >/dev/null || { echo "FAIL: $baseline differs from $backup/schema.sql" >&2; exit 1; }
db postgres <"$backup/schema.sql" >/dev/null 2>"$tmp/restore.err" || { grep -v '^WARNING' "$tmp/restore.err" >&2; exit 1; }
# A bare database image has no storage tables. This is the same stand-in run-local.sh uses, with the live policies.
sed -n '/^create table storage\.buckets/,/^grant all on storage\.objects/p; /^create policy .* on storage\.objects for /p; /^insert into storage\.buckets/p' \
  supabase/tests/replica.sql | db supabase_admin
# Rows of the public tables only: the image has no storage tables and an older auth schema, so those rows cannot load.
# Piped straight into the container. VERBOSITY=sqlstate keeps row values out of any error message.
awk '/^SET / && !on { print } /^COPY "public"\./ { on = 1 } on { print } /^\\\.$/ { on = 0 }' "$backup/data.sql" |
  db postgres -v VERBOSITY=sqlstate >/dev/null
# The original values of the columns the hardening changes for good. They stay inside the container.
db supabase_admin >/dev/null <<'SQL'
create schema rehearse;
create table rehearse.prayers as select id, location_lat, location_lon, location_city from public.prayers;
create table rehearse.groups as select id, invite_code from public.groups;
SQL
rows >"$tmp/rows.0"
rows kept >"$tmp/kept.0"
structure >"$tmp/structure.0"
echo "restored: $(wc -l <"$tmp/rows.0" | tr -d ' ') public tables, $(awk -F'|' '{ n += $2 } END { print n }' "$tmp/rows.0") rows"
[ "$(awk -F'|' '{ n += $2 } END { print n }' "$tmp/rows.0")" -gt 0 ] || problem "no rows were restored"
reports_open_access || problem "access check does not list open access before the lockdown: $(access)"

# 2. The baseline is already there: record it as applied instead of running it.
must cli . migration repair --status applied 20261225000001
[ "$(history)" = "HISTORY[20261225000001]" ] || problem "history after repair: $(history)"

# 3. A lockdown that fails on its last statement must change nothing, in the database or the history.
# Steps 3 to 5 use only the first two migration files: that is how the lockdown was pushed to the live project.
workdir_with "$tmp/v2" "$baseline" "$lockdown"
workdir_with "$tmp/broken" "$baseline"
break_migration "$lockdown" "$tmp/broken/$lockdown"
if cli "$tmp/broken" db push; then
  problem "the failing migration was pushed without an error"
fi
grep -q 'division by zero' "$tmp/cli.out" "$tmp/cli.err" || problem "the failing push did not stop at the planted error: $(cat "$tmp/cli.out")"
structure >"$tmp/structure.broken"
rows >"$tmp/rows.broken"
cmp -s "$tmp/structure.0" "$tmp/structure.broken" || problem "structure or access changed after the failed push"
cmp -s "$tmp/rows.0" "$tmp/rows.broken" || problem "rows changed after the failed push"
[ "$(history)" = "HISTORY[20261225000001]" ] || problem "history after the failed push: $(history)"
[ "$fail" -ne 0 ] || echo "failed push: database and history unchanged"

# 4. The real push.
must cli "$tmp/v2" db push
[ "$(jq -r '.migrations | join(",")' "$tmp/cli.out")" = "$(basename "$lockdown")" ] || problem "push applied: $(cat "$tmp/cli.out")"
[ "$(access)" = ACCESS_OK ] || problem "access check after the push: $(access)"
rows >"$tmp/rows.1"
# The lockdown adds profile_private; every table that was there before must have the same number of rows.
[ -z "$(comm -23 <(cut -d'|' -f1,2 "$tmp/rows.0") <(cut -d'|' -f1,2 "$tmp/rows.1"))" ] || problem "row counts changed after the push"
[ "$(history)" = "HISTORY[20261225000001,20261225000002]" ] || problem "history after the push: $(history)"
must cli "$tmp/v2" migration list
[ "$(jq -c '[.migrations[] | select(.local == .remote) | .local]' "$tmp/cli.out")" = '["20261225000001","20261225000002"]' ] ||
  problem "migration list: $(cat "$tmp/cli.out")"
[ "$fail" -ne 0 ] || echo "push: access $(access), row counts unchanged, $(history)"

# 5. A second push has nothing to do.
structure >"$tmp/structure.1"
must cli "$tmp/v2" db push
[ "$(jq -c '[.upToDate, (.migrations | length)]' "$tmp/cli.out")" = '[true,0]' ] || problem "second push: $(cat "$tmp/cli.out")"
structure >"$tmp/structure.2"
rows >"$tmp/rows.2"
cmp -s "$tmp/structure.1" "$tmp/structure.2" || problem "structure or access changed after the second push"
cmp -s "$tmp/rows.1" "$tmp/rows.2" || problem "rows changed after the second push"
[ "$(history)" = "HISTORY[20261225000001,20261225000002]" ] || problem "history after the second push: $(history)"
[ "$fail" -ne 0 ] || echo "second push: no-op"
rows kept >"$tmp/kept.2"

# 6. The database is now as live is: two versions applied. A hardening that fails on its last statement must
# change nothing.
workdir_with "$tmp/broken3" "$baseline" "$lockdown"
break_migration "$hardening" "$tmp/broken3/$hardening"
if cli "$tmp/broken3" db push; then
  problem "the failing hardening was pushed without an error"
fi
grep -q 'division by zero' "$tmp/cli.out" "$tmp/cli.err" || problem "the failing hardening push did not stop at the planted error: $(cat "$tmp/cli.out")"
structure >"$tmp/structure.broken3"
rows >"$tmp/rows.broken3"
cmp -s "$tmp/structure.2" "$tmp/structure.broken3" || problem "structure or access changed after the failed hardening push"
cmp -s "$tmp/rows.2" "$tmp/rows.broken3" || problem "rows changed after the failed hardening push"
[ "$(history)" = "HISTORY[20261225000001,20261225000002]" ] || problem "history after the failed hardening push: $(history)"
[ "$fail" -ne 0 ] || echo "failed hardening push: database and history unchanged"

# 7. The real hardening push, from the repository as it is. Only the third version may be applied.
must cli . db push
[ "$(jq -r '.migrations | join(",")' "$tmp/cli.out")" = "$(basename "$hardening")" ] || problem "hardening push applied: $(cat "$tmp/cli.out")"
[ "$(access)" = ACCESS_OK ] || problem "access check after the hardening push: $(access)"
rows >"$tmp/rows.3"
rows kept >"$tmp/kept.3"
cmp -s <(cut -d'|' -f1,2 "$tmp/rows.2") <(cut -d'|' -f1,2 "$tmp/rows.3") || problem "row counts changed after the hardening push"
cmp -s "$tmp/kept.2" "$tmp/kept.3" || problem "the hardening push changed data outside invite codes and prayer locations"
[ "$(changed_beyond_allowed hardened)" = 0 ] || problem "$(changed_beyond_allowed hardened) rows changed in a way the hardening does not allow"
[ "$(history)" = "HISTORY[20261225000001,20261225000002,20261225000003]" ] || problem "history after the hardening push: $(history)"
must cli . migration list
[ "$(jq -c '[.migrations[] | select(.local == .remote) | .local]' "$tmp/cli.out")" = '["20261225000001","20261225000002","20261225000003"]' ] ||
  problem "migration list after the hardening push: $(cat "$tmp/cli.out")"
[ "$fail" -ne 0 ] || echo "hardening push: access $(access), other data unchanged, $(changed_counts), $(history)"

# 8. A second push has nothing to do.
structure >"$tmp/structure.3"
must cli . db push
[ "$(jq -c '[.upToDate, (.migrations | length)]' "$tmp/cli.out")" = '[true,0]' ] || problem "second hardening push: $(cat "$tmp/cli.out")"
structure >"$tmp/structure.4"
rows >"$tmp/rows.4"
cmp -s "$tmp/structure.3" "$tmp/structure.4" || problem "structure or access changed after the second hardening push"
cmp -s "$tmp/rows.3" "$tmp/rows.4" || problem "rows changed after the second hardening push"
[ "$fail" -ne 0 ] || echo "second hardening push: no-op"

# 9. Undo the hardening alone, as database/archive/README.md describes. Structure and access must be the
# lockdown's again. Data must be the same except for what the undo cannot restore.
workdir_with "$tmp/undo3"
cp supabase/rollback/access_hardening.sql "$tmp/undo3/supabase/migrations/20261225000004_undo_access_hardening.sql"
must cli "$tmp/undo3" db push
[ "$(jq -r '.migrations | join(",")' "$tmp/cli.out")" = 20261225000004_undo_access_hardening.sql ] || problem "hardening undo applied: $(cat "$tmp/cli.out")"
must cli "$tmp/undo3" migration repair --status reverted 20261225000003 20261225000004
structure >"$tmp/structure.5"
rows kept >"$tmp/kept.5"
if diff "$tmp/structure.2" "$tmp/structure.5" >"$tmp/diff"; then
  echo "hardening rollback: structure and access identical to the lockdown ($(wc -l <"$tmp/structure.2" | tr -d ' ') lines compared)"
else
  head -40 "$tmp/diff"
  problem "structure or access differs from the lockdown after the hardening rollback"
fi
cmp -s "$tmp/kept.2" "$tmp/kept.5" || problem "data outside invite codes and prayer locations differs after the hardening rollback"
[ "$(changed_beyond_allowed undone)" = 0 ] || problem "$(changed_beyond_allowed undone) rows differ in a way the hardening rollback does not allow"
[ "$(history)" = "HISTORY[20261225000001,20261225000002]" ] || problem "history after the hardening rollback: $(history)"
[ "$(access)" = ACCESS_OK ] || problem "access check after the hardening rollback: $(access)"

# 10. The hardening can be pushed again after its undo.
must cli . db push
[ "$(jq -r '.migrations | join(",")' "$tmp/cli.out")" = "$(basename "$hardening")" ] || problem "hardening pushed again: $(cat "$tmp/cli.out")"
[ "$(changed_beyond_allowed hardened)" = 0 ] || problem "$(changed_beyond_allowed hardened) rows changed in a way the second hardening push does not allow"
[ "$(history)" = "HISTORY[20261225000001,20261225000002,20261225000003]" ] || problem "history after pushing the hardening again: $(history)"
[ "$fail" -ne 0 ] || echo "hardening pushed again: $(history)"

# 11. Undo everything, as database/archive/README.md describes: push both rollback files as temporary
# migrations (hardening first), then take all four versions out of the history.
workdir_with "$tmp/undo"
cp supabase/rollback/access_hardening.sql "$tmp/undo/supabase/migrations/20261225000004_undo_access_hardening.sql"
cp supabase/rollback/access_lockdown.sql "$tmp/undo/supabase/migrations/20261225000005_undo_access_lockdown.sql"
must cli "$tmp/undo" db push
[ "$(jq -r '.migrations | join(",")' "$tmp/cli.out")" = 20261225000004_undo_access_hardening.sql,20261225000005_undo_access_lockdown.sql ] ||
  problem "full undo applied: $(cat "$tmp/cli.out")"
must cli "$tmp/undo" migration repair --status reverted 20261225000002 20261225000003 20261225000004 20261225000005
structure >"$tmp/structure.6"
rows kept >"$tmp/kept.6"
if diff "$tmp/structure.0" "$tmp/structure.6" >"$tmp/diff"; then
  echo "rollback: structure and access identical to the restored backup ($(wc -l <"$tmp/structure.0" | tr -d ' ') lines compared)"
else
  head -40 "$tmp/diff"
  problem "structure or access differs from the original after the rollback"
fi
# Every row equals the original except for the invite codes and prayer locations checked just below.
cmp -s "$tmp/kept.0" "$tmp/kept.6" || problem "rows differ from the original after the rollback"
[ "$(changed_beyond_allowed undone)" = 0 ] || problem "$(changed_beyond_allowed undone) rows differ from the original in a way the rollback does not allow"
[ "$(history)" = "HISTORY[20261225000001]" ] || problem "history after the rollback: $(history)"
reports_open_access || problem "access check does not list open access after the rollback: $(access)"
echo "rollback: $(history), access check reports $(access | tr ';' '\n' | wc -l | tr -d ' ') open items again"

[ "$fail" -eq 0 ] && echo "PASS"
exit "$fail"
