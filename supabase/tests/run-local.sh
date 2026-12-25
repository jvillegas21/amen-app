#!/usr/bin/env bash
# Proves the lockdown migration and its rollback file on a throwaway local database. Never touches a remote host.
set -euo pipefail
cd "$(dirname "$0")"

image=public.ecr.aws/supabase/postgres:17.6.1.127
name="amen-lockdown-test-$$-$RANDOM"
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
echo "container $name on $(docker port "$name" 5432)"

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

db() { # db <database role> [psql args]
  local role=$1
  shift
  docker exec -i -e PGPASSWORD=postgres "$name" psql -h 127.0.0.1 -U "$role" -d postgres -X -q -v ON_ERROR_STOP=1 "$@"
}
value() { db supabase_admin -At -c "$1"; }
problem() {
  echo "FAIL: $1"
  fail=1
}

suites() { # suites <phase>
  { echo "set test.phase = '$1';"; cat access.sql app-queries.sql; } | db supabase_admin >/dev/null
  echo "$1:"
  value "select '  ' || suite || ': ' || count(*) filter (where ok) || ' pass, ' || count(*) filter (where not ok) || ' fail'
         from test.results where phase = '$1' group by suite order by suite"
}

db supabase_admin <replica.sql >/dev/null
db supabase_admin <harness.sql >/dev/null
db supabase_admin -At <snapshot.sql >"$tmp/original"

suites before
value "select '  access fails by actor: ' || string_agg(actor || '=' || n, ' ' order by actor)
       from (select actor, count(*) filter (where not ok) n from test.results where phase = 'before' and suite = 'access' group by actor) s"
for actor in anon O F W M B; do
  [ "$(value "select count(*) > 0 from test.results where phase = 'before' and suite = 'access' and actor = '$actor' and not ok")" = t ] ||
    problem "no access check fails before the lockdown for actor $actor"
done
[ "$(db postgres -At <check-live.sql | cut -d'|' -f1)" != ACCESS_OK ] || problem "check-live query passes before the lockdown"

db postgres <../migrations/20261225000002_access_lockdown.sql >/dev/null
echo "lockdown applied"

suites after
value "select '  ' || suite || ' [' || actor || '] ' || name || ': ' || detail from test.results where phase = 'after' and not ok order by seq"
[ "$(value "select count(*) from test.results where phase = 'after' and not ok")" = 0 ] || problem "checks fail after the lockdown"
open=$(db postgres -At <check-live.sql)
[ "${open%%|*}" = ACCESS_OK ] || problem "check-live query after the lockdown: $open"
echo "  check-live: $open"

# check-live must report every kind of public object that anon can reach, whoever owns it.
# supabase_admin's default privileges still open new objects to anon; postgres cannot change them.
for ddl in "table public.zz_open (id int)" "view public.zz_open as select 1 as x" "sequence public.zz_open" \
  "function public.zz_open() returns int language sql as 'select 1'"; do
  out=$({ echo "begin; create $ddl;"; cat check-live.sql; echo "; rollback;"; } | db supabase_admin -At)
  grep -q "zz_open" <<<"$out" || problem "check-live does not report an open ${ddl%% *} owned by supabase_admin: $out"
done

# The migration history query must answer with or without the history table (live has none yet).
hist() { db postgres -At <check-history.sql; }
[ "$(hist)" = "HISTORY[no table]" ] || problem "history query without the table: $(hist)"
db supabase_admin >/dev/null <<'SQL'
create schema supabase_migrations;
create table supabase_migrations.schema_migrations (version text primary key);
insert into supabase_migrations.schema_migrations values ('20261225000002'), ('20261225000001');
grant usage on schema supabase_migrations to postgres;
grant select on supabase_migrations.schema_migrations to postgres;
SQL
[ "$(hist)" = "HISTORY[20261225000001,20261225000002]" ] || problem "history query with the table: $(hist)"
db supabase_admin -c "drop schema supabase_migrations cascade" >/dev/null

# A token saved after the lockdown must survive the rollback.
db supabase_admin >/dev/null <<'SQL'
begin;
select test.become('O');
update public.profiles set push_token = 'tok-after-lockdown' where id = auth.uid();
commit;
SQL

db postgres <../rollback/access_lockdown.sql >/dev/null
echo "rollback applied"

db supabase_admin -At <snapshot.sql >"$tmp/rolled-back"
if diff "$tmp/original" "$tmp/rolled-back" >"$tmp/diff"; then
  echo "  access state identical to the original ($(wc -l <"$tmp/original" | tr -d ' ') lines compared)"
else
  head -40 "$tmp/diff"
  problem "access state differs after rollback"
fi
[ "$(value "select count(*) from public.profiles p join test.ids i on i.id = p.id and i.name = 'O'
            where p.push_token = 'tok-after-lockdown' and p.push_token_updated_at = '2026-01-01T00:00:00Z'
              and p.location_lat = 40.123456 and p.location_lon = -74.654321")" = 1 ] ||
  problem "moved profile data was not restored"

suites rolled_back
changed=$(value "select count(*) from
  (select suite, actor, name, ok, count(*) from test.results where phase = 'before' group by 1, 2, 3, 4) a
  full join (select suite, actor, name, ok, count(*) from test.results where phase = 'rolled_back' group by 1, 2, 3, 4) b
  using (suite, actor, name, ok) where a.count is distinct from b.count")
[ "$changed" = 0 ] || problem "$changed check results differ between before and rolled_back"

[ "$fail" -eq 0 ] && echo "PASS"
exit "$fail"
