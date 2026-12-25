-- The queries the app sends (src/), written as SQL. PostgREST embeds are written as joins.
-- want some   = must work after the lockdown
--      none   = closed on purpose, or needs an app change first (the name says which)
--      broken = already fails against the live columns or tables, with or without the lockdown
\set ON_ERROR_STOP on

create or replace function pg_temp.q(actor text, name text, want text, stmt text)
returns void language sql as $$ select test.run('app', actor, name, want, stmt) $$;

-- Profiles
select pg_temp.q('O', 'profileService:15 own profile', 'some', 'select * from public.profiles where id = {O}');
select pg_temp.q('S', 'profileService:84 create profile', 'some', 'insert into public.profiles (id, display_name) values ({S}, ''Newcomer'') returning *');
select pg_temp.q('O', 'profileService:100 update profile', 'some', 'update public.profiles set bio = ''b'', updated_at = now() where id = {O} returning *');
select pg_temp.q('N', 'profileService:145 search by name', 'some', 'select * from public.profiles where display_name ilike ''%User%'' limit 10');
select pg_temp.q('N', 'profileService:159 profiles by id', 'some', 'select * from public.profiles where id in ({O}, {F})');
select pg_temp.q('O', 'profileService:133 delete profile (closed: no live policy allowed it either)', 'none', 'delete from public.profiles where id = {O} returning id');
select pg_temp.q('N', 'followingService:147 suggested users', 'some',
  'select * from public.profiles where id <> {N} and id not in (select following_id from public.follows where follower_id = {N}) order by created_at desc limit 10');
select pg_temp.q('O', 'locationService:313 set granularity', 'some', 'update public.profiles set location_granularity = ''city'', updated_at = now() where id = {O} returning id');
select pg_temp.q('O', 'locationService:337 read granularity', 'some', 'select location_granularity from public.profiles where id = {O}');
select pg_temp.q('O', 'notificationService:138 save push token', 'some', 'update public.profiles set push_token = ''t2'', push_token_updated_at = now() where id = {O} returning id');
select pg_temp.q('O', 'pushNotificationService:75 save push token', 'some', 'update public.profiles set push_token = ''t3'', updated_at = now() where id = {O} returning id');
select pg_temp.q('N', 'notificationManager:89 read another push token (needs app change)', 'none', 'select push_token from public.profiles where id = {O} and push_token is not null');
select pg_temp.q('O', 'notificationService:224 read own token from profiles (needs app change)', 'none', 'select push_token from public.profiles where id = {O} and push_token is not null');

-- Prayers
select pg_temp.q('F', 'prayer.repository:32 following feed', 'some', 'select * from public.get_user_feed_prayers({F}, 20, 0)');
select pg_temp.q('N', 'prayer.repository:67 discover list with embeds', 'some',
  'select p.*, pr.display_name, i.type, i.user_id from public.prayers p join public.profiles pr on pr.id = p.user_id left join public.interactions i on i.prayer_id = p.id where p.privacy_level = ''public'' order by p.created_at desc limit 20');
select pg_temp.q('N', 'prayer.repository:104 comment count', 'some', 'select 1 from public.comments where prayer_id = {p_pub}');
select pg_temp.q('O', 'prayer.repository:208 create prayer with author embed', 'some',
  'with n as (insert into public.prayers (user_id, text, privacy_level, location_granularity, is_anonymous, tags, images, status) values ({O}, ''app created prayer'', ''public'', ''hidden'', false, ''{}'', ''{}'', ''open'') returning *) select n.*, pr.display_name from n join public.profiles pr on pr.id = n.user_id');
select pg_temp.q('O', 'prayer.repository:208 create anonymous group prayer', 'some',
  'insert into public.prayers (user_id, text, privacy_level, group_id, is_anonymous) values ({O}, ''app created prayer'', ''public'', {G}, true) returning *');
