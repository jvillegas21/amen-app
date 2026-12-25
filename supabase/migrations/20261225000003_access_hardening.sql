-- Access hardening on top of 20261225000002_access_lockdown.sql.
-- One transaction: any failure leaves the database unchanged.
-- supabase/rollback/access_hardening.sql undoes it, except for the data it names as irreversible.
begin;
set local lock_timeout = '5s';

-- 0. Stop if the database is not the reviewed state (lockdown applied, nothing added since).
do $$
begin
  if to_regprocedure('private.rotate_invite_code()') is null then
    raise exception 'the access lockdown (20261225000002) is not applied';
  end if;
  if (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r') <> 38 then
    raise exception 'public table count changed since review; re-review before applying';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public') <> 54 then
    raise exception 'public policy count changed since review; re-review before applying';
  end if;
  if to_regprocedure('extensions.gen_random_bytes(integer)') is null then
    raise exception 'pgcrypto is not installed in the extensions schema';
  end if;
end $$;

-- 1. Invite codes.
-- 12 characters from 31 (no 0, O, 1, I, L), about 59 bits, from the cryptographic generator. Bytes of 248 and
-- above are skipped so every character is equally likely. Definer, so it does not depend on what the calling
-- role may use in the extensions schema.
create or replace function public.generate_invite_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text := '';
  bytes bytea;
  b int;
begin
  while length(code) < 12 loop
    bytes := extensions.gen_random_bytes(16);
    for i in 0..15 loop
      b := get_byte(bytes, i);
      if b < 248 and length(code) < 12 then
        code := code || substr(alphabet, b % 31 + 1, 1);
      end if;
    end loop;
  end loop;
  return code;
end $$;

-- Codes move out of public.groups: anyone can read the row of a public group, and a column cannot be hidden
-- per row. groups.invite_code stays (always null) so select * keeps working.
create table private.group_codes (
  group_id uuid primary key references public.groups(id) on delete cascade,
  invite_code text not null unique
);
alter table private.group_codes enable row level security;

-- People an admin removed. They cannot rejoin by any path. No client and not even the service role can read
-- or write this table; public.readmit_group_member (service role only) is the way to take someone off it.
create table private.removed_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  removed_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table private.removed_members enable row level security;

-- Failed join_group_by_code calls of the last hour.
create table private.invite_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index invite_attempts_user_id_idx on private.invite_attempts (user_id, attempted_at);
alter table private.invite_attempts enable row level security;

revoke all on private.group_codes, private.removed_members, private.invite_attempts from public, anon, authenticated;

-- Every group gets a new code: the old ones were 8 hex characters from a predictable generator.
insert into private.group_codes (group_id, invite_code) select id, public.generate_invite_code() from public.groups;
-- User triggers are off so the backfills below do not stamp updated_at on rows nobody edited.
alter table public.groups disable trigger user;
update public.groups set invite_code = null where invite_code is not null;
alter table public.groups enable trigger user;

-- The baseline trigger wrote the code into groups.invite_code.
drop trigger set_group_invite_code_trigger on public.groups;

create function private.issue_invite_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.group_codes (group_id, invite_code) values (new.id, public.generate_invite_code());
  return null;
end $$;
create trigger issue_invite_code after insert on public.groups
  for each row execute function private.issue_invite_code();

-- A creator can no longer choose a code or write one into the readable column.
create function private.clear_invite_code_column() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.invite_code := null;
  return new;
end $$;
create trigger clear_invite_code_column before insert or update of invite_code on public.groups
  for each row execute function private.clear_invite_code_column();

create function public.get_group_invite_code(group_uuid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select c.invite_code from private.group_codes c where c.group_id = group_uuid and private.is_group_member(group_uuid);
$$;
revoke execute on function public.get_group_invite_code(uuid) from public, anon;
grant execute on function public.get_group_invite_code(uuid) to authenticated;

-- A member removed by someone else is listed as removed and the code changes. "Someone else" now includes
-- every caller without a user id: the service role, and postgres (the dashboard and its SQL editor).
-- Leaving on your own changes nothing. Neither does a cascade, whoever starts it: when the row goes because
-- its account or its group was deleted, that parent is already gone here, and there is nothing to list or rotate.
create or replace function private.rotate_invite_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is distinct from old.user_id
     and exists (select 1 from public.groups where id = old.group_id)
     and exists (select 1 from public.profiles where id = old.user_id) then
    insert into private.removed_members (group_id, user_id) values (old.group_id, old.user_id) on conflict do nothing;
    update private.group_codes set invite_code = public.generate_invite_code() where group_id = old.group_id;
  end if;
  return old;
end $$;

-- Lets a removed person join again. For server code only: the service role, never a client.
create function public.readmit_group_member(group_uuid uuid, member_uuid uuid) returns void
language sql security definer set search_path = '' as $$
  delete from private.removed_members where group_id = group_uuid and user_id = member_uuid;
$$;
revoke execute on function public.readmit_group_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.readmit_group_member(uuid, uuid) to service_role;

-- Every join by someone other than the creator, through any path, is checked here with the group row locked,
-- so two joins cannot both take the last place. Server-side inserts without a user id are not checked.
create function private.check_group_join() returns trigger
language plpgsql security definer set search_path = '' as $$
declare g public.groups;
begin
  if auth.uid() is null then return new; end if;
  select * into g from public.groups where id = new.group_id for update;
  if not found or new.user_id = g.creator_id then return new; end if;
  if coalesce(g.is_archived, false) then
    raise exception 'This group is archived' using errcode = '42501';
  end if;
  if exists (select 1 from private.removed_members r where r.group_id = g.id and r.user_id = new.user_id) then
    raise exception 'You cannot join this group' using errcode = '42501';
  end if;
  if (select count(*) from public.group_members m where m.group_id = g.id) >= coalesce(g.max_members, 100) then
    raise exception 'Group is full' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger check_group_join before insert on public.group_members
  for each row execute function private.check_group_join();

-- Returns the group id, or null when the code does not let the caller in. A failed call must not raise: an
-- error would roll back the attempt count. After 10 failures in an hour every call returns null, whatever the
-- code, so "wrong code" and "limit reached" cannot be told apart. A full group still raises (check_group_join).
create or replace function public.join_group_by_code(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare g public.groups;
begin
  if auth.uid() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  -- One call at a time per user, so parallel calls cannot get past the limit.
  perform pg_advisory_xact_lock(hashtextextended('join_group_by_code:' || auth.uid()::text, 0));
  delete from private.invite_attempts a where a.user_id = auth.uid() and a.attempted_at <= now() - interval '1 hour';
  if (select count(*) from private.invite_attempts a where a.user_id = auth.uid()) >= 10 then return null; end if;
  select x.* into g from public.groups x join private.group_codes c on c.group_id = x.id
    where c.invite_code = upper(trim(code)) and not coalesce(x.is_archived, false) for update of x;
  if not found or exists (select 1 from private.removed_members r where r.group_id = g.id and r.user_id = auth.uid()) then
    insert into private.invite_attempts (user_id) values (auth.uid());
    return null;
  end if;
  if exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = auth.uid()) then return g.id; end if;
  insert into public.group_members (group_id, user_id, role) values (g.id, auth.uid(), 'member');
  return g.id;
end $$;

-- A closed group that holds prayers can no longer be made public: anyone could then join and read what was
-- written for its members. Closing a public group changes its code, because the old one was not a secret.
-- Deleting a closed group still narrows its "public" prayers to "groups" so only their authors keep them.
create or replace function private.hide_closed_group_prayers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.privacy::text <> 'public' then
      update public.prayers set privacy_level = 'groups' where group_id = old.id and privacy_level::text = 'public';
    end if;
    return old;
  end if;
  if old.privacy::text <> 'public' and new.privacy::text = 'public'
     and exists (select 1 from public.prayers where group_id = old.id) then
    raise exception 'A closed group that has prayers cannot be made public' using errcode = '42501';
  end if;
  if old.privacy::text = 'public' and new.privacy::text <> 'public' then
    update private.group_codes set invite_code = public.generate_invite_code() where group_id = old.id;
  end if;
  return new;
end $$;

-- The check above cannot see a prayer that another session is still writing, and the foreign key of a new
-- prayer does not wait for a change of privacy. So a prayer that enters a group takes a share lock on the
-- group row. A prayer written first makes the opening wait and then be refused, because the prayer is there.
-- An opening that comes first makes the prayer wait; if the group was closed when the write began and is
-- public once the lock is granted, the write is refused instead of landing where anyone can join and read it.
create function private.lock_prayer_group() returns trigger
language plpgsql security definer set search_path = '' as $$
declare was text; now_is text;
begin
  select privacy::text into was from public.groups where id = new.group_id;
  select privacy::text into now_is from public.groups where id = new.group_id for share;
  if was <> 'public' and now_is = 'public' then
    raise exception 'This group was just made public. Check it and post again' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger lock_prayer_group before insert or update of group_id on public.prayers
  for each row when (new.group_id is not null) execute function private.lock_prayer_group();

-- 2. Location. A hidden (or unset) granularity now clears the city too, and changing only the city re-checks.
create or replace function private.blur_prayer_location() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.location_granularity::text = 'precise' then return new; end if;
  if new.location_granularity::text = 'city' then
    new.location_lat := round(new.location_lat::numeric, 1);
    new.location_lon := round(new.location_lon::numeric, 1);
  else
    new.location_lat := null; new.location_lon := null; new.location_city := null;
  end if;
  return new;
end $$;
drop trigger blur_prayer_location on public.prayers;
create trigger blur_prayer_location before insert or update of location_lat, location_lon, location_city, location_granularity
  on public.prayers for each row execute function private.blur_prayer_location();

-- The trigger only saw new writes. Bring the rows that were already there to the same rule.
alter table public.prayers disable trigger user;
update public.prayers set location_lat = round(location_lat::numeric, 1), location_lon = round(location_lon::numeric, 1)
  where location_granularity::text = 'city'
    and (location_lat is distinct from round(location_lat::numeric, 1) or location_lon is distinct from round(location_lon::numeric, 1));
update public.prayers set location_lat = null, location_lon = null, location_city = null
  where coalesce(location_granularity::text, 'hidden') = 'hidden' and num_nonnulls(location_lat, location_lon, location_city) > 0;
alter table public.prayers enable trigger user;

-- 3. The feed: no city for an anonymous prayer the caller does not own, or for a hidden location.
-- Otherwise unchanged from the lockdown.
create or replace function public.get_user_feed_prayers(user_uuid uuid, limit_count integer default 20, offset_count integer default 0)
returns table(id uuid, user_id uuid, text text, privacy_level public.privacy_level, location_city text, location_lat double precision, location_lon double precision, location_granularity public.location_granularity, group_id uuid, status public.prayer_status, is_anonymous boolean, tags text[], images text[], created_at timestamp with time zone, updated_at timestamp with time zone, expires_at timestamp with time zone, display_name text, avatar_url text, interaction_counts jsonb, comment_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or user_uuid is distinct from auth.uid() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  select p.id, case when h.hide then null else p.user_id end, p.text, p.privacy_level,
    case when h.hide or coalesce(p.location_granularity::text, 'hidden') = 'hidden' then null else p.location_city end,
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

-- 4. A blocked user cannot see their own follow of the blocker (it would show the block is there or not), and
-- a row that cannot be read cannot be deleted through the table. This removes it either way.
create function public.unfollow(target uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.follows where follower_id = auth.uid() and following_id = target;
$$;
revoke execute on function public.unfollow(uuid) from public, anon;
grant execute on function public.unfollow(uuid) to authenticated;

-- 5. Admins see every membership row of their group, so they can remove a member who blocked them.
drop policy group_members_select on public.group_members;
create policy group_members_select on public.group_members for select to authenticated using (user_id = (select auth.uid())
  or private.is_group_admin(group_id)
  or (not private.has_blocked_me(user_id) and (private.is_public_group(group_id) or private.is_group_member(group_id))));

-- 6. Stop if the backfills left anything behind.
do $$
begin
  if exists (select 1 from public.groups g left join private.group_codes c on c.group_id = g.id
             where g.invite_code is not null or c.invite_code is null or c.invite_code !~ '^[A-HJKMNP-Z2-9]{12}$') then
    raise exception 'a group is left without a new invite code';
  end if;
  if exists (select 1 from public.prayers where case coalesce(location_granularity::text, 'hidden')
               when 'precise' then false
               when 'city' then location_lat is distinct from round(location_lat::numeric, 1)
                             or location_lon is distinct from round(location_lon::numeric, 1)
               else num_nonnulls(location_lat, location_lon, location_city) > 0 end) then
    raise exception 'a prayer is left with a more precise location than its granularity';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
