-- Access checks with real database roles and JWT claims. They describe the wanted state, so many fail
-- before the lockdown. Every statement is rolled back.
\set ON_ERROR_STOP on

create or replace function pg_temp.t(actor text, name text, want text, stmt text, verify text default null)
returns void language sql as $$ select test.run('access', actor, name, want, stmt, verify) $$;

-- Visibility matrix. Columns: p_pub, p_fri, p_grp, p_pri, p_anon, p_pubg.
do $$
declare
  prayers text[] := array['p_pub', 'p_fri', 'p_grp', 'p_pri', 'p_anon', 'p_pubg'];
  a record; p text; i int; direct text; shown text;
begin
  -- direct = reading the prayers table; shown = feed, comments and interactions (differs for anonymous).
  for a in select * from (values
      ('O', '111111', '111111'), ('F', '110000', '110010'), ('W', '100000', '100010'),
      ('M', '101001', '101011'), ('A', '101001', '101011'), ('N', '100000', '100010'), ('B', '000000', '000000')
    ) v(actor, direct, shown)
  loop
    for i in 1..6 loop
      p := prayers[i];
      direct := case when substr(a.direct, i, 1) = '1' then 'rows:1' else 'none' end;
      shown := case when substr(a.shown, i, 1) = '1' then 'rows:1' else 'none' end;
      perform pg_temp.t(a.actor, 'read prayer ' || p, direct, format('select 1 from public.prayers where id = {%s}', p));
      perform pg_temp.t(a.actor, 'feed shows ' || p, shown,
        format('select 1 from public.get_user_feed_prayers({%s}, 100, 0) where id = {%s}', a.actor, p));
      perform pg_temp.t(a.actor, 'read owner comment on ' || p, shown,
        format('select 1 from public.comments where prayer_id = {%s} and user_id = {O}', p));
      perform pg_temp.t(a.actor, 'read owner interaction on ' || p, shown,
        format('select 1 from public.interactions where prayer_id = {%s} and user_id = {O}', p));
      perform pg_temp.t(a.actor, 'comment on ' || p, shown,
        format('insert into public.comments (prayer_id, user_id, text) values ({%s}, {%s}, ''hi'') returning id', p, a.actor));
      perform pg_temp.t(a.actor, 'interact with ' || p, shown,
        format('insert into public.interactions (prayer_id, user_id, type) values ({%s}, {%s}, ''LIKE'') returning id', p, a.actor));
    end loop;
  end loop;
end $$;

-- anon: every public table and view, and every function the project owns.
do $$
declare r record;
begin
  for r in select oid, relname, relkind from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v') order by 2 loop
    perform pg_temp.t('anon', 'no privilege on ' || r.relname, 'none', format(
      'select 1 where has_table_privilege(''anon'', %s, ''select, insert, update, delete, truncate, references, trigger'')', r.oid));
    perform pg_temp.t('anon', 'select ' || r.relname, 'denied', format('select * from public.%I limit 1', r.relname));
    if r.relkind = 'r' then
      perform pg_temp.t('anon', 'insert ' || r.relname, 'denied', format('insert into public.%I default values', r.relname));
      perform pg_temp.t('anon', 'delete ' || r.relname, 'denied', format('delete from public.%I', r.relname));
    end if;
  end loop;
  for r in select oid, proname from pg_proc where pronamespace = 'public'::regnamespace and proowner = 'postgres'::regrole order by 2 loop
    perform pg_temp.t('anon', 'no execute on ' || r.proname, 'none',
      format('select 1 where has_function_privilege(''anon'', %s, ''execute'')', r.oid));
  end loop;
end $$;
select pg_temp.t('anon', 'call feed for owner', 'denied', 'select * from public.get_user_feed_prayers({O}, 20, 0)');
select pg_temp.t('anon', 'call update_user_profile', 'denied', 'select public.update_user_profile({O}, null, ''hacked'')');
select pg_temp.t('anon', 'call join_group_by_code', 'denied', 'select public.join_group_by_code(''CLOSED01'')');
select pg_temp.t('anon', 'list storage files', 'none', 'select 1 from storage.objects');

