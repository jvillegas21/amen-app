#!/usr/bin/env bash
# Proves the lockdown and hardening migrations and their rollback files on a throwaway local database. Never touches a remote host.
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
  { echo "set test.phase = '$1';"; cat access.sql app-queries.sql hardening.sql; } | db supabase_admin >/dev/null
  echo "$1:"
  value "select '  ' || suite || ': ' || count(*) filter (where ok) || ' pass, ' || count(*) filter (where not ok) || ' fail'
         from test.results where phase = '$1' group by suite order by suite"
}
failures() { # failures <phase> [suite filter]: prints the failing checks, returns their number
  value "select '  ' || suite || ' [' || actor || '] ' || name || ': ' || detail from test.results where phase = '$1' and not ok ${2:-} order by seq" >&2
  value "select count(*) from test.results where phase = '$1' and not ok ${2:-}"
}
earlier="and suite in ('access', 'app')"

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

# The earlier suites must pass here. The hardening suite must not: every change needs a check that fails first.
suites after
[ "$(failures after "$earlier")" = 0 ] || problem "checks fail after the lockdown"
value "select '  hardening fails by change: ' || string_agg(c || '=' || n, ' ' order by c)
       from (select split_part(name, ':', 1) c, count(*) filter (where not ok) n from test.results where phase = 'after' and suite = 'hardening' group by 1) s"
for change in c1 c2 c3 c4 c5 c6 c7 c8 c9; do
  [ "$(value "select count(*) > 0 from test.results where phase = 'after' and suite = 'hardening' and name like '$change: %' and not ok")" = t ] ||
    problem "no hardening check fails before the hardening for change $change"
done
open=$(db postgres -At <check-live.sql)
[ "${open%%|*}" = ACCESS_OK ] || problem "check-live query after the lockdown: $open"
db supabase_admin -At <snapshot.sql >"$tmp/lockdown"

db postgres <../migrations/20261225000003_access_hardening.sql >/dev/null
echo "hardening applied"

suites hardened
[ "$(failures hardened)" = 0 ] || problem "checks fail after the hardening"
open=$(db postgres -At <check-live.sql)
[ "${open%%|*}" = ACCESS_OK ] || problem "check-live query after the hardening: $open"
echo "  check-live: $open"
# The seeded codes (CLOSED01, OPEN0001, FULL0001) must be gone from every place a code is kept.
[ "$(value "select count(*) from public.groups g where g.invite_code is not null or test.code(g.id) in ('CLOSED01', 'OPEN0001', 'FULL0001')
              or test.code(g.id) is null")" = 0 ] || problem "a seeded invite code survived the hardening"

# A prayer written into an empty closed group while its creator opens it, in two sessions that both commit.
# The first statement stays uncommitted for three seconds; the second starts one second in and so runs while
# the first is still open. Whichever comes first, a prayer written for a closed group must not end up in a
# public one. The prayer is anonymous so that it does not stamp last_active, which later checks read.
owner=$(value "select id from test.ids where name = 'O'")
race() { # race <group id> <first statement> <second statement>: prints the group's privacy and prayer count
  local g=$1 first
  db supabase_admin >/dev/null -c "insert into public.groups (id, name, creator_id, privacy) values ('$g', 'Race', '$owner', 'private');
    insert into public.group_members (group_id, user_id, role) values ('$g', '$owner', 'admin') on conflict do nothing"
  db supabase_admin >/dev/null -c "begin; select test.become('O'); $2; select pg_sleep(3); commit" &
  first=$!
  sleep 1
  db supabase_admin >/dev/null 2>&1 -c "begin; select test.become('O'); $3; commit" || true
  wait "$first" || echo "the first statement failed;"
  value "select privacy || ' with ' || (select count(*) from public.prayers where group_id = '$g') || ' prayers' from public.groups where id = '$g'"
  db supabase_admin >/dev/null -c "delete from public.prayers where group_id = '$g'; delete from public.groups where id = '$g'"
}
r1=5a3f1c2e-0000-4000-8000-000000000001
r2=5a3f1c2e-0000-4000-8000-000000000002
write="insert into public.prayers (user_id, text, privacy_level, group_id, is_anonymous) values ('$owner', 'a prayer for the closed group', 'groups', '%s', true)"
open="update public.groups set privacy = 'public' where id = '%s'"
# shellcheck disable=SC2059
got=$(race "$r1" "$(printf "$write" "$r1")" "$(printf "$open" "$r1")")
[ "$got" = "private with 1 prayers" ] || problem "prayer written first, group opened meanwhile: the group is $got"
# shellcheck disable=SC2059
got=$(race "$r2" "$(printf "$open" "$r2")" "$(printf "$write" "$r2")")
[ "$got" = "public with 0 prayers" ] || problem "group opened first, prayer written meanwhile: the group is $got"
echo "  race (prayer into an empty closed group while it is opened): checked both orders"

