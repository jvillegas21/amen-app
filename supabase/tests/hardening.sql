-- Checks for 20261225000003_access_hardening.sql. The name starts with the number of the change in the
-- contract (c1..c9). Each change has at least one check that fails with only the lockdown applied; run-local.sh
-- verifies that. Every statement is rolled back.
\set ON_ERROR_STOP on

create or replace function pg_temp.h(actor text, name text, want text, stmt text, verify text default null)
returns void language sql as $$ select test.run('hardening', actor, name, want, stmt, verify) $$;

-- c1. Invite codes: strong, reissued, limited attempts, one answer for every failure.
select pg_temp.h('O', 'c1: every group has a 12 character code from the unambiguous alphabet', 'rows:1', 'select 1',
  'select 1 where not exists (select 1 from public.groups g where test.code(g.id) is null or test.code(g.id) !~ ''^[A-HJKMNP-Z2-9]{12}$'')');
-- A refused join by code is asserted as the null answer itself: "none" would also accept a permission error,
-- and the join trigger raises one, so a check missing from join_group_by_code would go unnoticed.
select pg_temp.h('N', 'c1: the code from before the reissue no longer joins', 'rows:1',
  'select 1 where public.join_group_by_code(''CLOSED01'') is null');
select pg_temp.h('O', 'c1: the generator uses the cryptographic source', 'rows:1', 'select 1',
  'select 1 from pg_proc where oid = ''public.generate_invite_code()''::regprocedure and prosrc like ''%extensions.gen_random_bytes(%'' and prosrc not like ''%random()%''');
select pg_temp.h('N', 'c1: 500 generated codes are well formed and all different', 'rows:1',
  'select 1 from (select public.generate_invite_code() c from generate_series(1, 500)) s having count(distinct c) = 500 and bool_and(c ~ ''^[A-HJKMNP-Z2-9]{12}$'')');
select pg_temp.h('N', 'c1: a new group gets a strong code', 'rows:1',
  'insert into public.groups (id, name, creator_id, privacy) values ({p_new}, ''Mine'', {N}, ''private'')',
  'select 1 where test.code({p_new}) ~ ''^[A-HJKMNP-Z2-9]{12}$''');
select pg_temp.h('N', 'c1: a creator cannot choose the code of a new group', 'rows:1',
  'insert into public.groups (id, name, creator_id, privacy, invite_code) values ({p_new}, ''Mine'', {N}, ''private'', ''AAAA'')',
  'select 1 where test.code({p_new}) ~ ''^[A-HJKMNP-Z2-9]{12}$''');
select pg_temp.h('N', 'c1: a wrong code joins nothing and raises no error', 'rows:1',
  'select 1 where public.join_group_by_code(''NOPE0000'') is null');
select pg_temp.h('N', 'c1: nine wrong codes still allow a join', 'rows:1',
  'select public.join_group_by_code(''WRONG'' || i) from generate_series(1, 9) i; select 1 where public.join_group_by_code({code:G}) = {G}');
select pg_temp.h('N', 'c1: after ten wrong codes the right code is refused', 'rows:1',
  'select public.join_group_by_code(''WRONG'' || i) from generate_series(1, 10) i; select 1 where public.join_group_by_code({code:G}) is null');
select pg_temp.h('N', 'c1: after ten wrong codes nobody was added', 'none',
  'select public.join_group_by_code(''WRONG'' || i) from generate_series(1, 10) i; select public.join_group_by_code({code:G})',
  'select 1 from public.group_members where group_id = {G} and user_id = {N}');
select pg_temp.h('N', 'c1: wrong code and limit reached give the same answer', 'rows:12',
  'select 1 from (select public.join_group_by_code(''WRONG'' || i) r from generate_series(1, 12) i) s where r is null');
select pg_temp.h('N', 'c1: the limit is per user', 'rows:1',
  'select public.join_group_by_code(''WRONG'' || i) from generate_series(1, 10) i',
  'select test.become(''F''); select 1 where public.join_group_by_code({code:G}) = {G}');
select pg_temp.h('N', 'c1: attempts older than an hour no longer count', 'rows:1',
  'select public.join_group_by_code(''WRONG'' || i) from generate_series(1, 10) i',
  'update private.invite_attempts set attempted_at = now() - interval ''61 minutes''; select test.become(''N''); select 1 where public.join_group_by_code({code:G}) = {G}');
select pg_temp.h('service', 'c1: removal by the service role changes the code', 'rows:1',
  'delete from public.group_members where group_id = {G} and user_id = {M}',
  'select 1 where test.code({G}) <> {code:G} and not exists (select 1 from public.group_members where group_id = {G} and user_id = {M})');
