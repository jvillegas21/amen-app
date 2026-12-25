-- ROLLBACK for migrations/20261225000002_access_lockdown.sql. Kept outside supabase/migrations so it is never pushed
-- by accident; database/archive/README.md says how to apply it. This REOPENS every hole the lockdown closed. Use only if the app is down.
-- Function bodies, policies and RLS flags are the exact pre-change values from the live catalog dump.
begin;
set local lock_timeout = '5s';
do $$ declare p record; begin
  for p in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' or (schemaname = 'storage' and tablename = 'objects' and policyname = 'Owners can list own files') loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop; end $$;
drop trigger if exists guard_profile_columns on public.profiles;
drop trigger if exists clear_push_token on public.profiles;
drop trigger if exists rotate_invite_code on public.group_members;
drop trigger if exists blur_prayer_location on public.prayers;
drop trigger if exists hide_closed_group_prayers on public.groups;
drop trigger update_last_active_on_prayer on public.prayers;
-- Put the moved columns back before dropping the private table.
update public.profiles p set push_token = x.push_token, push_token_updated_at = x.push_token_updated_at, location_lat = x.location_lat, location_lon = x.location_lon
  from public.profile_private x where x.id = p.id;
drop table public.profile_private;
drop function public.join_group_by_code(text);
CREATE OR REPLACE FUNCTION public.cleanup_expired_notifications()
 RETURNS void
 LANGUAGE plpgsql
AS $function$
BEGIN
    DELETE FROM notifications WHERE expires_at < now();
END;
$function$;
CREATE OR REPLACE FUNCTION public.generate_invite_code()
 RETURNS text
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN upper(substring(md5(random()::text) from 1 for 8));
END;
$function$;
CREATE OR REPLACE FUNCTION public.get_nearby_locations(lat double precision, lng double precision, radius_km double precision)
 RETURNS TABLE(id uuid, city text, state text, country text, latitude double precision, longitude double precision, distance_km double precision)
 LANGUAGE plpgsql
AS $function$
BEGIN
  RETURN QUERY
  SELECT 
    l.id,
    l.city,
    l.state,
    l.country,
    l.latitude,
    l.longitude,
    earth_distance(
      ll_to_earth(l.latitude, l.longitude),
      ll_to_earth(lat, lng)
    ) / 1000 as distance_km
  FROM locations l
  WHERE earth_distance(
    ll_to_earth(l.latitude, l.longitude),
    ll_to_earth(lat, lng)
  ) <= radius_km * 1000
  ORDER BY distance_km;