-- Owner.
select pg_temp.t('O', 'post a ' || v || ' prayer', 'rows:1',
  format('insert into public.prayers (user_id, text, privacy_level) values ({O}, ''a new prayer text'', %L) returning *', v))
  from unnest(array['public', 'friends', 'private']) v;
select pg_temp.t('O', 'post a group prayer', 'rows:1',
  'insert into public.prayers (user_id, text, privacy_level, group_id) values ({O}, ''a new prayer text'', ''groups'', {G}) returning *');
select pg_temp.t('O', 'edit own prayer', 'rows:1', 'update public.prayers set status = ''answered'' where id = {p_pub} returning *');
select pg_temp.t('O', 'delete own prayer', 'rows:1', 'delete from public.prayers where id = {p_pub} returning id');
select pg_temp.t('O', 'rename own profile', 'rows:1', 'update public.profiles set display_name = ''Renamed'' where id = {O} returning *');
select pg_temp.t('O', 'saved push token is moved to the private table', 'rows:1',
  'update public.profiles set push_token = ''tok-new'' where id = {O}',
  'select 1 from public.profiles p join public.profile_private x using (id) where p.id = {O} and x.push_token = ''tok-new'' and p.push_token is null');
select pg_temp.t('O', 'writing null clears the stored push token', 'rows:1',
  'update public.profiles set push_token = null, push_token_updated_at = null where id = {O}',
  'select 1 where test.stored_token({O}) is null');
select pg_temp.t('O', 'an update that does not mention the token keeps it', 'rows:1',
  'update public.profiles set bio = ''b'' where id = {O}', 'select 1 where test.stored_token({O}) is not null');
select pg_temp.t('O', 'read own private row', 'rows:1', 'select 1 from public.profile_private where id = {O} and location_lat is not null');
select pg_temp.t('O', 'cannot verify self', 'none', 'update public.profiles set is_verified = true where id = {O}',
  'select 1 from public.profiles where id = {O} and is_verified');
select pg_temp.t('S', 'new profile cannot be verified', 'none',
  'insert into public.profiles (id, display_name, is_verified) values ({S}, ''Newcomer'', true)',
  'select 1 from public.profiles where id = {S} and is_verified');
select pg_temp.t('S', 'create own profile with token', 'rows:1',
  'insert into public.profiles (id, display_name, push_token) values ({S}, ''Newcomer'', ''tok-S'') returning *');
select pg_temp.t('O', 'city location is rounded', 'rows:1',
  'insert into public.prayers (id, user_id, text, location_lat, location_lon, location_granularity) values ({p_new}, {O}, ''a new prayer text'', 40.123456, -74.654321, ''city'')',
  'select 1 from public.prayers where id = {p_new} and location_lat = 40.1 and location_lon = -74.7');
select pg_temp.t('O', 'precise location is kept', 'rows:1',
  'insert into public.prayers (id, user_id, text, location_lat, location_lon, location_granularity) values ({p_new}, {O}, ''a new prayer text'', 40.123456, -74.654321, ''precise'')',
  'select 1 from public.prayers where id = {p_new} and location_lat = 40.123456');
select pg_temp.t('O', 'hidden location is dropped', 'rows:1',
  'insert into public.prayers (id, user_id, text, location_lat, location_lon, location_granularity) values ({p_new}, {O}, ''a new prayer text'', 40.123456, -74.654321, ''hidden'')',
  'select 1 from public.prayers where id = {p_new} and location_lat is null and location_lon is null');
select pg_temp.t('O', 'feed keeps own name on anonymous prayer', 'rows:1',
  'select 1 from public.get_user_feed_prayers({O}, 100, 0) where id = {p_anon} and user_id = {O} and display_name is not null');