select pg_temp.q('O', 'prayer.repository:229 owner lookup', 'some', 'select user_id from public.prayers where id = {p_pub}');
select pg_temp.q('O', 'prayer.repository:280 delete prayer', 'some', 'delete from public.prayers where id = {p_pub} returning id');
select pg_temp.q('O', 'offlineSync:192 update prayer', 'some', 'update public.prayers set text = ''edited offline text'' where id = {p_pub} returning id');
select pg_temp.q('N', 'UserProfileScreen:79 prayers by user', 'some', 'select id from public.prayers where user_id = {O}');
select pg_temp.q('N', 'CategoryPrayersScreen:69 list with profiles', 'some',
  'select p.id, p.text, p.user_id, p.location_city, p.created_at, pr.display_name from public.prayers p join public.profiles pr on pr.id = p.user_id where p.privacy_level = ''public''');
select pg_temp.q('N', 'searchService:321 text search', 'some', 'select id, text, tags from public.prayers where to_tsvector(text) @@ websearch_to_tsquery(''public'') limit 3');
select pg_temp.q('N', 'searchService:372 tags', 'some', 'select tags from public.prayers where tags is not null limit 100');
select pg_temp.q('O', 'PrayerRepository:310 set status', 'some', 'update public.prayers set status = ''answered'', updated_at = now() where id = {p_pub} returning *');
select pg_temp.q('O', 'PrayerRepository:348 stats (rpc argument is user_uuid, app sends user_id)', 'broken', 'select public.get_user_prayer_stats(user_id => {O})');
select pg_temp.q('O', 'searchService:454 prayers.category', 'broken', 'select category from public.prayers limit 100');
select pg_temp.q('N', 'testSupabaseConnection:106 interaction counts rpc', 'some', 'select public.get_prayer_interaction_counts({p_pub})');
select pg_temp.q('N', 'testSupabaseConnection:67 prayer_feed view (closed: debug only)', 'none', 'select * from public.prayer_feed limit 1');
select pg_temp.q('N', 'testSupabaseConnection:86 group_activity view (closed: debug only)', 'none', 'select * from public.group_activity limit 1');

-- Interactions and comments
select pg_temp.q('F', 'interaction.repository:27 counts', 'some', 'select prayer_id, type from public.interactions where prayer_id in ({p_pub}, {p_fri})');
select pg_temp.q('O', 'interaction.repository:85 own interactions', 'some', 'select * from public.interactions where prayer_id in ({p_pub}) and user_id = {O}');
select pg_temp.q('O', 'interaction.repository:130 remove', 'some', 'delete from public.interactions where prayer_id = {p_pub} and user_id = {O} returning id');
select pg_temp.q('F', 'interaction.repository:142 add', 'some',
  'insert into public.interactions (prayer_id, user_id, type, committed_at, reminder_frequency) values ({p_pub}, {F}, ''PRAY'', now(), ''none'') returning *');
select pg_temp.q('F', 'interaction.repository:142 pray for an anonymous prayer', 'some',
  'insert into public.interactions (prayer_id, user_id, type) values ({p_anon}, {F}, ''PRAY'') returning *');
select pg_temp.q('O', 'interaction.repository:168 saved prayers with embeds', 'some',
  'select i.*, p.text, pr.display_name from public.interactions i join public.prayers p on p.id = i.prayer_id join public.profiles pr on pr.id = p.user_id where i.user_id = {O}');
select pg_temp.q('F', 'commentService:13 list with authors', 'some',
  'select c.*, pr.* from public.comments c join public.profiles pr on pr.id = c.user_id where c.prayer_id = {p_pub} order by c.created_at');
select pg_temp.q('F', 'commentService:38 add', 'some', 'insert into public.comments (prayer_id, user_id, text, parent_id) values ({p_pub}, {F}, ''c'', null) returning *');
select pg_temp.q('F', 'commentService:61 edit', 'some', 'update public.comments set text = ''e'', updated_at = now() where user_id = {F} returning *');
select pg_temp.q('F', 'commentService:83 delete', 'some', 'delete from public.comments where user_id = {F} returning id');
select pg_temp.q('F', 'commentService:99 comment_likes table', 'broken', 'select id from public.comment_likes');

