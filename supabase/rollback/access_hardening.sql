-- ROLLBACK for migrations/20261225000003_access_hardening.sql. Kept outside supabase/migrations so it is never pushed
-- by accident; database/archive/README.md says how to apply it. It returns the access rules to the state of
-- 20261225000002_access_lockdown.sql and REOPENS what the hardening closed.
-- It cannot bring back: the old invite codes (groups keep the codes issued by the hardening), the coordinate
-- digits that were rounded away, or the coordinates and city removed from prayers with a hidden location.
-- It also drops the list of removed members and the failed-attempt counts.
-- Function bodies, the policy and the triggers are the exact text of the lockdown migration.
begin;
set local lock_timeout = '5s';

drop policy group_members_select on public.group_members;
create policy group_members_select on public.group_members for select to authenticated using (user_id = (select auth.uid())
  or (not private.has_blocked_me(user_id) and (private.is_public_group(group_id) or private.is_group_member(group_id))));

drop function public.unfollow(uuid);
drop function public.get_group_invite_code(uuid);
drop function public.readmit_group_member(uuid, uuid);
drop trigger lock_prayer_group on public.prayers;
drop function private.lock_prayer_group();
drop trigger check_group_join on public.group_members;
drop function private.check_group_join();
drop trigger clear_invite_code_column on public.groups;
drop function private.clear_invite_code_column();
drop trigger issue_invite_code on public.groups;
drop function private.issue_invite_code();

-- Put the current codes back in the column the lockdown reads. User triggers are off so updated_at is not stamped.
alter table public.groups disable trigger user;
update public.groups g set invite_code = c.invite_code from private.group_codes c where c.group_id = g.id;
alter table public.groups enable trigger user;
drop table private.group_codes, private.removed_members, private.invite_attempts;
create trigger set_group_invite_code_trigger before insert on public.groups
  for each row execute function public.set_group_invite_code();

CREATE OR REPLACE FUNCTION public.generate_invite_code()
 RETURNS text
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN upper(substring(md5(random()::text) from 1 for 8));
END;
$function$;
alter function public.generate_invite_code() set search_path = public;

create or replace function private.rotate_invite_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() <> old.user_id then
    update public.groups set invite_code = public.generate_invite_code() where id = old.group_id;
  end if;
  return old;
end $$;

create or replace function public.join_group_by_code(code text) returns uuid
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

create or replace function private.hide_closed_group_prayers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.privacy::text <> 'public' and (tg_op = 'DELETE' or new.privacy::text = 'public') then
    update public.prayers set privacy_level = 'groups' where group_id = old.id and privacy_level::text = 'public';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create or replace function private.blur_prayer_location() returns trigger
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
drop trigger blur_prayer_location on public.prayers;
create trigger blur_prayer_location before insert or update of location_lat, location_lon, location_granularity
  on public.prayers for each row execute function private.blur_prayer_location();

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

notify pgrst, 'reload schema';
commit;
