-- Test helpers and seed data. Load as supabase_admin after replica.sql and before the lockdown.
\set ON_ERROR_STOP on

create schema test;

create table test.ids (name text primary key, id uuid not null default gen_random_uuid());
-- O owner, F friend (follows both ways), W one-way follower, M group member, A group admin who is not the
-- creator, N stranger, B blocked by O, S signed up but without a profile yet.
insert into test.ids (name) values ('O'), ('F'), ('W'), ('M'), ('A'), ('N'), ('B'), ('S'), ('NEW'),
  ('G'), ('P'), ('Q'), ('p_pub'), ('p_fri'), ('p_grp'), ('p_pri'), ('p_anon'), ('p_pubg'),
  ('p_mg'), ('p_mp'), ('p_b'), ('p_new'), ('p_afri'), ('p_agrp'), ('p_hid'), ('p_prec'), ('t1'), ('dm_f'), ('n1'), ('st_priv'), ('st_pub'), ('cat'), ('faq'), ('art');

create table test.results (seq serial, phase text, suite text, actor text, name text, ok boolean, detail text);

-- The invite code of a group wherever the schema keeps it.
create function test.code(g uuid) returns text language plpgsql as $$
declare c text;
begin
  if to_regclass('private.group_codes') is not null then
    execute 'select invite_code from private.group_codes where group_id = $1' into c using g;
    return c;
  end if;
  return (select invite_code from public.groups where id = g);
end $$;

-- Replaces {name} with that id as a quoted literal, and {code:G} with the current invite code of group G.
create function test.sub(s text) returns text language plpgsql as $$
declare r record;
begin
  for r in select name, id from test.ids loop
    s := replace(s, '{' || r.name || '}', quote_literal(r.id));
    if r.name in ('G', 'P', 'Q') then
      s := replace(s, '{code:' || r.name || '}', quote_nullable(test.code(r.id)));
    end if;
  end loop;
  return s;
end $$;

create function test.become(actor text) returns void language plpgsql as $$
declare claims jsonb; db_role text;
begin
  if actor = 'anon' then
    claims := '{"role":"anon"}'; db_role := 'anon';
  elsif actor = 'auth_admin' then
    claims := '{}'; db_role := 'supabase_auth_admin';
  elsif actor = 'postgres' then
    claims := '{}'; db_role := 'postgres';
  elsif actor = 'service' then
    claims := '{"role":"service_role"}'; db_role := 'service_role';
  else
    claims := jsonb_build_object('role', 'authenticated', 'sub', (select id from test.ids where name = actor));
    db_role := 'authenticated';
  end if;
  perform set_config('request.jwt.claims', claims::text, true);
  execute format('set local role %I', db_role);
end $$;

-- Runs one statement as the actor and rolls it back. With verify, the effect is judged by the rows that
-- verify returns to the superuser; only a permission error from the statement itself is then tolerated.
-- want: some | none | rows:N | denied | err:SQLSTATE | broken
create function test.run(suite text, actor text, name text, want text, stmt text, verify text default null)
returns void language plpgsql as $$
declare n bigint; state text; msg text; ok boolean;
begin
  stmt := test.sub(stmt);
  verify := test.sub(verify);
  begin
    perform test.become(actor);
    begin
      execute stmt;
      get diagnostics n = row_count;
    exception when insufficient_privilege then
      if verify is null then raise; end if;
    end;
    if verify is not null then
      reset role;
      execute verify;
      get diagnostics n = row_count;
    end if;
    raise exception using errcode = 'ZZ001', message = n::text;
  exception when others then
    get stacked diagnostics state = returned_sqlstate, msg = message_text;
    if state = 'ZZ001' then n := msg::bigint; state := null; msg := null; end if;
  end;
  ok := case
    when want = 'denied' then state = '42501'
    when want = 'none' then state = '42501' or (state is null and n = 0)
    when want = 'some' then state is null and n > 0
    when want = 'broken' then state in ('42703', '42P01', '42883')
    when want like 'err:%' then state = substr(want, 5)
    else state is null and n = substr(want, 6)::bigint
  end;
  insert into test.results (phase, suite, actor, name, ok, detail)
  values (current_setting('test.phase'), suite, actor, name, coalesce(ok, false),
    'want ' || want || ', got ' || coalesce(state || ' ' || msg, n || ' rows'));