select pg_temp.h('postgres', 'c1: removal through the dashboard (postgres) changes the code', 'rows:1',
  'delete from public.group_members where group_id = {G} and user_id = {M}',
  'select 1 where test.code({G}) <> {code:G} and not exists (select 1 from public.group_members where group_id = {G} and user_id = {M})');
select pg_temp.h('A', 'c1: removed member cannot rejoin with the old code', 'rows:1',
  'delete from public.group_members where group_id = {G} and user_id = {M}',
  'select test.become(''M''); select 1 where public.join_group_by_code({code:G}) is null');
select pg_temp.h('auth_admin', 'c1: deleting a member account keeps the code', 'rows:1', 'delete from auth.users where id = {M}',
  'select 1 where test.code({G}) = {code:G} and not exists (select 1 from public.profiles where id = {M})');
select pg_temp.h('N', 'c1: no client access to ' || r, 'denied', format('select * from private.%I', r))
  from unnest(array['invite_attempts', 'group_codes', 'removed_members']) r;

-- c2. Locations stored before the lockdown.
select pg_temp.h('O', 'c2: an existing city prayer has rounded coordinates', 'rows:1',
  'select 1 from public.prayers where id = {p_pub} and location_lat = 40.1 and location_lon = -74.7');
select pg_temp.h('W', 'c2: an existing hidden prayer has no coordinates', 'rows:1',
  'select 1 from public.prayers where id = {p_hid} and location_lat is null and location_lon is null');
select pg_temp.h('W', 'c2: an existing precise prayer is untouched', 'rows:1',
  'select 1 from public.prayers where id = {p_prec} and location_lat = 40.123456 and location_lon = -74.654321 and location_city = ''Trenton''');

-- c3. The city of an anonymous prayer.
select pg_temp.h(a, 'c3: feed gives no city for an anonymous prayer of someone else', 'rows:1',
  format('select 1 from public.get_user_feed_prayers({%s}, 100, 0) where id = {p_anon} and location_city is null', a))
  from unnest(array['N', 'F', 'W', 'M']) a;
select pg_temp.h('N', 'c3: no other read path gives the city of the anonymous prayer: ' || k, 'none', q)
  from (values ('prayers table', 'select 1 from public.prayers where id = {p_anon}'),
    ('prayer_feed view', 'select 1 from public.prayer_feed where location_city is not null'),
    ('prayers through comments', 'select 1 from public.comments c join public.prayers p on p.id = c.prayer_id where p.id = {p_anon}')) v(k, q);
select pg_temp.h('O', 'c3: the author still gets the city of their anonymous prayer', 'rows:1',
  'select 1 from public.get_user_feed_prayers({O}, 100, 0) where id = {p_anon} and location_city = ''Newark''');

-- c4. A blocked user can drop their own follow of the blocker.
select pg_temp.h('B', 'c4: blocked user removes their own follow of the blocker', 'rows:1', 'select public.unfollow({O})',
  'select 1 where not exists (select 1 from public.follows where follower_id = {B} and following_id = {O})');
select pg_temp.h('B', 'c4: unfollow leaves the follow in the other direction', 'rows:1', 'select public.unfollow({O})',
  'select 1 from public.follows where follower_id = {O} and following_id = {B}');
select pg_temp.h('W', 'c4: unfollow removes nothing of other people', 'rows:1', 'select public.unfollow({F})',
  'select 1 where (select count(*) from public.follows) = 5');
select pg_temp.h('anon', 'c4: anon cannot call unfollow', 'denied', 'select public.unfollow({O})');

-- c5. An admin sees every membership row of their group.
select pg_temp.h('M', 'c5: admin still sees a member who blocked them', 'rows:1',
  'insert into public.blocked_users (blocker_id, blocked_id) values ({M}, {O})',
  'select test.become(''O''); select 1 from public.group_members where group_id = {G} and user_id = {M}');
select pg_temp.h('M', 'c5: admin can remove a member who blocked them', 'none',
  'insert into public.blocked_users (blocker_id, blocked_id) values ({M}, {O})',
  'select test.become(''O''); delete from public.group_members where group_id = {G} and user_id = {M}; reset role; select 1 from public.group_members where group_id = {G} and user_id = {M}');
select pg_temp.h('M', 'c5: a plain member still does not see a member who blocked them', 'none',
  'insert into public.blocked_users (blocker_id, blocked_id) values ({M}, {B})',
  'select test.become(''B''); select 1 from public.group_members where group_id = {G} and user_id = {M}');

-- c6. A closed group that has prayers cannot be opened.
select pg_temp.h('O', 'c6: opening a closed group that has prayers is refused', 'denied',
  'update public.groups set privacy = ''public'' where id = {G}');
