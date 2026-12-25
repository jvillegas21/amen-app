-- Local copy of the live structure, generated from the read-only catalog dump. Test use only.
-- Structure only, no data. Load as supabase_admin into an empty supabase/postgres container.
\set ON_ERROR_STOP on

-- The image ships the legacy auth helpers. These match the ones the live auth service installs.
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
create or replace function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'))::text $$;

-- Minimal storage schema, owned as on the live project so postgres manages its policies through supautils.
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
alter table storage.buckets owner to supabase_storage_admin;
alter table storage.objects owner to supabase_storage_admin;
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role, postgres;
grant references, trigger, select, insert, delete on auth.users to postgres;

create extension if not exists "cube" with schema public;
create extension if not exists "earthdistance" with schema public;
create extension if not exists "pg_trgm" with schema public;

set role postgres;
set check_function_bodies = off;
create type public.group_privacy as enum ('public', 'private', 'invite_only');
create type public.interaction_type as enum ('PRAY', 'LIKE', 'SHARE', 'SAVE');
create type public.location_granularity as enum ('hidden', 'city', 'precise');
create type public.member_role as enum ('admin', 'moderator', 'member');
create type public.notification_type as enum ('prayer_prayed_for', 'prayer_commented', 'prayer_answered', 'group_invite', 'group_joined', 'group_prayer_added', 'study_featured', 'ticket_updated', 'system_announcement', 'moderation_action');
create type public.prayer_status as enum ('open', 'answered', 'closed');
create type public.privacy_level as enum ('public', 'friends', 'groups', 'private');
create type public.reminder_frequency as enum ('none', 'daily', 'weekly');
create type public.report_reason as enum ('spam', 'inappropriate', 'harassment', 'false_info', 'other');
create type public.report_status as enum ('pending', 'reviewed', 'resolved', 'dismissed');
create type public.ticket_category as enum ('bug', 'feature', 'feature_request', 'account', 'billing', 'content', 'other');
create type public.ticket_priority as enum ('low', 'medium', 'high', 'urgent');
create type public.ticket_status as enum ('open', 'pending', 'in_progress', 'resolved', 'closed');
create table public.ai_usage_daily (
  "usage_date" date not null,
  "total_generations" integer default 0,
  "total_success" integer default 0,
  "total_errors" integer default 0,
  "total_prompt_tokens" bigint default 0,
  "total_completion_tokens" bigint default 0,
  "total_users" integer default 0,
  "created_at" timestamp with time zone default now()
);
create table public.amens (
  "id" uuid default gen_random_uuid() not null,
  "prayer_id" uuid,
  "user_id" uuid,
  "created_at" timestamp with time zone default now()
);
create table public.analytics_events (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "user_id" uuid not null,
  "event_type" text not null,
  "event_data" jsonb default '{}'::jsonb not null,
  "session_id" text,
  "platform" text,
  "app_version" text,
  "created_at" timestamp with time zone default now() not null
);
create table public.app_analytics (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "date" date not null,
  "daily_active_users" integer default 0,
  "new_users" integer default 0,
  "prayers_created" integer default 0,
  "interactions_made" integer default 0,
  "groups_created" integer default 0,
  "studies_generated" integer default 0,
  "support_tickets_created" integer default 0,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);
create table public.blocked_users (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "blocker_id" uuid not null,
  "blocked_id" uuid not null,
  "reason" text,
  "created_at" timestamp with time zone default now()
);
create table public.comments (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "prayer_id" uuid not null,
  "user_id" uuid not null,
  "parent_id" uuid,
  "text" text not null,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);