select pg_temp.t('O', 'list own files', 'rows:2', 'select 1 from storage.objects');
select pg_temp.t('O', 'upload into own folder', 'rows:1',
  'insert into storage.objects (bucket_id, name) values (''prayer-images'', {O} || ''/c.jpg'') returning id');

-- Anonymous prayers must not be traceable through the author's activity time.
select pg_temp.t('O', 'anonymous prayer time does not match any last_active', 'none',
  'insert into public.prayers (id, user_id, text, is_anonymous) values ({p_new}, {O}, ''a new anonymous prayer'', true)',
  'select 1 from public.profiles pr join public.prayers p on pr.last_active = p.created_at where p.id = {p_new}');
select pg_temp.t('O', 'anonymous prayer is still saved', 'rows:1',
  'insert into public.prayers (id, user_id, text, is_anonymous) values ({p_new}, {O}, ''a new anonymous prayer'', true) returning id');
select pg_temp.t('O', 'named prayer still updates last_active', 'rows:1',
  'insert into public.prayers (id, user_id, text) values ({p_new}, {O}, ''a new prayer text'')',
  'select 1 from public.profiles where id = {O} and last_active > ''2026-01-01T00:00:00Z''');

-- A viewer must not be able to find the author of an anonymous prayer by changing something they control
-- (a block, a follow, a membership) and watching which anonymous prayers come or go.
create or replace function pg_temp.same_anonymous(actor text, name text, action text) returns void language sql as $$
  select pg_temp.t(actor, name, 'rows:1', format(
    'select set_config(''test.seen'', (select coalesce(string_agg(id::text, '','' order by id), '''') from public.get_user_feed_prayers({%1$s}, 100, 0) where is_anonymous), true); '
    '%2$s; '
    'select 1 where current_setting(''test.seen'') = (select coalesce(string_agg(id::text, '','' order by id), '''') from public.get_user_feed_prayers({%1$s}, 100, 0) where is_anonymous)',
    actor, action)) $$;
select pg_temp.same_anonymous(a, a || ' blocking the author does not change the anonymous prayers shown',
  format('insert into public.blocked_users (blocker_id, blocked_id) values ({%s}, {O})', a)) from unnest(array['N', 'F']) a;
select pg_temp.same_anonymous('F', 'unfollowing the author does not change the anonymous prayers shown',
  'delete from public.follows where follower_id = {F} and following_id = {O}');
select pg_temp.same_anonymous('N', 'following the author does not change the anonymous prayers shown',
  'insert into public.follows (follower_id, following_id) values ({N}, {O})');
select pg_temp.same_anonymous('A', 'removing the author from the group does not change the anonymous prayers shown',
  'delete from public.group_members where group_id = {G} and user_id = {M}');
select pg_temp.t('N', 'blocking the author does not hide comments on an anonymous prayer', 'rows:1',
  'insert into public.blocked_users (blocker_id, blocked_id) values ({N}, {O}); select 1 from public.comments where prayer_id = {p_anon} and user_id = {W}');
select pg_temp.t('N', 'blocking the author does not stop interacting with an anonymous prayer', 'rows:1',
  'insert into public.blocked_users (blocker_id, blocked_id) values ({N}, {O}); insert into public.interactions (prayer_id, user_id, type) values ({p_anon}, {N}, ''LIKE'') returning id');
select pg_temp.t('N', 'blocking the author still hides their named prayer', 'none',
  'insert into public.blocked_users (blocker_id, blocked_id) values ({N}, {O}); select 1 from public.get_user_feed_prayers({N}, 100, 0) where id = {p_pub}');
select pg_temp.t('F', 'anonymous friends prayer is not shown to a friend', 'none',
  'select 1 from public.get_user_feed_prayers({F}, 100, 0) where id = {p_afri}');
select pg_temp.t('F', 'cannot comment on an anonymous friends prayer', 'denied',
  'insert into public.comments (prayer_id, user_id, text) values ({p_afri}, {F}, ''hi'')');
select pg_temp.t('O', 'author still sees own anonymous friends prayer', 'rows:1',
  'select 1 from public.get_user_feed_prayers({O}, 100, 0) where id = {p_afri}');