select pg_temp.h('O', 'c6: a stranger who joins after an attempted opening reads no earlier prayer', 'none',
  'update public.groups set privacy = ''public'' where id = {G}',
  'select 1 from (values ({p_mg}::uuid), ({p_pubg}::uuid), ({p_grp}::uuid), ({p_agrp}::uuid)) v(id) where test.sees_after_joining(''N'', {G}, v.id)');
select pg_temp.h('O', 'c6: members still read the prayers after a refused opening', 'rows:1',
  'update public.groups set privacy = ''public'' where id = {G}',
  'select 1 where test.sees(''A'', {p_mg}) and exists (select 1 from public.groups where id = {G} and privacy = ''private'')');
select pg_temp.h('O', 'c6: a closed group without prayers can be opened', 'rows:1',
  'update public.groups set privacy = ''public'' where id = {Q} returning id');

-- c7. A hidden location has no city either.
select pg_temp.h('O', 'c7: a new prayer with a hidden location stores no city', 'rows:1',
  'insert into public.prayers (id, user_id, text, location_city, location_granularity) values ({p_new}, {O}, ''a new prayer text'', ''Newark'', ''hidden'')',
  'select 1 from public.prayers where id = {p_new} and location_city is null');
select pg_temp.h('O', 'c7: a new prayer without a granularity stores no city', 'rows:1',
  'insert into public.prayers (id, user_id, text, location_city, location_granularity) values ({p_new}, {O}, ''a new prayer text'', ''Newark'', null)',
  'select 1 from public.prayers where id = {p_new} and location_city is null');
select pg_temp.h('W', 'c7: writing only the city of a hidden prayer stores nothing', 'rows:1',
  'update public.prayers set location_city = ''Camden'' where id = {p_hid}',
  'select 1 from public.prayers where id = {p_hid} and location_city is null');
select pg_temp.h('O', 'c7: switching a prayer to hidden clears its city', 'rows:1',
  'update public.prayers set location_granularity = ''hidden'' where id = {p_anon}',
  'select 1 from public.prayers where id = {p_anon} and num_nonnulls(location_city, location_lat, location_lon) = 0');
select pg_temp.h('W', 'c7: an existing hidden prayer has no city', 'rows:1',
  'select 1 from public.prayers where id = {p_hid} and location_city is null');
select pg_temp.h('W', 'c7: feed gives no city for a hidden location', 'rows:1',
  'select 1 from public.get_user_feed_prayers({W}, 100, 0) where id = {p_hid} and location_city is null');
select pg_temp.h('O', 'c7: a city location keeps its city', 'rows:1',
  'insert into public.prayers (id, user_id, text, location_city, location_granularity) values ({p_new}, {O}, ''a new prayer text'', ''Newark'', ''city'')',
  'select 1 from public.prayers where id = {p_new} and location_city = ''Newark''');

-- c8. The code is not in the groups table and changes when a public group is closed.
select pg_temp.h(a, 'c8: the groups table shows no code', 'none', 'select 1 from public.groups where invite_code is not null')
  from unnest(array['N', 'M', 'O']) a;
select pg_temp.h('M', 'c8: a member reads the code through the function', 'rows:1',
  'select 1 where public.get_group_invite_code({G}) = {code:G}');
select pg_temp.h('N', 'c8: a non-member gets no code from the function', 'none',
  'select 1 from (values ({G}::uuid), ({P}::uuid)) v(id) where public.get_group_invite_code(v.id) is not null');
select pg_temp.h('anon', 'c8: anon cannot call get_group_invite_code', 'denied', 'select public.get_group_invite_code({P})');
select pg_temp.h('O', 'c8: closing a public group changes its code', 'rows:1',
  'update public.groups set privacy = ''private'' where id = {P}', 'select 1 where test.code({P}) <> {code:P}');
select pg_temp.h('O', 'c8: a creator cannot write a code into the table', 'rows:1',
  'update public.groups set invite_code = ''AAAA'' where id = {G}',
  'select 1 from public.groups where id = {G} and invite_code is null and test.code({G}) = {code:G}');

-- c9. Every join by a non-creator: not removed, not archived, not full.
select pg_temp.h('O', 'c9: removed member cannot rejoin a public group', 'denied',
  'delete from public.group_members where group_id = {P} and user_id = {M}',
  'select test.become(''M''); insert into public.group_members (group_id, user_id, role) values ({P}, {M}, ''member'')');
select pg_temp.h('A', 'c9: removed member cannot rejoin with the new code', 'rows:1',
  'delete from public.group_members where group_id = {G} and user_id = {M}',
  'select set_config(''test.new_code'', test.code({G}), true); select test.become(''M''); select 1 where public.join_group_by_code(current_setting(''test.new_code'')) is null');