create table public.content_filters (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "word" text not null,
  "severity" text not null,
  "action" text not null,
  "created_at" timestamp with time zone default now()
);
create table public.content_reports (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "reporter_id" uuid not null,
  "content_type" text not null,
  "content_id" uuid not null,
  "reason" public.report_reason not null,
  "description" text,
  "status" public.report_status default 'pending'::report_status,
  "reviewed_by" uuid,
  "reviewed_at" timestamp with time zone,
  "moderator_notes" text,
  "created_at" timestamp with time zone default now()
);
create table public.direct_messages (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "sender_id" uuid not null,
  "recipient_id" uuid not null,
  "content" text not null,
  "read" boolean default false,
  "read_at" timestamp with time zone,
  "created_at" timestamp with time zone default now()
);
create table public.faq_helpful_votes (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "faq_id" uuid not null,
  "user_id" uuid not null,
  "created_at" timestamp with time zone default now()
);
create table public.faq_items (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "category_id" uuid,
  "question" text not null,
  "answer" text not null,
  "display_order" integer default 0,
  "helpful_count" integer default 0,
  "created_at" timestamp with time zone default now()
);
create table public.follows (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "follower_id" uuid not null,
  "following_id" uuid not null,
  "created_at" timestamp with time zone default now()
);
create table public.group_members (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "group_id" uuid not null,
  "user_id" uuid not null,
  "role" public.member_role default 'member'::member_role,
  "joined_at" timestamp with time zone default now()
);
create table public.groups (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "name" text not null,
  "description" text,
  "privacy" public.group_privacy default 'public'::group_privacy not null,
  "creator_id" uuid not null,
  "invite_code" text,
  "max_members" integer default 100,
  "member_count" integer default 0,
  "is_archived" boolean default false,
  "tags" text[] default '{}'::text[],
  "rules" text,
  "avatar_url" text,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);
create table public.help_articles (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "category_id" uuid,
  "title" text not null,
  "content_md" text not null,
  "view_count" integer default 0,
  "created_at" timestamp with time zone default now()
);
create table public.help_categories (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "name" text not null,
  "description" text,
  "icon" text,
  "display_order" integer default 0,
  "created_at" timestamp with time zone default now()
);
create table public.help_feedback (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "article_id" uuid,
  "user_id" uuid,
  "was_helpful" boolean not null,
  "feedback_text" text,
  "created_at" timestamp with time zone default now()
);
create table public.interactions (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "prayer_id" uuid not null,
  "user_id" uuid not null,
  "type" public.interaction_type not null,
  "committed_at" timestamp with time zone,
  "fulfilled_at" timestamp with time zone,
  "reminder_frequency" public.reminder_frequency default 'none'::reminder_frequency,
  "created_at" timestamp with time zone default now()
);
create table public.journal_entries (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "study_id" uuid,
  "text_content" text not null,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);
create table public.locations (
  "id" uuid default gen_random_uuid() not null,
  "city" text not null,
  "state" text not null,
  "country" text not null,
  "latitude" double precision not null,
  "longitude" double precision not null,
  "created_at" timestamp with time zone default now()
);
create table public.notification_settings (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "user_id" uuid not null,
  "prayer_prayed_for" boolean default true,
  "prayer_commented" boolean default true,
  "prayer_answered" boolean default true,
  "group_invite" boolean default true,
  "group_joined" boolean default true,
  "group_prayer_added" boolean default true,
  "study_featured" boolean default true,
  "ticket_updated" boolean default true,
  "system_announcement" boolean default true,
  "moderation_action" boolean default true,
  "email_enabled" boolean default true,
  "push_enabled" boolean default true,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);
