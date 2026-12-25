-- One read-only query: the applied migration versions, or "no table" when the project has no history yet.
-- query_to_xml keeps the table name out of the parsed statement, so a missing table is not an error.
select 'HISTORY[' || coalesce(case when to_regclass('supabase_migrations.schema_migrations') is null then 'no table'
  else (xpath('/row/v/text()', query_to_xml(
    'select string_agg(version, '','' order by version) as v from supabase_migrations.schema_migrations', false, true, '')))[1]::text
  end, '') || ']' as result