select pg_temp.t('A', 'member sees an anonymous group prayer without the author', 'rows:1',
  'select 1 from public.get_user_feed_prayers({A}, 100, 0) where id = {p_agrp} and user_id is null');
select pg_temp.t('B', 'author blocking the viewer hides the anonymous prayer', 'none',
  'select 1 from public.get_user_feed_prayers({B}, 100, 0) where id = {p_anon}');

-- Deleting a closed group, or opening it, must not widen who can read its prayers.
select pg_temp.t('O', 'group delete keeps every prayer', 'rows:2', 'delete from public.groups where id = {G}',
  'select 1 from public.prayers where id in ({p_mg}, {p_pubg}) and group_id is null');
select pg_temp.t('O', 'closed group delete does not expose prayers to ' || a, 'none', 'delete from public.groups where id = {G}',
  format('select 1 from (values ({p_mg}::uuid), ({p_pubg}::uuid)) v(id) where test.sees(%L, v.id) and not exists (select 1 from public.groups where id = {G})', a))
  from unnest(array['N', 'F', 'W']) a;
select pg_temp.t('O', 'author still reads own prayer after closed group delete', 'rows:1', 'delete from public.groups where id = {G}',
  'select 1 where test.sees(''M'', {p_mg}) and not exists (select 1 from public.groups where id = {G})');
select pg_temp.t('O', 'open group delete leaves public prayers public', 'rows:1', 'delete from public.groups where id = {P}',
  'select 1 where test.sees(''N'', {p_mp}) and not exists (select 1 from public.groups where id = {P})');
select pg_temp.t('O', 'opening a closed group does not expose prayers to ' || a, 'none', 'update public.groups set privacy = ''public'' where id = {G}',
  format('select 1 from (values ({p_mg}::uuid), ({p_pubg}::uuid)) v(id) where test.sees(%L, v.id) and exists (select 1 from public.groups where id = {G} and privacy = ''public'')', a))
  from unnest(array['N', 'F', 'W']) a;
select pg_temp.t('O', 'members still read the prayers after the group is opened', 'rows:1', 'update public.groups set privacy = ''public'' where id = {G}',
  'select 1 where test.sees(''A'', {p_mg}) and exists (select 1 from public.groups where id = {G} and privacy = ''public'')');
select pg_temp.t('O', 'opening then deleting a closed group does not expose prayers', 'none',
  'update public.groups set privacy = ''public'' where id = {G}; delete from public.groups where id = {G}',
  'select 1 from (values ({p_mg}::uuid), ({p_pubg}::uuid)) v(id) where test.sees(''N'', v.id) and not exists (select 1 from public.groups where id = {G})');
select pg_temp.t('auth_admin', 'deleting the creator account does not expose closed group prayers', 'none',
  'delete from auth.users where id = {O}',
  'select 1 where test.sees(''N'', {p_mg}) and not exists (select 1 from public.groups where id = {G})');
select pg_temp.t('auth_admin', 'deleting the creator account works', 'rows:1', 'delete from auth.users where id = {O}',
  'select 1 where not exists (select 1 from public.profiles where id = {O}) and not exists (select 1 from public.groups where id = {G})');
select pg_temp.t('auth_admin', 'signup still creates the users row', 'rows:1',
  'insert into auth.users (id, email) values ({NEW}, ''new@example.test'')', 'select 1 from public.users where id = {NEW}');