end $$;

-- True when the actor can read the prayer, either directly or through their feed.
create function test.sees(actor text, prayer uuid) returns boolean language plpgsql as $$
declare uid uuid := (select id from test.ids where name = actor); seen boolean; prior text := current_user;
begin
  perform test.become(actor);
  select exists (select 1 from public.prayers p where p.id = prayer)
      or exists (select 1 from public.get_user_feed_prayers(uid, 100, 0) f where f.id = prayer) into seen;
  execute format('set local role %I', prior);
  return seen;
end $$;

-- True when the actor can read the prayer after trying to join the group directly.
create function test.sees_after_joining(actor text, grp uuid, prayer uuid) returns boolean language plpgsql as $$
declare uid uuid := (select id from test.ids where name = actor); prior text := current_user;
begin
  perform test.become(actor);
  begin
    insert into public.group_members (group_id, user_id, role) values (grp, uid, 'member');
  exception when insufficient_privilege or unique_violation then null;
  end;
  execute format('set local role %I', prior);
  return test.sees(actor, prayer);
end $$;

-- True when no row of the hardening's private tables points at an account or a group that is gone.
create function test.no_orphans() returns boolean language plpgsql as $$
begin
  return not exists (select 1 from private.removed_members r
      where r.user_id not in (select id from public.profiles) or r.group_id not in (select id from public.groups))
    and not exists (select 1 from private.group_codes c where c.group_id not in (select id from public.groups))
    and not exists (select 1 from private.invite_attempts a where a.user_id not in (select id from auth.users));
end $$;

-- The push token wherever the schema keeps it.
create function test.stored_token(uid uuid) returns text language plpgsql as $$
declare t text;
begin
  if to_regclass('public.profile_private') is not null then
    execute 'select push_token from public.profile_private where id = $1' into t using uid;
  end if;
  return coalesce(t, (select push_token from public.profiles where id = uid));
end $$;