create table public.notifications (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "user_id" uuid not null,
  "type" public.notification_type not null,
  "title" text not null,
  "body" text not null,
  "data" jsonb default '{}'::jsonb,
  "read" boolean default false,
  "delivered" boolean default false,
  "expires_at" timestamp with time zone,
  "created_at" timestamp with time zone default now()
);
create table public.prayer_analytics (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "prayer_id" uuid not null,
  "views" integer default 0,
  "unique_viewers" integer default 0,
  "pray_count" integer default 0,
  "like_count" integer default 0,
  "share_count" integer default 0,
  "save_count" integer default 0,
  "comment_count" integer default 0,
  "last_updated" timestamp with time zone default now()
);
create table public.prayer_reminders (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "user_id" uuid not null,
  "prayer_id" uuid not null,
  "frequency" public.reminder_frequency default 'daily'::reminder_frequency,
  "next_reminder_at" timestamp with time zone,
  "last_reminded_at" timestamp with time zone,
  "created_at" timestamp with time zone default now()
);
create table public.prayers (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "user_id" uuid not null,
  "text" text not null,
  "location_city" text,
  "location_lat" double precision,
  "location_lon" double precision,
  "location_granularity" public.location_granularity default 'city'::location_granularity,
  "privacy_level" public.privacy_level default 'public'::privacy_level,
  "group_id" uuid,
  "status" public.prayer_status default 'open'::prayer_status,
  "is_anonymous" boolean default false,
  "tags" text[] default '{}'::text[],
  "images" text[] default '{}'::text[],
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now(),
  "expires_at" timestamp with time zone
);
create table public.profiles (
  "id" uuid not null,
  "display_name" text not null,
  "avatar_url" text,
  "bio" text,
  "location_city" text,
  "location_lat" double precision,
  "location_lon" double precision,
  "location_granularity" public.location_granularity default 'city'::location_granularity,
  "onboarding_completed" boolean default false,
  "email_notifications" boolean default true,
  "push_notifications" boolean default true,
  "push_token" text,
  "push_token_updated_at" timestamp with time zone,
  "is_verified" boolean default false,
  "last_active" timestamp with time zone default now(),
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);
create table public.reports (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "reporter_id" uuid not null,
  "reported_user_id" uuid,
  "reported_prayer_id" uuid,
  "reported_comment_id" uuid,
  "reason" public.report_reason not null,
  "description" text,
  "status" public.report_status default 'pending'::report_status,
  "reviewed_by" uuid,
  "reviewed_at" timestamp with time zone,
  "action_taken" text,
  "created_at" timestamp with time zone default now()
);
create table public.saved_prayers (
  "id" uuid default gen_random_uuid() not null,
  "prayer_id" uuid,
  "user_id" uuid,
  "created_at" timestamp with time zone default now()
);
create table public.saved_studies (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "user_id" uuid not null,
  "study_id" uuid not null,
  "created_at" timestamp with time zone default now()
);
create table public.shares (
  "id" uuid default gen_random_uuid() not null,
  "prayer_id" uuid,
  "sender_id" uuid,
  "recipient_id" uuid,
  "created_at" timestamp with time zone default now()
);
create table public.studies (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "prayer_id" uuid,
  "user_id" uuid,
  "title" text not null,
  "content_md" text not null,
  "scripture_references" jsonb default '[]'::jsonb,
  "ai_model" text default 'gpt-4'::text,
  "ai_prompt_version" text default 'v1.0'::text,
  "quality_score" integer,
  "is_featured" boolean default false,
  "view_count" integer default 0,
  "save_count" integer default 0,
  "created_at" timestamp with time zone default now()
);
create table public.support_messages (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "ticket_id" uuid not null,
  "user_id" uuid,
  "message" text not null,
  "is_staff_reply" boolean default false,
  "created_at" timestamp with time zone default now()
);
create table public.support_tickets (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "user_id" uuid not null,
  "category" public.ticket_category not null,
  "priority" public.ticket_priority default 'medium'::ticket_priority,
  "status" public.ticket_status default 'open'::ticket_status,
  "subject" text not null,
  "description" text not null,
  "resolved_at" timestamp with time zone,
  "satisfaction_rating" integer,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);