-- Friend and follower writes.
select pg_temp.t('F', 'edit own comment', 'rows:1', 'update public.comments set text = ''edited'' where user_id = {F} returning *');
select pg_temp.t('F', 'delete own comment', 'rows:1', 'delete from public.comments where user_id = {F} returning id');
select pg_temp.t('F', 'cannot edit owner prayer', 'none', 'update public.prayers set text = ''defaced prayer'' where id = {p_pub} returning id');
select pg_temp.t('F', 'cannot delete owner comment', 'none', 'delete from public.comments where user_id = {O} returning id');
select pg_temp.t('F', 'cannot post as owner', 'denied', 'insert into public.prayers (user_id, text) values ({O}, ''forged prayer text'')');
select pg_temp.t('F', 'recipient marks message read', 'rows:1', 'update public.direct_messages set read = true, read_at = now() where id = {dm_f} returning id');
select pg_temp.t('F', 'recipient cannot rewrite message', 'denied', 'update public.direct_messages set content = ''forged'' where id = {dm_f}');
select pg_temp.t('W', 'unfollow', 'rows:1', 'delete from public.follows where follower_id = {W} and following_id = {O} returning id');
select pg_temp.t('W', 'cannot follow for someone else', 'denied', 'insert into public.follows (follower_id, following_id) values ({N}, {O})');
select pg_temp.t('W', 'cannot read the friends message', 'none', 'select 1 from public.direct_messages where id = {dm_f}');

-- Members and admins.
select pg_temp.t('M', 'post in closed group', 'rows:1',
  'insert into public.prayers (user_id, text, privacy_level, group_id) values ({M}, ''a new prayer text'', ''groups'', {G}) returning *');
select pg_temp.t('M', 'read closed group and its code', 'rows:1', 'select 1 from public.groups where id = {G} and invite_code = ''CLOSED01''');
select pg_temp.t('M', 'cannot promote self', 'none', 'update public.group_members set role = ''admin'' where group_id = {G} and user_id = {M}',
  'select 1 from public.group_members where group_id = {G} and user_id = {M} and role = ''admin''');
select pg_temp.t('M', 'cannot remove another member', 'none', 'delete from public.group_members where group_id = {G} and user_id = {A} returning id');
select pg_temp.t('M', 'leave group', 'rows:1', 'delete from public.group_members where group_id = {G} and user_id = {M} returning id');
select pg_temp.t('A', 'admin changes a member role', 'rows:1', 'update public.group_members set role = ''moderator'' where group_id = {G} and user_id = {M} returning id');
select pg_temp.t('A', 'admin removes a member', 'rows:1', 'delete from public.group_members where group_id = {G} and user_id = {M} returning id');
select pg_temp.t('A', 'removing a member changes the invite code', 'rows:1', 'delete from public.group_members where group_id = {G} and user_id = {M}',
  'select 1 from public.groups where id = {G} and invite_code <> ''CLOSED01'' and not exists (select 1 from public.group_members where group_id = {G} and user_id = {M})');
select pg_temp.t('A', 'removed member cannot rejoin with the old code', 'err:P0002', 'delete from public.group_members where group_id = {G} and user_id = {M}',
  'select test.become(''M''); select public.join_group_by_code(''CLOSED01'')');
select pg_temp.t('M', 'leaving keeps the invite code', 'rows:1', 'delete from public.group_members where group_id = {G} and user_id = {M}',
  'select 1 from public.groups where id = {G} and invite_code = ''CLOSED01'' and not exists (select 1 from public.group_members where group_id = {G} and user_id = {M})');
select pg_temp.t('A', 'admin cannot demote the creator', 'none', 'update public.group_members set role = ''member'' where group_id = {G} and user_id = {O} returning id');
select pg_temp.t('A', 'admin cannot remove the creator', 'none', 'delete from public.group_members where group_id = {G} and user_id = {O} returning id');
select pg_temp.t('A', 'admin cannot turn a row into another user', 'denied', 'update public.group_members set user_id = {N} where group_id = {G} and user_id = {M}');
select pg_temp.t('A', 'admin cannot delete the group', 'none', 'delete from public.groups where id = {G} returning id');

-- Stranger (not a group member).
select pg_temp.t('N', 'closed group is hidden', 'none', 'select 1 from public.groups where id = {G}');
select pg_temp.t('N', 'closed group members are hidden', 'none', 'select 1 from public.group_members where group_id = {G}');
select pg_temp.t('N', 'cannot post into closed group', 'denied',
  'insert into public.prayers (user_id, text, group_id) values ({N}, ''intruding prayer text'', {G})');
