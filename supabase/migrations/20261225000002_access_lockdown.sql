-- Access lockdown for the public schema.
-- Rule: anon gets nothing. Signed-in users get only the tables, commands and rows the app queries need.
-- One transaction: any failure leaves the database unchanged.
begin;
set local lock_timeout = '5s';

-- 0. Stop if the database no longer matches the catalog dump this was written against.
do $$
begin
  if (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') <> 37 then
    raise exception 'public table count changed since review; re-review before applying';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public') <> 37 then
    raise exception 'public policy count changed since review; re-review before applying';
  end if;
  -- Group delete is enabled below. It must never delete other members' prayers.
  if exists (select 1 from pg_constraint where contype = 'f' and confdeltype = 'c'
             and conrelid = 'public.prayers'::regclass and confrelid = 'public.groups'::regclass) then
    raise exception 'prayers.group_id cascades on group delete; review groups_delete before applying';
  end if;
end $$;

-- 1. Remove every API grant and every old policy, then turn RLS on everywhere.
revoke all on all tables in schema public from public, anon, authenticated;
do $$
declare r record;
begin
  for r in select tablename, policyname from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
  for r in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' loop
    execute format('alter table public.%I enable row level security', r.relname);
  end loop;
end $$;

-- New tables, sequences and functions start closed; each migration must grant what it needs.
-- This covers objects created by postgres (migrations, SQL editor). postgres may not change the defaults of
-- supabase_admin, so objects created by that role stay open to anon; check-live.sql reports them.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;

-- 2. Helpers in a schema the API does not expose. SECURITY DEFINER, so policies never recurse into each other.
create schema private;
grant usage on schema private to authenticated;

create function private.is_blocked(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocked_users b
    where (b.blocker_id = auth.uid() and b.blocked_id = other)
       or (b.blocker_id = other and b.blocked_id = auth.uid()));
$$;

-- One direction only, for profiles. Definer, because the blocked user cannot read the blocker's block row.
create function private.has_blocked_me(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocked_users b
    where b.blocker_id = other and b.blocked_id = auth.uid());
$$;

create function private.is_group_creator(g uuid, u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.groups where id = g and creator_id = u);
$$;

create function private.is_public_group(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.groups where id = g and privacy::text = 'public');
$$;

create function private.is_group_member(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_group_creator(g, auth.uid())
      or exists (select 1 from public.group_members where group_id = g and user_id = auth.uid());
$$;

create function private.is_group_admin(g uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_group_creator(g, auth.uid())
      or exists (select 1 from public.group_members where group_id = g and user_id = auth.uid() and role::text = 'admin');
$$;

-- The one definition of who may see a prayer. Takes columns, not an id, so INSERT ... RETURNING works.
-- Friends = both people follow each other. Unknown levels are hidden from everyone but the author.
-- An anonymous prayer must not come or go with anything the viewer controls that names the author, or the
-- viewer could find the author by trying each person. So the viewer's own block does not hide it (the
-- author's block of the viewer still does), and a friends-only anonymous prayer is shown to nobody else,
-- because unfollowing the author would hide it.
create function private.can_see(author uuid, privacy text, grp uuid, anonymous boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(author = auth.uid(), false) or (
    auth.uid() is not null
    and not case when anonymous then private.has_blocked_me(author) else private.is_blocked(author) end
    and case privacy
      when 'public' then grp is null or private.is_public_group(grp) or private.is_group_member(grp)
      when 'groups' then grp is not null and private.is_group_member(grp)
      when 'friends' then not anonymous
        and exists (select 1 from public.follows where follower_id = auth.uid() and following_id = author)
        and exists (select 1 from public.follows where follower_id = author and following_id = auth.uid())
      else false end);
$$;

create function private.can_see_prayer(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.prayers x where x.id = p and private.can_see(x.user_id, x.privacy_level::text, x.group_id, coalesce(x.is_anonymous, false)));
$$;

grant execute on all functions in schema private to authenticated;

-- 3. Sensitive profile columns move to an owner-only table.
-- profiles keeps the (now empty) columns so select * and existing writes keep working.
create table public.profile_private (
  id uuid primary key references auth.users(id) on delete cascade,
  push_token text,
  push_token_updated_at timestamptz,
  location_lat double precision,
  location_lon double precision
);
alter table public.profile_private enable row level security;
insert into public.profile_private (id, push_token, push_token_updated_at, location_lat, location_lon)
  select id, push_token, push_token_updated_at, location_lat, location_lon from public.profiles
  where num_nonnulls(push_token, push_token_updated_at, location_lat, location_lon) > 0;
update public.profiles set push_token = null, push_token_updated_at = null, location_lat = null, location_lon = null
  where num_nonnulls(push_token, push_token_updated_at, location_lat, location_lon) > 0;

create function private.guard_profile_columns() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if num_nonnulls(new.push_token, new.push_token_updated_at, new.location_lat, new.location_lon) > 0 then
    insert into public.profile_private as x (id, push_token, push_token_updated_at, location_lat, location_lon)
      values (new.id, new.push_token, new.push_token_updated_at, new.location_lat, new.location_lon)
      on conflict (id) do update set
        push_token = coalesce(excluded.push_token, x.push_token),
        push_token_updated_at = coalesce(excluded.push_token_updated_at, x.push_token_updated_at),
        location_lat = coalesce(excluded.location_lat, x.location_lat),
        location_lon = coalesce(excluded.location_lon, x.location_lon);
    new.push_token := null; new.push_token_updated_at := null;
    new.location_lat := null; new.location_lon := null;
  end if;
  -- Users cannot verify themselves.
  if auth.role() in ('anon', 'authenticated') then
    new.is_verified := case when tg_op = 'UPDATE' then old.is_verified else false end;
  end if;
  return new;
end $$;
create trigger guard_profile_columns before insert or update on public.profiles
  for each row execute function private.guard_profile_columns();

-- The guard cannot tell "set to null" from "not mentioned", because the columns in profiles are always null.
-- This trigger fires only when the statement sets push_token, so signing out clears the stored token.
create function private.clear_push_token() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profile_private set push_token = null, push_token_updated_at = null where id = old.id;
  return new;
end $$;
create trigger clear_push_token before update of push_token on public.profiles
  for each row when (new.push_token is null) execute function private.clear_push_token();

-- Store prayer coordinates no more precisely than the author chose (one decimal is about 11 km).
create function private.blur_prayer_location() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.location_granularity::text = 'precise' then return new; end if;
  if new.location_granularity::text = 'city' then
    new.location_lat := round(new.location_lat::numeric, 1);
    new.location_lon := round(new.location_lon::numeric, 1);
  else
    new.location_lat := null; new.location_lon := null;
  end if;
  return new;
end $$;
create trigger blur_prayer_location before insert or update of location_lat, location_lon, location_granularity
  on public.prayers for each row execute function private.blur_prayer_location();

-- An anonymous prayer must not stamp its author's last_active with the prayer's own creation time.
drop trigger update_last_active_on_prayer on public.prayers;
create trigger update_last_active_on_prayer after insert on public.prayers
  for each row when (new.is_anonymous is not true) execute function public.update_last_active();

-- "public" prayers in a closed group were written for its members. Deleting the group leaves them with no
-- group, and opening it makes it a public group; either way they would become readable by everyone. Narrow
-- them to "groups" first: members keep them when the group is opened, only the author when it is deleted.
-- Definer, because they belong to other users.
create function private.hide_closed_group_prayers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.privacy::text <> 'public' and (tg_op = 'DELETE' or new.privacy::text = 'public') then
    update public.prayers set privacy_level = 'groups' where group_id = old.id and privacy_level::text = 'public';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger hide_closed_group_prayers before delete or update of privacy on public.groups
  for each row execute function private.hide_closed_group_prayers();

-- A member removed by someone else must not be able to rejoin with the code they already know.
-- Leaving on your own, and account or group deletion, keep the code.
create function private.rotate_invite_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() <> old.user_id then
    update public.groups set invite_code = public.generate_invite_code() where id = old.group_id;
  end if;
  return old;
end $$;
create trigger rotate_invite_code after delete on public.group_members
  for each row execute function private.rotate_invite_code();

-- 4. Existing functions.
revoke execute on function
  public.cleanup_expired_notifications(), public.generate_invite_code(),
  public.get_nearby_locations(double precision, double precision, double precision),
  public.get_prayer_interaction_counts(uuid), public.get_user_feed_prayers(uuid, integer, integer),
  public.get_user_prayer_stats(uuid), public.handle_auth_user_created(), public.handle_new_user(),
  public.refresh_postgrest_cache(), public.set_group_invite_code(), public.update_group_member_count(),
  public.update_last_active(), public.update_updated_at_column(),
  public.update_user_profile(uuid, text, text, text, text)
from public, anon, authenticated;

-- Used by the app. generate_invite_code runs as the caller from the groups trigger.
grant execute on function public.get_prayer_interaction_counts(uuid), public.get_user_feed_prayers(uuid, integer, integer),
  public.get_user_prayer_stats(uuid), public.generate_invite_code() to authenticated;

alter function public.cleanup_expired_notifications() set search_path = public;
alter function public.generate_invite_code() set search_path = public;
alter function public.get_nearby_locations(double precision, double precision, double precision) set search_path = public, extensions;
alter function public.get_prayer_interaction_counts(uuid) set search_path = public;
alter function public.get_user_prayer_stats(uuid) set search_path = public;
alter function public.handle_auth_user_created() set search_path = '';
alter function public.handle_new_user() set search_path = '';
alter function public.refresh_postgrest_cache() set search_path = '';
alter function public.set_group_invite_code() set search_path = public;
alter function public.update_last_active() set search_path = public;
alter function public.update_updated_at_column() set search_path = '';
alter function public.update_user_profile(uuid, text, text, text, text) set search_path = public;
-- Runs as owner: a joining member is not allowed to update the groups row, so the count never moved.
alter function public.update_group_member_count() security definer set search_path = public;

-- Same signature and columns as before. The caller can only ask for their own feed, visibility comes from
-- can_see, and anonymous prayers no longer carry the author.
create or replace function public.get_user_feed_prayers(user_uuid uuid, limit_count integer default 20, offset_count integer default 0)
returns table(id uuid, user_id uuid, text text, privacy_level public.privacy_level, location_city text, location_lat double precision, location_lon double precision, location_granularity public.location_granularity, group_id uuid, status public.prayer_status, is_anonymous boolean, tags text[], images text[], created_at timestamp with time zone, updated_at timestamp with time zone, expires_at timestamp with time zone, display_name text, avatar_url text, interaction_counts jsonb, comment_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or user_uuid is distinct from auth.uid() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  select p.id, case when h.hide then null else p.user_id end, p.text, p.privacy_level, p.location_city,
    case when h.hide then null else p.location_lat end, case when h.hide then null else p.location_lon end,
    p.location_granularity, p.group_id, p.status, p.is_anonymous, p.tags,
    case when h.hide then '{}'::text[] else p.images end, -- image paths contain the author id
    p.created_at, p.updated_at, p.expires_at,
    case when h.hide then null else pr.display_name end, case when h.hide then null else pr.avatar_url end,
    public.get_prayer_interaction_counts(p.id),
    (select count(*) from public.comments c where c.prayer_id = p.id)
  from public.prayers p
  join public.profiles pr on pr.id = p.user_id
  cross join lateral (select coalesce(p.is_anonymous, false) and p.user_id <> auth.uid() as hide) h
  where private.can_see(p.user_id, p.privacy_level::text, p.group_id, coalesce(p.is_anonymous, false))
  order by p.created_at desc
  limit least(greatest(limit_count, 0), 100) offset greatest(offset_count, 0);
end $$;

-- Private groups are not readable by non-members, so joining by code has to happen here.
create function public.join_group_by_code(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare g public.groups;
begin
  if auth.uid() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into g from public.groups where invite_code = upper(trim(code)) and not coalesce(is_archived, false) for update;
  if not found then raise exception 'Invalid invite code' using errcode = 'P0002'; end if;
  if exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = auth.uid()) then return g.id; end if;
  if (select count(*) from public.group_members m where m.group_id = g.id) >= coalesce(g.max_members, 100) then
    raise exception 'Group is full' using errcode = 'P0001';
  end if;
  insert into public.group_members (group_id, user_id, role) values (g.id, auth.uid(), 'member');
  return g.id;
end $$;
revoke execute on function public.join_group_by_code(text) from public, anon;
grant execute on function public.join_group_by_code(text) to authenticated;

-- 5. Grants and policies, only for tables the app uses. Everything not listed stays closed:
-- ai_usage_daily, amens, analytics_events, app_analytics, content_filters, journal_entries, locations, reports,
-- saved_prayers, shares, user_blocks, user_study_progress, users, and the views prayer_feed and group_activity.

grant select, insert, update on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated using (id = (select auth.uid())
  or not private.has_blocked_me(id));
create policy profiles_insert on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select, insert, update, delete on public.profile_private to authenticated;
create policy profile_private_own on public.profile_private for all to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Anonymous prayers are hidden from direct reads by others because a row always carries user_id.
grant select, insert, update, delete on public.prayers to authenticated;
create policy prayers_select on public.prayers for select to authenticated using (user_id = (select auth.uid())
  or (not coalesce(is_anonymous, false) and private.can_see(user_id, privacy_level::text, group_id, false)));
create policy prayers_insert on public.prayers for insert to authenticated with check (user_id = (select auth.uid())
  and (group_id is null or private.is_group_member(group_id)));
create policy prayers_update on public.prayers for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (group_id is null or private.is_group_member(group_id)));
create policy prayers_delete on public.prayers for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.comments to authenticated;
create policy comments_select on public.comments for select to authenticated using (user_id = (select auth.uid())
  or (private.can_see_prayer(prayer_id) and not private.is_blocked(user_id)));
create policy comments_insert on public.comments for insert to authenticated with check (user_id = (select auth.uid()) and private.can_see_prayer(prayer_id));
create policy comments_update on public.comments for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.can_see_prayer(prayer_id));
create policy comments_delete on public.comments for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.interactions to authenticated;
create policy interactions_select on public.interactions for select to authenticated using (user_id = (select auth.uid())
  or (private.can_see_prayer(prayer_id) and not private.is_blocked(user_id)));
create policy interactions_insert on public.interactions for insert to authenticated with check (user_id = (select auth.uid()) and private.can_see_prayer(prayer_id));
create policy interactions_update on public.interactions for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.can_see_prayer(prayer_id));
create policy interactions_delete on public.interactions for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.groups to authenticated;
create policy groups_select on public.groups for select to authenticated using (privacy::text = 'public'
  or creator_id = (select auth.uid()) or private.is_group_member(id));
create policy groups_insert on public.groups for insert to authenticated with check (creator_id = (select auth.uid()));
create policy groups_update on public.groups for update to authenticated using (creator_id = (select auth.uid())) with check (creator_id = (select auth.uid()));
create policy groups_delete on public.groups for delete to authenticated using (creator_id = (select auth.uid()));

-- Only the role can change, so an admin cannot turn a membership row into someone else's.
grant select, insert, delete, update (role) on public.group_members to authenticated;
create policy group_members_select on public.group_members for select to authenticated using (user_id = (select auth.uid())
  or (not private.has_blocked_me(user_id) and (private.is_public_group(group_id) or private.is_group_member(group_id))));
create policy group_members_insert on public.group_members for insert to authenticated with check (user_id = (select auth.uid())
  and (private.is_group_creator(group_id, (select auth.uid())) or (role::text = 'member' and private.is_public_group(group_id))));
create policy group_members_update on public.group_members for update to authenticated
  using (private.is_group_admin(group_id) and not private.is_group_creator(group_id, user_id));
create policy group_members_delete on public.group_members for delete to authenticated using (user_id = (select auth.uid())
  or (private.is_group_admin(group_id) and not private.is_group_creator(group_id, user_id)));

grant select, insert, delete on public.follows to authenticated;
-- A blocked user sees none of the blocker's follows, the same as the blocker's profile.
create policy follows_select on public.follows for select to authenticated
  using (not private.has_blocked_me(follower_id) and not private.has_blocked_me(following_id));
create policy follows_insert on public.follows for insert to authenticated with check (follower_id = (select auth.uid())
  and following_id <> follower_id and not private.is_blocked(following_id));
create policy follows_delete on public.follows for delete to authenticated using (follower_id = (select auth.uid()));

grant select, insert, delete on public.blocked_users to authenticated;
create policy blocked_users_own on public.blocked_users for all to authenticated using (blocker_id = (select auth.uid()))
  with check (blocker_id = (select auth.uid()) and blocked_id <> blocker_id);

grant select, insert, delete, update (read, read_at) on public.direct_messages to authenticated;
create policy direct_messages_select on public.direct_messages for select to authenticated using ((select auth.uid()) in (sender_id, recipient_id));
create policy direct_messages_insert on public.direct_messages for insert to authenticated with check (sender_id = (select auth.uid()) and not private.is_blocked(recipient_id));
create policy direct_messages_update on public.direct_messages for update to authenticated using (recipient_id = (select auth.uid()));
create policy direct_messages_delete on public.direct_messages for delete to authenticated using (sender_id = (select auth.uid()));

-- No insert: a client must not be able to write into another user's inbox. Server-side creation is a later migration.
grant select, delete, update (read) on public.notifications to authenticated;
create policy notifications_own on public.notifications for all to authenticated using (user_id = (select auth.uid()));

-- is_featured is what the app sets when the author picks "public".
grant select, insert, update, delete on public.studies to authenticated;
create policy studies_select on public.studies for select to authenticated using (user_id = (select auth.uid()) or is_featured);
create policy studies_insert on public.studies for insert to authenticated with check (user_id = (select auth.uid()));
create policy studies_update on public.studies for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy studies_delete on public.studies for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, delete on public.saved_studies to authenticated;
create policy saved_studies_own on public.saved_studies for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, delete on public.prayer_reminders to authenticated;
create policy prayer_reminders_own on public.prayer_reminders for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and private.can_see_prayer(prayer_id));

grant select, insert, update on public.notification_settings to authenticated;
create policy notification_settings_own on public.notification_settings for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.user_analytics, public.prayer_analytics to authenticated;
create policy user_analytics_own on public.user_analytics for select to authenticated using (user_id = (select auth.uid()));
create policy prayer_analytics_own on public.prayer_analytics for select to authenticated
  using (exists (select 1 from public.prayers p where p.id = prayer_id and p.user_id = (select auth.uid())));

grant select, insert on public.content_reports to authenticated;
create policy content_reports_select on public.content_reports for select to authenticated using (reporter_id = (select auth.uid()));
create policy content_reports_insert on public.content_reports for insert to authenticated with check (reporter_id = (select auth.uid())
  and status::text = 'pending' and num_nonnulls(reviewed_by, reviewed_at, moderator_notes) = 0);

grant select, insert, update on public.support_tickets to authenticated;
create policy support_tickets_select on public.support_tickets for select to authenticated using (user_id = (select auth.uid()));
create policy support_tickets_insert on public.support_tickets for insert to authenticated with check (user_id = (select auth.uid()));
create policy support_tickets_update on public.support_tickets for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert on public.support_messages to authenticated;
create policy support_messages_select on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = (select auth.uid())));
create policy support_messages_insert on public.support_messages for insert to authenticated with check (user_id = (select auth.uid()) and is_staff_reply is false
  and exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = (select auth.uid())));

grant select on public.faq_items, public.help_articles, public.help_categories to authenticated;
create policy faq_items_read on public.faq_items for select to authenticated using (true);
create policy help_articles_read on public.help_articles for select to authenticated using (true);
create policy help_categories_read on public.help_categories for select to authenticated using (true);

grant select, insert, delete on public.faq_helpful_votes to authenticated;
create policy faq_helpful_votes_own on public.faq_helpful_votes for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant insert on public.help_feedback to authenticated;
create policy help_feedback_insert on public.help_feedback for insert to authenticated with check (user_id = (select auth.uid()));

-- 6. Storage: public image links keep working without a policy. What stops is listing everyone's files.
drop policy "Public Access" on storage.objects;
create policy "Owners can list own files" on storage.objects for select to authenticated
  using (bucket_id in ('prayer-images', 'avatars') and (storage.foldername(name))[1] = (select auth.uid())::text);

notify pgrst, 'reload schema';
commit;