select pg_temp.h(a, 'c9: member removed by a server role cannot rejoin a public group', 'denied',
  'delete from public.group_members where group_id = {P} and user_id = {M}',
  'select test.become(''M''); insert into public.group_members (group_id, user_id, role) values ({P}, {M}, ''member'')')
  from unnest(array['service', 'postgres']) a;

-- Re-admission: a server-only function, the one way off the removed list.
select pg_temp.h('service', 'c9: the service role re-admits a removed member, who can then join', 'rows:1',
  'delete from public.group_members where group_id = {P} and user_id = {M}; select public.readmit_group_member({P}, {M})',
  'select test.become(''M''); insert into public.group_members (group_id, user_id, role) values ({P}, {M}, ''member'') returning id');
select pg_temp.h('O', 'c9: re-admission is for one group only', 'rows:1',
  'delete from public.group_members where user_id = {M} and group_id in ({P}, {G})',
  'select test.become(''service''); select public.readmit_group_member({P}, {M}); reset role; select 1 from private.removed_members where user_id = {M}');
select pg_temp.h(a, 'c9: no client can call readmit_group_member', 'denied', 'select public.readmit_group_member({P}, {M})')
  from unnest(array['anon', 'N', 'M', 'A', 'O']) a;

-- Every cascade that reaches the removal trigger, as every server role. O first removed M from P and B from G,
-- and both accounts have failed attempts, so each private table holds rows that must go with their parent.
-- A cascade is not a removal: it must succeed, list nobody and leave the code of a surviving group alone.
-- The service role has no rights on auth.users, and the auth admin none on public tables: those stay refused.
select pg_temp.h('O', format('c9: %s as %s %s', t.what, r.role, case when x.refused then 'is refused' else 'works and leaves no orphan rows' end),
  case when x.refused then 'denied' else 'rows:1' end,
  'delete from public.group_members where (group_id, user_id) in (({P}, {M}), ({G}, {B}))',
  format('insert into private.invite_attempts (user_id) values ({M}), ({O}); select set_config(''test.g_code'', test.code({G}), true);
          select test.become(%L); %s; reset role; select 1 where %s and test.no_orphans()', r.role, t.del, t.gone))
  from (values
    ('deleting a member profile', 'delete from public.profiles where id = {M}',
      'not exists (select 1 from public.profiles where id = {M}) and test.code({G}) = current_setting(''test.g_code'')'),
    ('deleting a member account', 'delete from auth.users where id = {M}',
      'not exists (select 1 from auth.users where id = {M}) and test.code({G}) = current_setting(''test.g_code'')'),
    ('deleting the creator profile', 'delete from public.profiles where id = {O}',
      'not exists (select 1 from public.profiles where id = {O}) and not exists (select 1 from public.groups where id = {G})'),
    ('deleting the creator account', 'delete from auth.users where id = {O}',
      'not exists (select 1 from auth.users where id = {O}) and not exists (select 1 from public.groups where id = {G})'),
    ('deleting a group', 'delete from public.groups where id = {G}', 'not exists (select 1 from public.groups where id = {G})')
  ) t(what, del, gone), unnest(array['service', 'postgres', 'auth_admin']) r(role),
  lateral (select (t.del like '%auth.users%') = (r.role = 'service') and r.role <> 'postgres' as refused) x;
select pg_temp.h('M', 'c9: a member who left can come back', 'rows:1',
  'delete from public.group_members where group_id = {P} and user_id = {M}; insert into public.group_members (group_id, user_id, role) values ({P}, {M}, ''member'') returning id');
select pg_temp.h('O', 'c9: a full public group refuses a direct join', 'err:P0001',
  'update public.groups set max_members = 2 where id = {P}',
  'select test.become(''N''); insert into public.group_members (group_id, user_id, role) values ({P}, {N}, ''member'')');
select pg_temp.h('O', 'c9: an archived public group refuses a direct join', 'denied',
  'update public.groups set is_archived = true where id = {P}',
  'select test.become(''N''); insert into public.group_members (group_id, user_id, role) values ({P}, {N}, ''member'')');
select pg_temp.h('O', 'c9: an archived group refuses a join by code', 'rows:1',
  'update public.groups set is_archived = true where id = {G}',
  'select test.become(''N''); select 1 where public.join_group_by_code({code:G}) is null');
select pg_temp.h('O', 'c9: deleting a group with removed members works', 'rows:1',
  'delete from public.group_members where group_id = {G} and user_id = {M}; delete from public.groups where id = {G}',
  'select 1 where not exists (select 1 from public.groups where id = {G})');