-- Follows
select pg_temp.q('N', 'followingService:30 follow', 'some', 'insert into public.follows (follower_id, following_id) values ({N}, {O}) returning *');
select pg_temp.q('F', 'followingService:52 unfollow', 'some', 'delete from public.follows where follower_id = {F} and following_id = {O} returning id');
select pg_temp.q('N', 'followingService:69 followers', 'some', 'select * from public.follows where following_id = {O}');
select pg_temp.q('F', 'followingService:99 followers with profiles', 'some',
  'select f.created_at, pr.* from public.follows f join public.profiles pr on pr.id = f.follower_id where f.following_id = {O}');
select pg_temp.q('F', 'followingService:121 following with profiles', 'some',
  'select f.created_at, pr.* from public.follows f join public.profiles pr on pr.id = f.following_id where f.follower_id = {F}');

-- Blocks and reports
select pg_temp.q('O', 'contentModerationService:95 block', 'some', 'insert into public.blocked_users (blocker_id, blocked_id, reason) values ({O}, {N}, ''r'') returning *');
select pg_temp.q('O', 'contentModerationService:117 unblock', 'some', 'delete from public.blocked_users where blocker_id = {O} and blocked_id = {B} returning id');
select pg_temp.q('O', 'contentModerationService:130 blocked list', 'some',
  'select b.*, pr.* from public.blocked_users b join public.profiles pr on pr.id = b.blocked_id where b.blocker_id = {O}');
select pg_temp.q('O', 'BlockedUsersScreen:51 blocked_user_id', 'broken', 'select id, blocked_user_id from public.blocked_users');
select pg_temp.q('N', 'contentModerationService:56 report', 'broken',
  'insert into public.content_reports (reporter_id, reported_prayer_id, reason) values ({N}, {p_pub}, ''spam'')');
select pg_temp.q('O', 'contentModerationService:256 own report status', 'some', 'select status from public.content_reports where reporter_id = {O}');
select pg_temp.q('O', 'contentModerationService:188 content_filters.user_id', 'broken', 'select * from public.content_filters where user_id = {O}');

-- Groups
select pg_temp.q('M', 'group.repository:19 my groups with embeds', 'some',
  'select gm.*, g.*, (select count(*) from public.prayers p where p.group_id = g.id) from public.group_members gm join public.groups g on g.id = gm.group_id where gm.user_id = {M}');
select pg_temp.q('M', 'group.repository:64 details with members', 'some',
  'select g.*, pr.display_name, gm.user_id, u.display_name from public.groups g join public.profiles pr on pr.id = g.creator_id join public.group_members gm on gm.group_id = g.id join public.profiles u on u.id = gm.user_id where g.id = {G}');
select pg_temp.q('N', 'group.repository:118 create group with counts', 'some',
  'insert into public.groups (name, description, privacy, tags, creator_id) values (''Mine'', ''d'', ''private'', ''{}'', {N}) returning *, (select count(*) from public.group_members m where m.group_id = groups.id)');
select pg_temp.q('N', 'group.repository:137 creator adds self as admin', 'some',
  'insert into public.groups (id, name, creator_id, privacy) values ({p_new}, ''Mine'', {N}, ''private''); insert into public.group_members (group_id, user_id, role) values ({p_new}, {N}, ''admin'') returning id');
select pg_temp.q('N', 'group.repository:179 join open group', 'some', 'insert into public.group_members (group_id, user_id, role) values ({P}, {N}, ''member'') returning id');
select pg_temp.q('M', 'group.repository:199 leave', 'some', 'delete from public.group_members where group_id = {G} and user_id = {M} returning id');
select pg_temp.q('M', 'group.repository:216 member list', 'some',
  'select gm.*, pr.display_name, pr.last_active from public.group_members gm join public.profiles pr on pr.id = gm.user_id where gm.group_id = {G}');
