-- Everything that decides who can access what, one sorted line per fact. Run with psql -At.
set search_path = public;
with ns as (select oid, nspname from pg_namespace where nspname in ('public', 'private', 'storage', 'auth')),
acl(kind, obj, item) as (
  select 'schema', nspname, a::text from pg_namespace n, aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
    where n.oid in (select oid from ns) or nspname in ('private')
  union all
  select 'relation', c.oid::regclass::text, a::text from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
    where c.relnamespace in (select oid from ns) and c.relkind in ('r', 'v')
  union all
  select 'column', c.oid::regclass::text || '.' || t.attname, a::text
    from pg_attribute t join pg_class c on c.oid = t.attrelid, aclexplode(t.attacl) a
    where c.relnamespace in (select oid from ns)
  union all
  select 'function', p.oid::regprocedure::text, a::text from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.pronamespace in (select oid from ns)
  union all
  select 'default', d.defaclrole::regrole::text || ' ' || coalesce(n.nspname, '*') || ' ' || d.defaclobjtype::text, a::text
    from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace, aclexplode(d.defaclacl) a
)
select kind || ' ' || obj || ' ' || item from acl
union all
select 'relation ' || c.oid::regclass::text || ' kind=' || c.relkind::text || ' rls=' || c.relrowsecurity || ' force=' || c.relforcerowsecurity
  || ' owner=' || c.relowner::regrole || ' options=' || coalesce(c.reloptions::text, '') from pg_class c
  where c.relnamespace in (select oid from ns) and c.relkind in ('r', 'v')
union all
select 'function ' || pg_get_functiondef(p.oid) || ' owner=' || p.proowner::regrole from pg_proc p
  where p.pronamespace in (select oid from ns) and p.prokind = 'f'
union all
select 'policy ' || p::text from pg_policies p
union all
select 'trigger ' || pg_get_triggerdef(oid) || ' enabled=' || tgenabled::text from pg_trigger
  where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace in (select oid from ns))
order by 1;