select pg_temp.t('N', 'cannot join closed group as ' || r, 'denied',
  format('insert into public.group_members (group_id, user_id, role) values ({G}, {N}, %L)', r))
  from unnest(array['member', 'moderator', 'admin']) r;
select pg_temp.t('N', 'cannot join open group as ' || r, 'denied',
  format('insert into public.group_members (group_id, user_id, role) values ({P}, {N}, %L)', r))
  from unnest(array['moderator', 'admin']) r;
select pg_temp.t('N', 'join open group as member', 'rows:1',
  'insert into public.group_members (group_id, user_id, role) values ({P}, {N}, ''member'') returning id');
select pg_temp.t('N', 'cannot edit a group', 'none', 'update public.groups set privacy = ''public'' where id = {G} returning id');
select pg_temp.t('N', 'join by code adds a plain member and counts them', 'rows:1', 'select public.join_group_by_code('' closed01 '')',
  'select 1 from public.group_members m join public.groups g on g.id = m.group_id where m.group_id = {G} and m.user_id = {N} and m.role = ''member'' and g.member_count = 5');
select pg_temp.t('N', 'join by wrong code', 'err:P0002', 'select public.join_group_by_code(''NOPE0000'')');
select pg_temp.t('N', 'join a full group', 'err:P0001', 'select public.join_group_by_code(''FULL0001'')');
select pg_temp.t('N', 'read a profile', 'rows:1', 'select 1 from public.profiles where id = {O}');
select pg_temp.t('N', 'cannot read push token or coordinates', 'none',
  'select 1 from public.profiles where id = {O} and num_nonnulls(push_token, location_lat, location_lon) > 0');
select pg_temp.t('N', 'cannot read private profile row', 'none', 'select 1 from public.profile_private where id = {O}');
select pg_temp.t('N', 'cannot read emails', 'denied', 'select email from public.users');
select pg_temp.t('N', 'cannot edit another profile', 'none', 'update public.profiles set bio = ''hacked'' where id = {O} returning id');
select pg_temp.t('N', 'cannot plant a token by upsert ' || k, 'none',
  format('insert into public.profiles (id, display_name, push_token) values ({O}, ''xx'', ''evil'') on conflict (id) %s', c),
  'select 1 where test.stored_token({O}) = ''evil''')
  from (values ('do nothing', 'do nothing'), ('do update', 'do update set push_token = excluded.push_token')) v(k, c);
select pg_temp.t('N', 'cannot call the feed for another user', 'denied', 'select * from public.get_user_feed_prayers({O}, 20, 0)');
select pg_temp.t('N', 'cannot run update_user_profile', 'denied', 'select public.update_user_profile({O}, null, ''hacked'')');
select pg_temp.t('N', 'stats count only visible prayers', 'rows:1',
  'select 1 where (public.get_user_prayer_stats({O}) ->> ''prayers_posted'')::int = 1');
select pg_temp.t('N', 'anonymous prayer in feed hides the author', 'rows:1',
  'select 1 from public.get_user_feed_prayers({N}, 100, 0) where id = {p_anon} and user_id is null and display_name is null and images = ''{}'' and location_lat is null');
select pg_temp.t('N', 'cannot write into another inbox', 'denied',
  'insert into public.notifications (user_id, type, title, body) values ({O}, ''system_announcement'', ''x'', ''y'')');
select pg_temp.t('N', 'cannot send as someone else', 'denied', 'insert into public.direct_messages (sender_id, recipient_id, content) values ({O}, {F}, ''forged'')');
select pg_temp.t('N', 'cannot list another user files', 'none', 'select 1 from storage.objects');
select pg_temp.t('N', 'cannot upload into another folder', 'denied',
  'insert into storage.objects (bucket_id, name) values (''prayer-images'', {O} || ''/evil.jpg'')');