select pg_temp.q('O', 'group.repository:246 change role', 'some', 'update public.group_members set role = ''moderator'' where group_id = {G} and user_id = {M} returning id');
select pg_temp.q('O', 'group.repository:261 remove member', 'some', 'delete from public.group_members where group_id = {G} and user_id = {M} returning id');
select pg_temp.q('N', 'group.repository:374 public groups', 'some', 'select * from public.groups where privacy = ''public''');
select pg_temp.q('N', 'group.repository:412 search', 'some', 'select * from public.groups where name ilike ''%circle%'' or description ilike ''%circle%''');
select pg_temp.q('M', 'group.repository:458 my memberships', 'some', 'select group_id, id, role, joined_at from public.group_members where group_id in ({G}) and user_id = {M}');
select pg_temp.q('N', 'groupService:174 find closed group by code (needs app change)', 'none', 'select * from public.groups where invite_code = ''CLOSED01''');
select pg_temp.q('N', 'searchService:249 groups.owner_id', 'broken', 'select owner_id from public.groups');

-- Messages and notifications
select pg_temp.q('F', 'messagingService:36 conversations', 'some',
  'select d.*, s.display_name, r.display_name from public.direct_messages d join public.profiles s on s.id = d.sender_id join public.profiles r on r.id = d.recipient_id where d.sender_id = {F} or d.recipient_id = {F}');
select pg_temp.q('F', 'messagingService:106 thread', 'some', 'select * from public.direct_messages where sender_id = {O} and recipient_id = {F}');
select pg_temp.q('F', 'messagingService:137 send (is_read column)', 'broken', 'insert into public.direct_messages (sender_id, recipient_id, content, is_read) values ({F}, {O}, ''x'', false)');
select pg_temp.q('F', 'messagingService:172 mark read (is_read column)', 'broken', 'update public.direct_messages set is_read = true where recipient_id = {F}');
select pg_temp.q('O', 'messagingService:218 delete own message', 'some', 'delete from public.direct_messages where id = {dm_f} and sender_id = {O} returning id');
select pg_temp.q('O', 'services/api/notificationService:13 sender embed', 'broken', 'select sender_id from public.notifications where user_id = {O}');
select pg_temp.q('O', 'services/api/notificationService:33 mark read', 'some', 'update public.notifications set read = true where id = {n1} returning id');
select pg_temp.q('O', 'services/api/notificationService:58 delete', 'some', 'delete from public.notifications where id = {n1} returning id');
select pg_temp.q('O', 'services/api/notificationService:70 unread', 'some', 'select 1 from public.notifications where user_id = {O} and read = false');
select pg_temp.q('N', 'services/api/notificationService:93 create for another user', 'broken',
  'insert into public.notifications (user_id, sender_id, type, title, body) values ({O}, {N}, ''system_announcement'', ''t'', ''b'')');
select pg_temp.q('O', 'notificationService:267 settings', 'some', 'select * from public.notification_settings where user_id = {O}');
select pg_temp.q('O', 'notificationService:317 upsert settings column', 'broken', 'insert into public.notification_settings (user_id, settings) values ({O}, ''{}'')');

-- Studies, reminders, analytics
select pg_temp.q('O', 'CreateBibleStudyScreen:265 create study', 'some',
  'insert into public.studies (user_id, prayer_id, title, content_md, scripture_references, ai_model, is_featured) values ({O}, null, ''t'', ''c'', ''[]'', ''manual'', true) returning *');