# check-live must report every kind of public object that anon can reach, whoever owns it.
# supabase_admin's default privileges still open new objects to anon; postgres cannot change them.
for ddl in "table public.zz_open (id int)" "view public.zz_open as select 1 as x" "sequence public.zz_open" \
  "function public.zz_open() returns int language sql as 'select 1'"; do
  out=$({ echo "begin; create $ddl;"; cat check-live.sql; echo "; rollback;"; } | db supabase_admin -At)
  grep -q "zz_open" <<<"$out" || problem "check-live does not report an open ${ddl%% *} owned by supabase_admin: $out"
done

# The migration history query must answer with or without the history table.
hist() { db postgres -At <check-history.sql; }
[ "$(hist)" = "HISTORY[no table]" ] || problem "history query without the table: $(hist)"
db supabase_admin >/dev/null <<'SQL'
create schema supabase_migrations;
create table supabase_migrations.schema_migrations (version text primary key);
insert into supabase_migrations.schema_migrations values ('20261225000003'), ('20261225000002'), ('20261225000001');
grant usage on schema supabase_migrations to postgres;
grant select on supabase_migrations.schema_migrations to postgres;
SQL
[ "$(hist)" = "HISTORY[20261225000001,20261225000002,20261225000003]" ] || problem "history query with the table: $(hist)"
db supabase_admin -c "drop schema supabase_migrations cascade" >/dev/null

# A token saved after the lockdown must survive the rollback.
db supabase_admin >/dev/null <<'SQL'
begin;
select test.become('O');
update public.profiles set push_token = 'tok-after-lockdown' where id = auth.uid();
commit;
SQL

# Undo the hardening: the access state must be the lockdown's again, and the earlier suites must still pass.
db postgres <../rollback/access_hardening.sql >/dev/null
echo "hardening rollback applied"
db supabase_admin -At <snapshot.sql >"$tmp/unhardened"
if diff "$tmp/lockdown" "$tmp/unhardened" >"$tmp/diff"; then
  echo "  access state identical to the lockdown ($(wc -l <"$tmp/lockdown" | tr -d ' ') lines compared)"
else
  head -40 "$tmp/diff"
  problem "access state differs from the lockdown after the hardening rollback"
fi
suites unhardened
[ "$(failures unhardened "$earlier")" = 0 ] || problem "checks fail after the hardening rollback"
# What the undo cannot restore: the groups keep a code (a new one), and rounded coordinates stay rounded.
[ "$(value "select count(*) from public.groups where invite_code !~ '^[A-HJKMNP-Z2-9]{12}\$' or invite_code is null")" = 0 ] ||
  problem "a group has no usable invite code after the hardening rollback"

db postgres <../rollback/access_lockdown.sql >/dev/null
echo "lockdown rollback applied"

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

# The hardening suite is left out of this comparison: some of its checks read data the undo cannot restore.
suites rolled_back
changed=$(value "select count(*) from
  (select suite, actor, name, ok, count(*) from test.results where phase = 'before' $earlier group by 1, 2, 3, 4) a
  full join (select suite, actor, name, ok, count(*) from test.results where phase = 'rolled_back' $earlier group by 1, 2, 3, 4) b
  using (suite, actor, name, ok) where a.count is distinct from b.count")
[ "$changed" = 0 ] || problem "$changed check results differ between before and rolled_back"

[ "$fail" -eq 0 ] && echo "PASS"
exit "$fail"