END;
$function$;
CREATE OR REPLACE FUNCTION public.get_prayer_interaction_counts(prayer_uuid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
    result jsonb;
BEGIN
    SELECT jsonb_build_object(
        'pray_count', COALESCE(SUM(CASE WHEN type = 'PRAY' THEN 1 ELSE 0 END), 0),
        'like_count', COALESCE(SUM(CASE WHEN type = 'LIKE' THEN 1 ELSE 0 END), 0),
        'share_count', COALESCE(SUM(CASE WHEN type = 'SHARE' THEN 1 ELSE 0 END), 0),
        'save_count', COALESCE(SUM(CASE WHEN type = 'SAVE' THEN 1 ELSE 0 END), 0)
    ) INTO result
    FROM interactions
    WHERE prayer_id = prayer_uuid;

    RETURN result;
END;
$function$;
CREATE OR REPLACE FUNCTION public.get_user_feed_prayers(user_uuid uuid, limit_count integer DEFAULT 20, offset_count integer DEFAULT 0)
 RETURNS TABLE(id uuid, user_id uuid, text text, privacy_level privacy_level, location_city text, location_lat double precision, location_lon double precision, location_granularity location_granularity, group_id uuid, status prayer_status, is_anonymous boolean, tags text[], images text[], created_at timestamp with time zone, updated_at timestamp with time zone, expires_at timestamp with time zone, display_name text, avatar_url text, interaction_counts jsonb, comment_count bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    RETURN QUERY
    SELECT
        p.id,
        p.user_id,
        p.text,
        p.privacy_level,
        p.location_city,
        p.location_lat,
        p.location_lon,
        p.location_granularity,
        p.group_id,
        p.status,
        p.is_anonymous,
        p.tags,
        p.images,
        p.created_at,
        p.updated_at,
        p.expires_at,
        pr.display_name,
        pr.avatar_url,
        get_prayer_interaction_counts(p.id) AS interaction_counts,
        COUNT(c.id) AS comment_count
    FROM prayers p
    JOIN profiles pr ON p.user_id = pr.id
    LEFT JOIN comments c ON p.id = c.prayer_id
    WHERE (
        p.privacy_level = 'public'
        OR p.user_id = user_uuid
        OR p.user_id IN (
            SELECT following_id FROM follows WHERE follower_id = user_uuid
        )
        OR (
            p.group_id IS NOT NULL
            AND p.group_id IN (
                SELECT gm.group_id FROM group_members gm WHERE gm.user_id = user_uuid
            )
        )
    )
    AND NOT EXISTS (
        SELECT 1
        FROM blocked_users bu
        WHERE (bu.blocker_id = user_uuid AND bu.blocked_id = p.user_id)
           OR (bu.blocker_id = p.user_id AND bu.blocked_id = user_uuid)
    )
    GROUP BY
        p.id,
        pr.display_name,
        pr.avatar_url
    ORDER BY p.created_at DESC
    LIMIT limit_count
    OFFSET offset_count;
END;
$function$;
CREATE OR REPLACE FUNCTION public.get_user_prayer_stats(user_uuid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
AS $function$
DECLARE
    result jsonb;
BEGIN
    SELECT jsonb_build_object(
        'prayers_posted', COUNT(*),
        'prayers_answered', COUNT(*) FILTER (WHERE status = 'answered'),
        'total_interactions_received', (
            SELECT COUNT(*) FROM interactions i
            JOIN prayers p ON i.prayer_id = p.id
            WHERE p.user_id = user_uuid
        ),
        'total_interactions_given', (
            SELECT COUNT(*) FROM interactions
            WHERE user_id = user_uuid
        )
    ) INTO result
    FROM prayers
    WHERE user_id = user_uuid;

    RETURN result;
END;
$function$;
CREATE OR REPLACE FUNCTION public.handle_auth_user_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  INSERT INTO public.users (id, email, username, privacy_setting)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
    'public'
  );
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  INSERT INTO public.users (id, email, username, privacy_setting)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
    'public'
  );
  RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.refresh_postgrest_cache()
 RETURNS void
 LANGUAGE plpgsql
AS $function$
BEGIN
    NOTIFY pgrst, 'reload schema';
END;
$function$;
CREATE OR REPLACE FUNCTION public.set_group_invite_code()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF NEW.invite_code IS NULL THEN
        NEW.invite_code = generate_invite_code();
    END IF;
    RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.update_group_member_count()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE groups SET member_count = member_count + 1 WHERE id = NEW.group_id;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE groups SET member_count = member_count - 1 WHERE id = OLD.group_id;
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$function$;
CREATE OR REPLACE FUNCTION public.update_last_active()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    UPDATE profiles SET last_active = now() WHERE id = NEW.user_id;
    RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$function$;
CREATE OR REPLACE FUNCTION public.update_user_profile(user_id uuid, username text DEFAULT NULL::text, bio text DEFAULT NULL::text, profile_picture_url text DEFAULT NULL::text, privacy_setting text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  UPDATE users 
  SET 
    username = COALESCE(update_user_profile.username, users.username),
    bio = COALESCE(update_user_profile.bio, users.bio),
    profile_picture_url = COALESCE(update_user_profile.profile_picture_url, users.profile_picture_url),
    privacy_setting = COALESCE(update_user_profile.privacy_setting, users.privacy_setting),
    updated_at = NOW()
  WHERE id = user_id;
END;
$function$;
-- Recreated after the function it calls has its original body again.
CREATE TRIGGER update_last_active_on_prayer AFTER INSERT ON public.prayers FOR EACH ROW EXECUTE FUNCTION update_last_active();
drop schema private cascade;
grant execute on function public.cleanup_expired_notifications() to public, anon, authenticated;
grant execute on function public.generate_invite_code() to public, anon, authenticated;
grant execute on function public.get_nearby_locations(double precision, double precision, double precision) to public, anon, authenticated;
grant execute on function public.get_prayer_interaction_counts(uuid) to public, anon, authenticated;
grant execute on function public.get_user_feed_prayers(uuid, integer, integer) to public, anon, authenticated;
grant execute on function public.get_user_prayer_stats(uuid) to public, anon, authenticated;
grant execute on function public.handle_auth_user_created() to public, anon, authenticated;
grant execute on function public.handle_new_user() to public, anon, authenticated;
grant execute on function public.refresh_postgrest_cache() to public, anon, authenticated;
grant execute on function public.set_group_invite_code() to public, anon, authenticated;
grant execute on function public.update_group_member_count() to public, anon, authenticated;
grant execute on function public.update_last_active() to public, anon, authenticated;
grant execute on function public.update_updated_at_column() to public, anon, authenticated;
grant execute on function public.update_user_profile(uuid, text, text, text, text) to public, anon, authenticated;
-- Clears the column grants the lockdown added; a table grant alone would leave them behind.
revoke all on all tables in schema public from anon, authenticated;
grant all on public.ai_usage_daily to anon, authenticated;
grant all on public.amens to anon, authenticated;
grant all on public.analytics_events to anon, authenticated;
grant all on public.app_analytics to anon, authenticated;
grant all on public.blocked_users to anon, authenticated;
grant all on public.comments to anon, authenticated;
grant all on public.content_filters to anon, authenticated;
grant all on public.content_reports to anon, authenticated;
grant all on public.direct_messages to anon, authenticated;
grant all on public.faq_helpful_votes to anon, authenticated;
grant all on public.faq_items to anon, authenticated;
grant all on public.follows to anon, authenticated;
grant all on public.group_activity to anon, authenticated;
grant all on public.group_members to anon, authenticated;
grant all on public.groups to anon, authenticated;
grant all on public.help_articles to anon, authenticated;
grant all on public.help_categories to anon, authenticated;
grant all on public.help_feedback to anon, authenticated;
grant all on public.interactions to anon, authenticated;
grant all on public.journal_entries to anon, authenticated;
grant all on public.locations to anon, authenticated;
grant all on public.notification_settings to anon, authenticated;
grant all on public.notifications to anon, authenticated;
grant all on public.prayer_analytics to anon, authenticated;
grant all on public.prayer_feed to anon, authenticated;
grant all on public.prayer_reminders to anon, authenticated;
grant all on public.prayers to anon, authenticated;
grant all on public.profiles to anon, authenticated;
grant all on public.reports to anon, authenticated;
grant all on public.saved_prayers to anon, authenticated;
grant all on public.saved_studies to anon, authenticated;
grant all on public.shares to anon, authenticated;
grant all on public.studies to anon, authenticated;
grant all on public.support_messages to anon, authenticated;
grant all on public.support_tickets to anon, authenticated;
grant all on public.user_analytics to anon, authenticated;
grant all on public.user_blocks to anon, authenticated;
grant all on public.user_study_progress to anon, authenticated;
grant all on public.users to anon, authenticated;
alter table public.ai_usage_daily disable row level security;
alter table public.analytics_events disable row level security;
alter table public.app_analytics disable row level security;
alter table public.content_filters disable row level security;
alter table public.content_reports disable row level security;
alter table public.faq_helpful_votes disable row level security;
alter table public.faq_items disable row level security;
alter table public.help_articles disable row level security;
alter table public.help_categories disable row level security;
alter table public.help_feedback disable row level security;
alter table public.locations disable row level security;
alter table public.notification_settings disable row level security;
alter table public.prayer_analytics disable row level security;
alter table public.prayer_reminders disable row level security;
alter table public.saved_studies disable row level security;
alter table public.support_messages disable row level security;
alter table public.user_analytics disable row level security;
create policy "Users can delete own amens" on public.amens for delete to public using ((auth.uid() = user_id));
create policy "Users can create amens" on public.amens for insert to public with check ((auth.uid() = user_id));
create policy "Users can read amens" on public.amens for select to public using (true);
create policy "Users can delete own comments" on public.comments for delete to public using ((auth.uid() = user_id));
create policy "Users can create comments" on public.comments for insert to public with check ((auth.uid() = user_id));
create policy "Users can view comments" on public.comments for select to public using (true);
create policy "Users can update own comments" on public.comments for update to public using ((auth.uid() = user_id));
create policy "Users can join groups" on public.group_members for insert to public with check ((auth.uid() = user_id));
create policy "Anyone can view group members" on public.group_members for select to public using (true);
create policy "Users can create groups" on public.groups for insert to public with check ((auth.uid() = creator_id));
create policy "Anyone can view public groups" on public.groups for select to public using (((privacy = 'public'::group_privacy) OR (creator_id = auth.uid())));
create policy "Creators can update groups" on public.groups for update to public using ((auth.uid() = creator_id));
create policy "Users can delete own interactions" on public.interactions for delete to public using ((auth.uid() = user_id));
create policy "Users can create interactions" on public.interactions for insert to public with check ((auth.uid() = user_id));
create policy "Users can view interactions" on public.interactions for select to public using (true);
create policy "Users can update own interactions" on public.interactions for update to public using ((auth.uid() = user_id));
create policy "Users can view own notifications" on public.notifications for select to public using ((auth.uid() = user_id));
create policy "Users can update own notifications" on public.notifications for update to public using ((auth.uid() = user_id));
create policy "Public Access" on storage.objects for select to public using ((bucket_id = ANY (ARRAY['prayer-images'::text, 'avatars'::text, 'group-avatars'::text, 'comment-images'::text])));
create policy "Users can delete own prayers" on public.prayers for delete to public using ((auth.uid() = user_id));
create policy "Users can create prayers" on public.prayers for insert to public with check ((auth.uid() = user_id));
create policy "Anyone can view public prayers" on public.prayers for select to public using (((privacy_level = 'public'::privacy_level) OR (user_id = auth.uid())));
create policy "Users can update own prayers" on public.prayers for update to public using ((auth.uid() = user_id));
create policy "Users can insert own profile" on public.profiles for insert to public with check ((auth.uid() = id));
create policy "Anyone can view profiles" on public.profiles for select to public using (true);
create policy "Users can update own profile" on public.profiles for update to public using ((auth.uid() = id));
create policy "Users can delete their own studies" on public.studies for delete to authenticated using ((auth.uid() = user_id));
create policy "Users can insert their own studies" on public.studies for insert to authenticated with check ((auth.uid() = user_id));
create policy "Anyone can view studies" on public.studies for select to public using (true);
create policy "Users can view all studies" on public.studies for select to authenticated using (true);
create policy "Users can update their own studies" on public.studies for update to authenticated using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));
create policy "Users can create tickets" on public.support_tickets for insert to public with check ((auth.uid() = user_id));
create policy "Users can view their own tickets" on public.support_tickets for select to public using ((auth.uid() = user_id));
create policy "Users can update their own tickets" on public.support_tickets for update to public using ((auth.uid() = user_id));
create policy "Users can delete own profile" on public.users for delete to public using ((auth.uid() = id));
create policy "Allow signup" on public.users for insert to public with check ((auth.uid() IS NOT NULL));
create policy "Users can read public profiles" on public.users for select to public using (((privacy_setting = 'public'::text) OR (auth.uid() = id)));
create policy "Users can update own profile" on public.users for update to public using ((auth.uid() = id));
alter default privileges for role postgres grant execute on functions to public;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated;
alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated;
notify pgrst, 'reload schema';
commit;