select pg_temp.q('N', 'bibleStudyService:157 read study', 'some', 'select * from public.studies where id = {st_pub}');
select pg_temp.q('O', 'bibleStudyService:208 update own study', 'some', 'update public.studies set title = ''u'' where id = {st_priv} returning id');
select pg_temp.q('N', 'aiIntegrationService:252 count a view on another study (no live policy allowed it either)', 'none', 'update public.studies set view_count = view_count + 1 where id = {st_pub} returning id');
select pg_temp.q('O', 'aiIntegrationService:183 saved studies with embeds', 'some',
  'select s.* from public.saved_studies ss join public.studies s on s.id = ss.study_id left join public.prayers p on p.id = s.prayer_id where ss.user_id = {O}');
select pg_temp.q('N', 'aiIntegrationService:271 save study', 'some', 'insert into public.saved_studies (study_id, user_id) values ({st_pub}, {N}) returning id');
select pg_temp.q('O', 'aiIntegrationService:290 unsave', 'some', 'delete from public.saved_studies where study_id = {st_pub} and user_id = {O} returning id');
select pg_temp.q('O', 'prayerService:354 add reminder (reminder_time column)', 'broken', 'insert into public.prayer_reminders (prayer_id, user_id, reminder_time) values ({p_pub}, {O}, now())');
select pg_temp.q('O', 'prayerService:399 delete reminder', 'some', 'delete from public.prayer_reminders where user_id = {O} returning id');
select pg_temp.q('O', 'analyticsService:378 prayer analytics', 'some', 'select * from public.prayer_analytics where prayer_id = {p_pub}');
select pg_temp.q('O', 'analyticsService:397 app analytics (closed: unused table)', 'none', 'select * from public.app_analytics');
select pg_temp.q('O', 'analyticsService:424 user_analytics.timestamp', 'broken', 'select * from public.user_analytics where user_id = {O} and "timestamp" > now()');
select pg_temp.q('O', 'openaiService:291 user_analytics.event_type', 'broken', 'insert into public.user_analytics (user_id, event_type) values ({O}, ''x'')');

-- Support and help
select pg_temp.q('O', 'supportService:46 create ticket (attachments column)', 'broken',
  'insert into public.support_tickets (user_id, subject, description, category, attachments) values ({O}, ''s'', ''d'', ''bug'', ''{}'')');
select pg_temp.q('O', 'supportService:69 my tickets', 'some', 'select * from public.support_tickets where user_id = {O} order by created_at desc');
select pg_temp.q('O', 'supportService:156 close ticket', 'some', 'update public.support_tickets set status = ''closed'', resolved_at = now(), updated_at = now() where id = {t1} returning id');
select pg_temp.q('O', 'supportService:121 reply (sender_id column)', 'broken', 'insert into public.support_messages (ticket_id, sender_id, message) values ({t1}, {O}, ''x'')');
select pg_temp.q('O', 'supportService:142 thread', 'some', 'select * from public.support_messages where ticket_id = {t1} order by created_at');
select pg_temp.q('N', 'helpService:29 faq', 'some', 'select * from public.faq_items order by helpful_count desc');
select pg_temp.q('N', 'helpService:74 vote', 'some', 'insert into public.faq_helpful_votes (faq_id, user_id) values ({faq}, {N}) returning id');
select pg_temp.q('N', 'helpService:94 categories (order_index column)', 'broken', 'select * from public.help_categories order by order_index');
select pg_temp.q('N', 'helpService:121 articles (content column)', 'broken', 'select * from public.help_articles where content ilike ''%c%''');
select pg_temp.q('N', 'helpService:147 feedback (type column)', 'broken', 'insert into public.help_feedback (user_id, type) values ({N}, ''x'')');

-- Storage
select pg_temp.q('O', 'imageUploadService:117 upload', 'some', 'insert into storage.objects (bucket_id, name) values (''avatars'', {O} || ''/n.jpg'') returning id');
select pg_temp.q('O', 'imageUploadService:163 remove prayer image', 'some', 'delete from storage.objects where bucket_id = ''prayer-images'' and name = {O} || ''/a.jpg'' returning id');
