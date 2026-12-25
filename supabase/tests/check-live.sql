-- One read-only query: ACCESS_OK, or the list of open access. Used by check-live.sh and run-local.sh.
-- Every public relation, sequence and function that anon can reach is listed, whoever owns it. The one
-- exception is functions that belong to an extension (cube, earthdistance and pg_trgm are installed in
-- public and owned by supabase_admin, so postgres cannot close them); those are counted in the note column.
with rel as (
  select oid, relname, relkind, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace
), fn as (
  select p.oid, p.proname, exists (select 1 from pg_depend d
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e') as from_extension
  from pg_proc p where p.pronamespace = 'public'::regnamespace
), bad as (
  select 'rls off: ' || relname as v from rel where relkind in ('r', 'p') and not relrowsecurity
  union all
  select 'anon privilege: ' || relname from rel
  where case when relkind in ('r', 'p', 'v', 'm', 'f') then
      has_table_privilege('anon', oid, 'select, insert, update, delete, truncate, references, trigger')
      or has_any_column_privilege('anon', oid, 'select, insert, update, references') end
  union all
  -- case, not and: the planner may test the privilege first, and that fails on anything but a sequence.
  select 'anon sequence privilege: ' || relname from rel
  where case when relkind = 'S' then has_sequence_privilege('anon', oid, 'usage, select, update') end
  union all
  select 'anon can execute: ' || oid::regprocedure from fn
  where not from_extension and has_function_privilege('anon', oid, 'execute')
  union all
  select 'authenticated can execute: update_user_profile' from fn
  where proname = 'update_user_profile' and has_function_privilege('authenticated', oid, 'execute')
)
select coalesce((select string_agg(v, '; ' order by v) from bad), 'ACCESS_OK') as result,
  'NOTE anon can execute ' || (select count(*) from fn where from_extension and has_function_privilege('anon', oid, 'execute'))
    || ' extension functions in public' as note