create table public.user_analytics (
  "id" uuid default extensions.uuid_generate_v4() not null,
  "user_id" uuid not null,
  "prayers_created" integer default 0,
  "prayers_prayed_for" integer default 0,
  "groups_joined" integer default 0,
  "comments_made" integer default 0,
  "last_updated" timestamp with time zone default now()
);
create table public.user_blocks (
  "id" uuid default gen_random_uuid() not null,
  "blocker_id" uuid,
  "blocked_id" uuid,
  "created_at" timestamp with time zone default now()
);
create table public.user_study_progress (
  "id" uuid default gen_random_uuid() not null,
  "user_id" uuid,
  "study_id" uuid,
  "completed_chapters" jsonb default '[]'::jsonb,
  "last_updated" timestamp with time zone default now()
);
create table public.users (
  "id" uuid default gen_random_uuid() not null,
  "email" text not null,
  "username" text not null,
  "bio" text,
  "profile_picture_url" text,
  "privacy_setting" text default 'public'::text,
  "created_at" timestamp with time zone default now(),
  "updated_at" timestamp with time zone default now()
);
alter table public.ai_usage_daily add constraint ai_usage_daily_pkey PRIMARY KEY (usage_date);
alter table public.amens add constraint amens_pkey PRIMARY KEY (id);
alter table public.analytics_events add constraint analytics_events_pkey PRIMARY KEY (id);
alter table public.app_analytics add constraint app_analytics_pkey PRIMARY KEY (id);
alter table public.blocked_users add constraint blocked_users_pkey PRIMARY KEY (id);
alter table public.comments add constraint comments_pkey PRIMARY KEY (id);
alter table public.content_filters add constraint content_filters_pkey PRIMARY KEY (id);
alter table public.content_reports add constraint content_reports_pkey PRIMARY KEY (id);
alter table public.direct_messages add constraint direct_messages_pkey PRIMARY KEY (id);
alter table public.faq_helpful_votes add constraint faq_helpful_votes_pkey PRIMARY KEY (id);
alter table public.faq_items add constraint faq_items_pkey PRIMARY KEY (id);
alter table public.follows add constraint follows_pkey PRIMARY KEY (id);
alter table public.group_members add constraint group_members_pkey PRIMARY KEY (id);
alter table public.groups add constraint groups_pkey PRIMARY KEY (id);
alter table public.help_articles add constraint help_articles_pkey PRIMARY KEY (id);
alter table public.help_categories add constraint help_categories_pkey PRIMARY KEY (id);
alter table public.help_feedback add constraint help_feedback_pkey PRIMARY KEY (id);
alter table public.interactions add constraint interactions_pkey PRIMARY KEY (id);
alter table public.journal_entries add constraint journal_entries_pkey PRIMARY KEY (id);
alter table public.locations add constraint locations_pkey PRIMARY KEY (id);
alter table public.notification_settings add constraint notification_settings_pkey PRIMARY KEY (id);
alter table public.notifications add constraint notifications_pkey PRIMARY KEY (id);
alter table public.prayer_analytics add constraint prayer_analytics_pkey PRIMARY KEY (id);
alter table public.prayer_reminders add constraint prayer_reminders_pkey PRIMARY KEY (id);
alter table public.prayers add constraint prayers_pkey PRIMARY KEY (id);
alter table public.profiles add constraint profiles_pkey PRIMARY KEY (id);
alter table public.reports add constraint reports_pkey PRIMARY KEY (id);
alter table public.saved_prayers add constraint saved_prayers_pkey PRIMARY KEY (id);
alter table public.saved_studies add constraint saved_studies_pkey PRIMARY KEY (id);
alter table public.shares add constraint shares_pkey PRIMARY KEY (id);
alter table public.studies add constraint studies_pkey PRIMARY KEY (id);
alter table public.support_messages add constraint support_messages_pkey PRIMARY KEY (id);
alter table public.support_tickets add constraint support_tickets_pkey PRIMARY KEY (id);
alter table public.user_analytics add constraint user_analytics_pkey PRIMARY KEY (id);
alter table public.user_blocks add constraint user_blocks_pkey PRIMARY KEY (id);
alter table public.user_study_progress add constraint user_study_progress_pkey PRIMARY KEY (id);
alter table public.users add constraint users_pkey PRIMARY KEY (id);
alter table public.amens add constraint amens_prayer_id_user_id_key UNIQUE (prayer_id, user_id);
alter table public.app_analytics add constraint app_analytics_date_key UNIQUE (date);
alter table public.blocked_users add constraint blocked_users_blocker_id_blocked_id_key UNIQUE (blocker_id, blocked_id);
alter table public.content_filters add constraint content_filters_word_key UNIQUE (word);
alter table public.faq_helpful_votes add constraint faq_helpful_votes_faq_id_user_id_key UNIQUE (faq_id, user_id);
alter table public.follows add constraint follows_follower_id_following_id_key UNIQUE (follower_id, following_id);
alter table public.group_members add constraint group_members_group_id_user_id_key UNIQUE (group_id, user_id);
alter table public.groups add constraint groups_invite_code_key UNIQUE (invite_code);
alter table public.interactions add constraint interactions_prayer_id_user_id_type_key UNIQUE (prayer_id, user_id, type);
alter table public.notification_settings add constraint notification_settings_user_id_key UNIQUE (user_id);
alter table public.saved_prayers add constraint saved_prayers_prayer_id_user_id_key UNIQUE (prayer_id, user_id);
alter table public.saved_studies add constraint saved_studies_user_id_study_id_key UNIQUE (user_id, study_id);
alter table public.user_blocks add constraint user_blocks_blocker_id_blocked_id_key UNIQUE (blocker_id, blocked_id);
alter table public.user_study_progress add constraint user_study_progress_user_id_study_id_key UNIQUE (user_id, study_id);
alter table public.users add constraint users_email_key UNIQUE (email);
alter table public.users add constraint users_username_key UNIQUE (username);
alter table public.blocked_users add constraint blocked_users_check CHECK ((blocker_id <> blocked_id));
alter table public.comments add constraint comments_text_check CHECK (((length(text) >= 1) AND (length(text) <= 1000)));
alter table public.content_filters add constraint content_filters_action_check CHECK ((action = ANY (ARRAY['flag'::text, 'block'::text, 'review'::text])));
alter table public.content_filters add constraint content_filters_severity_check CHECK ((severity = ANY (ARRAY['mild'::text, 'moderate'::text, 'severe'::text])));
alter table public.content_reports add constraint content_reports_content_type_check CHECK ((content_type = ANY (ARRAY['prayer'::text, 'comment'::text, 'profile'::text, 'group'::text])));
alter table public.direct_messages add constraint direct_messages_check CHECK ((sender_id <> recipient_id));
alter table public.direct_messages add constraint direct_messages_content_check CHECK (((length(content) >= 1) AND (length(content) <= 2000)));
alter table public.follows add constraint follows_check CHECK ((follower_id <> following_id));
alter table public.groups add constraint groups_description_check CHECK ((length(description) <= 1000));
alter table public.groups add constraint groups_name_check CHECK (((length(name) >= 3) AND (length(name) <= 100)));
alter table public.prayers add constraint prayers_text_check CHECK (((length(text) >= 10) AND (length(text) <= 4000)));
alter table public.profiles add constraint profiles_bio_check CHECK ((length(bio) <= 500));
alter table public.profiles add constraint profiles_display_name_check CHECK (((length(display_name) >= 2) AND (length(display_name) <= 50)));
alter table public.studies add constraint studies_quality_score_check CHECK (((quality_score >= 1) AND (quality_score <= 5)));
alter table public.support_tickets add constraint support_tickets_satisfaction_rating_check CHECK (((satisfaction_rating >= 1) AND (satisfaction_rating <= 5)));
alter table public.users add constraint users_privacy_setting_check CHECK ((privacy_setting = ANY (ARRAY['public'::text, 'private'::text])));
alter table public.amens add constraint amens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
alter table public.analytics_events add constraint analytics_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.blocked_users add constraint blocked_users_blocked_id_fkey FOREIGN KEY (blocked_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.blocked_users add constraint blocked_users_blocker_id_fkey FOREIGN KEY (blocker_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.comments add constraint comments_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.comments(id) ON DELETE CASCADE;
alter table public.comments add constraint comments_prayer_id_fkey FOREIGN KEY (prayer_id) REFERENCES public.prayers(id) ON DELETE CASCADE;
alter table public.comments add constraint comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.content_reports add constraint content_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.content_reports add constraint content_reports_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public.direct_messages add constraint direct_messages_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.direct_messages add constraint direct_messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.faq_helpful_votes add constraint faq_helpful_votes_faq_id_fkey FOREIGN KEY (faq_id) REFERENCES public.faq_items(id) ON DELETE CASCADE;
alter table public.faq_helpful_votes add constraint faq_helpful_votes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.faq_items add constraint faq_items_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.help_categories(id) ON DELETE SET NULL;
alter table public.follows add constraint follows_follower_id_fkey FOREIGN KEY (follower_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.follows add constraint follows_following_id_fkey FOREIGN KEY (following_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.group_members add constraint group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.groups(id) ON DELETE CASCADE;
alter table public.group_members add constraint group_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.groups add constraint groups_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.help_articles add constraint help_articles_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.help_categories(id) ON DELETE SET NULL;
alter table public.help_feedback add constraint help_feedback_article_id_fkey FOREIGN KEY (article_id) REFERENCES public.help_articles(id) ON DELETE CASCADE;
alter table public.help_feedback add constraint help_feedback_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public.interactions add constraint interactions_prayer_id_fkey FOREIGN KEY (prayer_id) REFERENCES public.prayers(id) ON DELETE CASCADE;
alter table public.interactions add constraint interactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.journal_entries add constraint journal_entries_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
alter table public.notification_settings add constraint notification_settings_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.notifications add constraint notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.prayer_analytics add constraint prayer_analytics_prayer_id_fkey FOREIGN KEY (prayer_id) REFERENCES public.prayers(id) ON DELETE CASCADE;
alter table public.prayer_reminders add constraint prayer_reminders_prayer_id_fkey FOREIGN KEY (prayer_id) REFERENCES public.prayers(id) ON DELETE CASCADE;
alter table public.prayer_reminders add constraint prayer_reminders_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.prayers add constraint prayers_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.groups(id) ON DELETE SET NULL;
alter table public.prayers add constraint prayers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.reports add constraint reports_reported_comment_id_fkey FOREIGN KEY (reported_comment_id) REFERENCES public.comments(id) ON DELETE CASCADE;
alter table public.reports add constraint reports_reported_prayer_id_fkey FOREIGN KEY (reported_prayer_id) REFERENCES public.prayers(id) ON DELETE CASCADE;
alter table public.reports add constraint reports_reported_user_id_fkey FOREIGN KEY (reported_user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.reports add constraint reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.reports add constraint reports_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public.saved_prayers add constraint saved_prayers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
alter table public.saved_studies add constraint saved_studies_study_id_fkey FOREIGN KEY (study_id) REFERENCES public.studies(id) ON DELETE CASCADE;
alter table public.saved_studies add constraint saved_studies_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.shares add constraint shares_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.users(id) ON DELETE CASCADE;
alter table public.shares add constraint shares_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES public.users(id) ON DELETE CASCADE;
alter table public.studies add constraint studies_prayer_id_fkey FOREIGN KEY (prayer_id) REFERENCES public.prayers(id) ON DELETE SET NULL;
alter table public.studies add constraint studies_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.support_messages add constraint support_messages_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.support_tickets(id) ON DELETE CASCADE;
alter table public.support_messages add constraint support_messages_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
alter table public.support_tickets add constraint support_tickets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.user_analytics add constraint user_analytics_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
alter table public.user_blocks add constraint user_blocks_blocked_id_fkey FOREIGN KEY (blocked_id) REFERENCES public.users(id) ON DELETE CASCADE;
alter table public.user_blocks add constraint user_blocks_blocker_id_fkey FOREIGN KEY (blocker_id) REFERENCES public.users(id) ON DELETE CASCADE;
alter table public.user_study_progress add constraint user_study_progress_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
CREATE INDEX idx_amens_prayer_id ON public.amens USING btree (prayer_id);
CREATE INDEX idx_amens_user_id ON public.amens USING btree (user_id);
CREATE INDEX analytics_events_created_at_idx ON public.analytics_events USING btree (created_at DESC);
CREATE INDEX analytics_events_event_type_idx ON public.analytics_events USING btree (event_type);
CREATE INDEX analytics_events_user_created_idx ON public.analytics_events USING btree (user_id, created_at DESC);
CREATE INDEX idx_comments_parent_id ON public.comments USING btree (parent_id);
CREATE INDEX idx_comments_prayer_id ON public.comments USING btree (prayer_id);
CREATE INDEX idx_comments_user_id ON public.comments USING btree (user_id);
CREATE INDEX idx_group_members_group_id ON public.group_members USING btree (group_id);
CREATE INDEX idx_group_members_user_id ON public.group_members USING btree (user_id);
CREATE INDEX idx_groups_creator_id ON public.groups USING btree (creator_id);
CREATE INDEX idx_groups_privacy ON public.groups USING btree (privacy);
CREATE INDEX idx_interactions_prayer_id ON public.interactions USING btree (prayer_id);
CREATE INDEX idx_interactions_type ON public.interactions USING btree (type);
CREATE INDEX idx_interactions_user_id ON public.interactions USING btree (user_id);
CREATE INDEX idx_locations_coordinates ON public.locations USING gist (ll_to_earth(latitude, longitude));
CREATE INDEX idx_notifications_created_at ON public.notifications USING btree (created_at DESC);
CREATE INDEX idx_notifications_read ON public.notifications USING btree (read);
CREATE INDEX idx_notifications_user_id ON public.notifications USING btree (user_id);
CREATE INDEX idx_prayers_created_at ON public.prayers USING btree (created_at DESC);
CREATE INDEX idx_prayers_group_id ON public.prayers USING btree (group_id);
CREATE INDEX idx_prayers_privacy ON public.prayers USING btree (privacy_level);
CREATE INDEX idx_prayers_status ON public.prayers USING btree (status);
CREATE INDEX idx_prayers_user_id ON public.prayers USING btree (user_id);
CREATE INDEX idx_profiles_display_name ON public.profiles USING btree (display_name);
CREATE INDEX idx_profiles_last_active ON public.profiles USING btree (last_active DESC);
CREATE INDEX idx_users_email ON public.users USING btree (email);
CREATE INDEX idx_users_username ON public.users USING btree (username);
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
create view public.prayer_feed with (security_invoker=true) as
 SELECT p.id,
    p.user_id,
    p.text,
    p.location_city,
    p.location_lat,
    p.location_lon,
    p.location_granularity,
    p.privacy_level,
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
    count(c.id) AS comment_count
   FROM ((prayers p
     JOIN profiles pr ON ((p.user_id = pr.id)))
     LEFT JOIN comments c ON ((p.id = c.prayer_id)))
  WHERE (p.privacy_level = 'public'::privacy_level)
  GROUP BY p.id, pr.display_name, pr.avatar_url;
create view public.group_activity with (security_invoker=true) as
 SELECT g.id,
    g.name,
    g.description,
    g.privacy,
    g.creator_id,
    g.invite_code,
    g.max_members,
    g.member_count,
    g.is_archived,
    g.tags,
    g.rules,
    g.avatar_url,
    g.created_at,
    g.updated_at,
    pr.display_name AS creator_name,
    pr.avatar_url AS creator_avatar,
    count(DISTINCT gm.user_id) AS actual_member_count,
    count(DISTINCT p.id) AS prayer_count,
    max(p.created_at) AS last_prayer_at
   FROM (((groups g
     JOIN profiles pr ON ((g.creator_id = pr.id)))
     LEFT JOIN group_members gm ON ((g.id = gm.group_id)))
     LEFT JOIN prayers p ON ((g.id = p.group_id)))
  GROUP BY g.id, pr.display_name, pr.avatar_url;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();
CREATE TRIGGER update_last_active_on_comment AFTER INSERT ON public.comments FOR EACH ROW EXECUTE FUNCTION update_last_active();
CREATE TRIGGER update_comments_updated_at BEFORE UPDATE ON public.comments FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_group_member_count_trigger AFTER INSERT OR DELETE ON public.group_members FOR EACH ROW EXECUTE FUNCTION update_group_member_count();
CREATE TRIGGER update_groups_updated_at BEFORE UPDATE ON public.groups FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER set_group_invite_code_trigger BEFORE INSERT ON public.groups FOR EACH ROW EXECUTE FUNCTION set_group_invite_code();
CREATE TRIGGER update_last_active_on_interaction AFTER INSERT ON public.interactions FOR EACH ROW EXECUTE FUNCTION update_last_active();
CREATE TRIGGER update_last_active_on_prayer AFTER INSERT ON public.prayers FOR EACH ROW EXECUTE FUNCTION update_last_active();
CREATE TRIGGER update_prayers_updated_at BEFORE UPDATE ON public.prayers FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_support_tickets_updated_at BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
alter table public.amens enable row level security;
alter table public.blocked_users enable row level security;
alter table public.comments enable row level security;
alter table public.direct_messages enable row level security;
alter table public.follows enable row level security;
alter table public.group_members enable row level security;
alter table public.groups enable row level security;
alter table public.interactions enable row level security;
alter table public.journal_entries enable row level security;
alter table public.notifications enable row level security;
alter table public.prayers enable row level security;
alter table public.profiles enable row level security;
alter table public.reports enable row level security;
alter table public.saved_prayers enable row level security;
alter table public.shares enable row level security;
alter table public.studies enable row level security;
alter table public.support_tickets enable row level security;
alter table public.user_blocks enable row level security;
alter table public.user_study_progress enable row level security;
alter table public.users enable row level security;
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
create policy "Authenticated users can delete own prayer images" on storage.objects for delete to public using (((bucket_id = 'prayer-images'::text) AND (auth.role() = 'authenticated'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy "Authenticated users can upload avatars" on storage.objects for insert to public with check (((bucket_id = 'avatars'::text) AND (auth.role() = 'authenticated'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy "Authenticated users can upload prayer images" on storage.objects for insert to public with check (((bucket_id = 'prayer-images'::text) AND (auth.role() = 'authenticated'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy "Public Access" on storage.objects for select to public using ((bucket_id = ANY (ARRAY['prayer-images'::text, 'avatars'::text, 'group-avatars'::text, 'comment-images'::text])));
create policy "Authenticated users can update own avatars" on storage.objects for update to public using (((bucket_id = 'avatars'::text) AND (auth.role() = 'authenticated'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
create policy "Authenticated users can update own prayer images" on storage.objects for update to public using (((bucket_id = 'prayer-images'::text) AND (auth.role() = 'authenticated'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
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
insert into storage.buckets values ('prayer-images','prayer-images',true), ('avatars','avatars',true), ('group-avatars','group-avatars',true), ('comment-images','comment-images',true);
reset check_function_bodies;
reset role;