-- Seed. ---------------------------------------------------------------------------------------------------
do $$
begin
  execute test.sub($seed$
    insert into auth.users (id, email)
      select id, lower(name) || '@example.test' from test.ids where name in ('O', 'F', 'W', 'M', 'A', 'N', 'B', 'S');
    insert into public.profiles (id, display_name)
      select id, 'User ' || name from test.ids where name in ('O', 'F', 'W', 'M', 'A', 'N', 'B');
    update public.profiles set push_token = 'tok-O', push_token_updated_at = '2026-01-01T00:00:00Z',
      location_city = 'Newark', location_lat = 40.123456, location_lon = -74.654321 where id = {O};
    update public.profiles set push_token = 'tok-F' where id = {F};
    update public.profiles set last_active = '2026-01-01T00:00:00Z';

    insert into public.groups (id, name, privacy, creator_id, invite_code, max_members) values
      ({G}, 'Closed circle', 'private', {O}, 'CLOSED01', 100),
      ({P}, 'Open circle', 'public', {O}, 'OPEN0001', 100),
      ({Q}, 'Full circle', 'private', {O}, 'FULL0001', 1);
    insert into public.group_members (group_id, user_id, role) values
      ({G}, {O}, 'admin'), ({G}, {A}, 'admin'), ({G}, {M}, 'member'), ({G}, {B}, 'member'),
      ({P}, {O}, 'admin'), ({P}, {M}, 'member'), ({Q}, {O}, 'admin');

    insert into public.follows (follower_id, following_id) values
      ({F}, {O}), ({O}, {F}), ({W}, {O}), ({B}, {O}), ({O}, {B});
    insert into public.blocked_users (blocker_id, blocked_id) values ({O}, {B});

    insert into public.prayers (id, user_id, text, privacy_level, group_id, is_anonymous, images, location_lat, location_lon) values
      ({p_pub}, {O}, 'Owner public prayer', 'public', null, false, '{}', 40.123456, -74.654321),
      ({p_fri}, {O}, 'Owner friends prayer', 'friends', null, false, '{}', null, null),
      ({p_grp}, {O}, 'Owner group prayer', 'groups', {G}, false, '{}', null, null),
      ({p_pri}, {O}, 'Owner private prayer', 'private', null, false, '{}', null, null),
      ({p_anon}, {O}, 'Owner anonymous prayer', 'public', null, true, '{owner-folder/a.jpg}', 40.1, -74.6),
      ({p_pubg}, {O}, 'Owner public in closed group', 'public', {G}, false, '{}', null, null),
      ({p_mg}, {M}, 'Member public in closed group', 'public', {G}, false, '{}', null, null),
      ({p_mp}, {M}, 'Member public in open group', 'public', {P}, false, '{}', null, null),
      ({p_b}, {B}, 'Blocked user public prayer', 'public', null, false, '{}', null, null),
      ({p_afri}, {O}, 'Owner anonymous friends prayer', 'friends', null, true, '{}', null, null),
      ({p_agrp}, {M}, 'Member anonymous group prayer', 'groups', {G}, true, '{}', null, null);
    -- Written before the lockdown, so nothing has rounded or cleared these locations yet.
    update public.prayers set location_city = 'Newark' where id = {p_anon};
    insert into public.prayers (id, user_id, text, privacy_level, location_city, location_lat, location_lon, location_granularity) values
      ({p_hid}, {W}, 'Follower prayer with a hidden location', 'private', 'Trenton', 40.123456, -74.654321, 'hidden'),
      ({p_prec}, {W}, 'Follower prayer with a precise location', 'private', 'Trenton', 40.123456, -74.654321, 'precise');
    insert into public.comments (prayer_id, user_id, text)
      select id, {O}, 'owner comment' from test.ids where name in ('p_pub', 'p_fri', 'p_grp', 'p_pri', 'p_anon', 'p_pubg');
    insert into public.comments (prayer_id, user_id, text) values ({p_pub}, {B}, 'blocked comment'), ({p_pub}, {F}, 'friend comment'),
      ({p_anon}, {W}, 'follower comment');
    insert into public.interactions (prayer_id, user_id, type)
      select id, {O}, 'PRAY' from test.ids where name in ('p_pub', 'p_fri', 'p_grp', 'p_pri', 'p_anon', 'p_pubg');

    insert into public.direct_messages (id, sender_id, recipient_id, content) values ({dm_f}, {O}, {F}, 'hello friend');
    insert into public.notifications (id, user_id, type, title, body) values ({n1}, {O}, 'system_announcement', 't', 'b');
    insert into public.notification_settings (user_id) values ({O});
    insert into public.studies (id, user_id, title, content_md, is_featured) values
      ({st_priv}, {O}, 'private study', 'x', false), ({st_pub}, {O}, 'featured study', 'x', true);
    insert into public.saved_studies (user_id, study_id) values ({O}, {st_pub});
    insert into public.prayer_reminders (user_id, prayer_id) values ({O}, {p_pub});
    insert into public.support_tickets (id, user_id, category, subject, description) values ({t1}, {O}, 'bug', 's', 'd');
    insert into public.support_messages (ticket_id, user_id, message) values ({t1}, {O}, 'm');
    insert into public.help_categories (id, name) values ({cat}, 'c');
    insert into public.faq_items (id, category_id, question, answer) values ({faq}, {cat}, 'q', 'a');
    insert into public.help_articles (id, category_id, title, content_md) values ({art}, {cat}, 't', 'c');
    insert into public.content_reports (reporter_id, content_type, content_id, reason) values ({O}, 'prayer', {p_b}, 'spam');
    insert into public.user_analytics (user_id) values ({O});
    insert into public.prayer_analytics (prayer_id) values ({p_pub});
    insert into public.app_analytics (date) values (current_date);
    insert into public.locations (city, state, country, latitude, longitude) values ('Newark', 'NJ', 'US', 40.7, -74.2);
    insert into storage.objects (bucket_id, name) values
      ('prayer-images', {O} || '/a.jpg'), ('avatars', {O} || '/b.jpg');
  $seed$);
end $$;