select pg_temp.t('N', 'cannot delete another user file', 'none', 'delete from storage.objects returning id');
select pg_temp.t('N', 'closed table ' || r, 'denied', format('select * from public.%I', r))
  from unnest(array['app_analytics', 'locations', 'reports', 'users', 'ai_usage_daily', 'content_filters', 'prayer_feed', 'group_activity']) r;
select pg_temp.t('N', 'cannot read another support ticket', 'none', 'select 1 from public.support_tickets where id = {t1}');
select pg_temp.t('N', 'cannot write into another ticket', 'denied', 'insert into public.support_messages (ticket_id, user_id, message) values ({t1}, {N}, ''x'')');
select pg_temp.t('O', 'cannot fake a staff reply', 'denied',
  'insert into public.support_messages (ticket_id, user_id, message, is_staff_reply) values ({t1}, {O}, ''x'', true)');
select pg_temp.t('N', 'cannot file a pre-resolved report', 'denied',
  'insert into public.content_reports (reporter_id, content_type, content_id, reason, status) values ({N}, ''prayer'', {p_pub}, ''spam'', ''resolved'')');
select pg_temp.t('N', 'cannot read another report', 'none', 'select 1 from public.content_reports');
select pg_temp.t('N', 'cannot read private study', 'none', 'select 1 from public.studies where id = {st_priv}');
select pg_temp.t('N', 'read featured study', 'rows:1', 'select 1 from public.studies where id = {st_pub}');

-- Blocked user, and the blocker's view of them.
select pg_temp.t('B', 'cannot read the blocker profile', 'none', 'select 1 from public.profiles where id = {O}');
select pg_temp.t('B', 'cannot find the block row', 'none', 'select 1 from public.blocked_users');
select pg_temp.t('B', 'cannot follow the blocker', 'denied', 'insert into public.follows (follower_id, following_id) values ({B}, {O})');
select pg_temp.t('B', 'cannot message the blocker', 'denied', 'insert into public.direct_messages (sender_id, recipient_id, content) values ({B}, {O}, ''x'')');
select pg_temp.t('B', 'cannot read the blocker follows', 'none', 'select 1 from public.follows where {O} in (follower_id, following_id)');
select pg_temp.t('B', 'cannot read the blocker group memberships', 'none', 'select 1 from public.group_members where user_id = {O}');
select pg_temp.t('B', 'still reads own group membership', 'rows:1', 'select 1 from public.group_members where user_id = {B}');
select pg_temp.t('O', 'blocker still reads the blocked user follows', 'rows:2', 'select 1 from public.follows where {B} in (follower_id, following_id)');
select pg_temp.t('O', 'blocker still reads the blocked profile', 'rows:1', 'select 1 from public.profiles where id = {B}');
select pg_temp.t('O', 'blocker does not see blocked prayer', 'none', 'select 1 from public.prayers where id = {p_b}');
select pg_temp.t('O', 'blocker feed omits blocked prayer', 'none', 'select 1 from public.get_user_feed_prayers({O}, 100, 0) where id = {p_b}');
select pg_temp.t('O', 'blocker does not see blocked comment', 'none', 'select 1 from public.comments where user_id = {B}');

-- Objects that later migrations create (as postgres) start closed.
select pg_temp.t('postgres', 'new ' || k || ' is closed to anon and signed-in users', 'none', ddl, format('select 1 from unnest(array[''anon'', ''authenticated'']) r where %s', chk))
  from (values
    ('table', 'create table public.zz_new (id int)', 'has_table_privilege(r, ''public.zz_new'', ''select, insert, update, delete, truncate, references, trigger'')'),
    ('view', 'create view public.zz_new as select 1 as x', 'has_table_privilege(r, ''public.zz_new'', ''select, insert, update, delete'')'),
    ('sequence', 'create sequence public.zz_new', 'has_sequence_privilege(r, ''public.zz_new'', ''usage, select, update'')'),
    ('function', 'create function public.zz_new() returns int language sql as ''select 1''', 'has_function_privilege(r, ''public.zz_new()'', ''execute'')')
  ) v(k, ddl, chk);
