-- Reproducible snapshot of the hardened public-schema RLS policies.
-- All 67 public base tables are RLS-enabled. Policies use Supabase Auth identities.
create or replace function vsbil_invoice_private.owns_legacy_user(p_legacy_user_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.users u where u.id=p_legacy_user_id
      and u.auth_user_id=(select auth.uid()) and coalesce(u.is_deleted,false)=false
  );
$$;
revoke all on function vsbil_invoice_private.owns_legacy_user(uuid) from public;
grant execute on function vsbil_invoice_private.owns_legacy_user(uuid) to authenticated;

create or replace function vsbil_invoice_private.is_shared_profile(p_profile_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists(select 1 from public.users u where u.id=p_profile_id
    and u.share_approved=true and coalesce(u.is_deleted,false)=false);
$$;
revoke all on function vsbil_invoice_private.is_shared_profile(uuid) from public;
grant execute on function vsbil_invoice_private.is_shared_profile(uuid) to anon, authenticated;

create or replace function vsbil_invoice_private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists(select 1 from public.vsbil_app_admins a
    where a.user_id=(select auth.uid()) and a.active=true);
$$;
revoke all on function vsbil_invoice_private.is_admin() from public;
grant execute on function vsbil_invoice_private.is_admin() to authenticated;

do $$
declare r record;
begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r'
  loop
    execute format('alter table public.%I enable row level security', r.relname);
  end loop;
end $$;

revoke select on public.users from anon;
grant select (id,username,full_name,is_verified,logo_url,primary_color,accent_color,text_color,
  letterhead,is_deleted,is_banned,share_approved,phone,terms,about_me,bio,title,skills,
  experience_years,client_count,experience_start_date,email,website,social_links,
  business_hours,location_data,furniture) on public.users to anon;
revoke select on public.user_profiles from anon;
grant select (id,user_id,awards,certifications,education,portfolio_url,website,social_links,
  bio,profile_picture,company_name,company_logo,title) on public.user_profiles to anon;
revoke insert, update on public.users from authenticated;
grant insert (auth_user_id,email,full_name,username,phone,logo_url,created_at,updated_at,signup_method)
  on public.users to authenticated;
grant update (username,full_name,logo_url,primary_color,accent_color,text_color,letterhead,terms,
  about_me,bio,title,skills,experience_years,client_count,experience_start_date,email,website,
  social_links,business_hours,location_data,phone,share_approved,furniture,updated_at)
  on public.users to authenticated;

drop policy if exists admin_availability_admin_all on public.admin_availability;
create policy admin_availability_admin_all on public.admin_availability as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists admin_config_admin_all on public.admin_config;
create policy admin_config_admin_all on public.admin_config as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists admin_logs_admin_all on public.admin_logs;
create policy admin_logs_admin_all on public.admin_logs as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists admin_sessions_admin_all on public.admin_sessions;
create policy admin_sessions_admin_all on public.admin_sessions as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists admin_users_admin_all on public.admin_users;
create policy admin_users_admin_all on public.admin_users as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists ai_settings_admin_all on public.ai_settings;
create policy ai_settings_admin_all on public.ai_settings as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists ban_lift_requests_admin_all on public.ban_lift_requests;
create policy ban_lift_requests_admin_all on public.ban_lift_requests as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists ban_lift_requests_owner_insert on public.ban_lift_requests;
create policy ban_lift_requests_owner_insert on public.ban_lift_requests as permissive for insert to authenticated with check (vsbil_invoice_private.owns_legacy_user(user_id));

drop policy if exists ban_lift_requests_owner_select on public.ban_lift_requests;
create policy ban_lift_requests_owner_select on public.ban_lift_requests as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists bans_admin_all on public.bans;
create policy bans_admin_all on public.bans as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists bans_owner_read on public.bans;
create policy bans_owner_read on public.bans as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists bundles_admin_write on public.bundles;
create policy bundles_admin_write on public.bundles as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists bundles_public_read on public.bundles;
create policy bundles_public_read on public.bundles as permissive for select to anon, authenticated using (true);

drop policy if exists chat_deletions_owner_all on public.chat_deletions;
create policy chat_deletions_owner_all on public.chat_deletions as permissive for all to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists chat_messages_sender_or_admin on public.chat_messages;
create policy chat_messages_sender_or_admin on public.chat_messages as permissive for all to authenticated using ((vsbil_invoice_private.owns_legacy_user(sender_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(sender_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists "Allow insert reactions for all" on public.chat_reactions;
create policy "Allow insert reactions for all" on public.chat_reactions as permissive for insert to public with check (true);

drop policy if exists "Allow read reactions for all" on public.chat_reactions;
create policy "Allow read reactions for all" on public.chat_reactions as permissive for select to public using (true);

drop policy if exists contact_submissions_admin_all on public.contact_submissions;
create policy contact_submissions_admin_all on public.contact_submissions as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists contact_submissions_public_insert on public.contact_submissions;
create policy contact_submissions_public_insert on public.contact_submissions as permissive for insert to anon, authenticated with check ((((length(TRIM(BOTH FROM COALESCE(message, ''::text))) >= 1) AND (length(TRIM(BOTH FROM COALESCE(message, ''::text))) <= 10000)) AND ((length(TRIM(BOTH FROM COALESCE(name, ''::character varying))) >= 1) AND (length(TRIM(BOTH FROM COALESCE(name, ''::character varying))) <= 100))));

drop policy if exists direct_messages_admin_all on public.direct_messages;
create policy direct_messages_admin_all on public.direct_messages as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists direct_messages_participant_read on public.direct_messages;
create policy direct_messages_participant_read on public.direct_messages as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(sender_id) OR vsbil_invoice_private.owns_legacy_user(receiver_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists direct_messages_receiver_update on public.direct_messages;
create policy direct_messages_receiver_update on public.direct_messages as permissive for update to authenticated using ((vsbil_invoice_private.owns_legacy_user(receiver_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(receiver_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists direct_messages_sender_insert on public.direct_messages;
create policy direct_messages_sender_insert on public.direct_messages as permissive for insert to authenticated with check (vsbil_invoice_private.owns_legacy_user(sender_id));

drop policy if exists faq_articles_admin_all on public.faq_articles;
create policy faq_articles_admin_all on public.faq_articles as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists faq_articles_public_read on public.faq_articles;
create policy faq_articles_public_read on public.faq_articles as permissive for select to anon, authenticated using ((is_active = true));

drop policy if exists invoice_items_owner_or_admin_delete on public.invoice_items;
create policy invoice_items_owner_or_admin_delete on public.invoice_items as permissive for delete to authenticated using ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_items.invoice_id) AND (vsbil_invoice_private.owns_legacy_user(i.user_id) OR vsbil_invoice_private.is_admin())))));

drop policy if exists invoice_items_owner_or_admin_insert on public.invoice_items;
create policy invoice_items_owner_or_admin_insert on public.invoice_items as permissive for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_items.invoice_id) AND (vsbil_invoice_private.owns_legacy_user(i.user_id) OR vsbil_invoice_private.is_admin())))));

drop policy if exists invoice_items_owner_or_admin_select on public.invoice_items;
create policy invoice_items_owner_or_admin_select on public.invoice_items as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_items.invoice_id) AND (vsbil_invoice_private.owns_legacy_user(i.user_id) OR vsbil_invoice_private.owns_legacy_user(i.shared_user_id) OR vsbil_invoice_private.is_admin())))));

drop policy if exists invoice_items_owner_or_admin_update on public.invoice_items;
create policy invoice_items_owner_or_admin_update on public.invoice_items as permissive for update to authenticated using ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_items.invoice_id) AND (vsbil_invoice_private.owns_legacy_user(i.user_id) OR vsbil_invoice_private.is_admin()))))) with check ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_items.invoice_id) AND (vsbil_invoice_private.owns_legacy_user(i.user_id) OR vsbil_invoice_private.is_admin())))));

drop policy if exists invoice_items_public_approved_read on public.invoice_items;
create policy invoice_items_public_approved_read on public.invoice_items as permissive for select to anon using ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_items.invoice_id) AND (i.share_approved = true) AND (COALESCE(i.is_deleted, false) = false)))));

drop policy if exists invoice_support_admin_read on public.invoice_support_requests;
create policy invoice_support_admin_read on public.invoice_support_requests as permissive for select to authenticated using (vsbil_invoice_private.is_admin());

drop policy if exists invoice_support_admin_update on public.invoice_support_requests;
create policy invoice_support_admin_update on public.invoice_support_requests as permissive for update to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists invoice_support_public_create_for_shared_invoice on public.invoice_support_requests;
create policy invoice_support_public_create_for_shared_invoice on public.invoice_support_requests as permissive for insert to anon, authenticated with check ((((length(TRIM(BOTH FROM COALESCE(message, ''::text))) >= 1) AND (length(TRIM(BOTH FROM COALESCE(message, ''::text))) <= 4000)) AND (EXISTS ( SELECT 1
   FROM invoices i
  WHERE (((i.id)::text = invoice_support_requests.invoice_id) AND (i.share_approved = true) AND (COALESCE(i.is_deleted, false) = false))))));

drop policy if exists invoices_owner_or_admin_delete on public.invoices;
create policy invoices_owner_or_admin_delete on public.invoices as permissive for delete to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists invoices_owner_or_admin_insert on public.invoices;
create policy invoices_owner_or_admin_insert on public.invoices as permissive for insert to authenticated with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists invoices_owner_or_admin_select on public.invoices;
create policy invoices_owner_or_admin_select on public.invoices as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.owns_legacy_user(shared_user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists invoices_owner_or_admin_update on public.invoices;
create policy invoices_owner_or_admin_update on public.invoices as permissive for update to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists invoices_public_approved_read on public.invoices;
create policy invoices_public_approved_read on public.invoices as permissive for select to anon using (((share_approved = true) AND (COALESCE(is_deleted, false) = false)));

drop policy if exists issue_comments_admin_all on public.issue_comments;
create policy issue_comments_admin_all on public.issue_comments as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists issue_comments_owner_admin_select on public.issue_comments;
create policy issue_comments_owner_admin_select on public.issue_comments as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM reported_issues r
  WHERE ((r.id = issue_comments.issue_id) AND (vsbil_invoice_private.owns_legacy_user(r.reported_by) OR vsbil_invoice_private.is_admin())))));

drop policy if exists issue_comments_owner_insert on public.issue_comments;
create policy issue_comments_owner_insert on public.issue_comments as permissive for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM reported_issues r
  WHERE ((r.id = issue_comments.issue_id) AND vsbil_invoice_private.owns_legacy_user(r.reported_by)))));

drop policy if exists knowledge_base_articles_admin_all on public.knowledge_base_articles;
create policy knowledge_base_articles_admin_all on public.knowledge_base_articles as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists knowledge_base_articles_public_read on public.knowledge_base_articles;
create policy knowledge_base_articles_public_read on public.knowledge_base_articles as permissive for select to anon, authenticated using (((status)::text = 'published'::text));

drop policy if exists knowledge_base_categories_admin_all on public.knowledge_base_categories;
create policy knowledge_base_categories_admin_all on public.knowledge_base_categories as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists knowledge_base_categories_public_read on public.knowledge_base_categories;
create policy knowledge_base_categories_public_read on public.knowledge_base_categories as permissive for select to anon, authenticated using ((is_active = true));

drop policy if exists live_chat_sessions_owner_or_admin on public.live_chat_sessions;
create policy live_chat_sessions_owner_or_admin on public.live_chat_sessions as permissive for all to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists notifications_owner_all on public.notifications;
create policy notifications_owner_all on public.notifications as permissive for all to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists password_reset_requests_admin_all on public.password_reset_requests;
create policy password_reset_requests_admin_all on public.password_reset_requests as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists password_reset_requests_owner_insert on public.password_reset_requests;
create policy password_reset_requests_owner_insert on public.password_reset_requests as permissive for insert to authenticated with check (vsbil_invoice_private.owns_legacy_user(user_id));

drop policy if exists password_reset_requests_owner_select on public.password_reset_requests;
create policy password_reset_requests_owner_select on public.password_reset_requests as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists reported_issues_owner_admin_select on public.reported_issues;
create policy reported_issues_owner_admin_select on public.reported_issues as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(reported_by) OR vsbil_invoice_private.is_admin()));

drop policy if exists reported_issues_owner_admin_update on public.reported_issues;
create policy reported_issues_owner_admin_update on public.reported_issues as permissive for update to authenticated using ((vsbil_invoice_private.owns_legacy_user(reported_by) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(reported_by) OR vsbil_invoice_private.is_admin()));

drop policy if exists reported_issues_owner_insert on public.reported_issues;
create policy reported_issues_owner_insert on public.reported_issues as permissive for insert to authenticated with check (vsbil_invoice_private.owns_legacy_user(reported_by));

drop policy if exists reviews_admin_all on public.reviews;
create policy reviews_admin_all on public.reviews as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists reviews_public_insert on public.reviews;
create policy reviews_public_insert on public.reviews as permissive for insert to anon, authenticated with check ((((rating >= 1) AND (rating <= 5)) AND (length(TRIM(BOTH FROM COALESCE(comment, ''::text))) <= 3000)));

drop policy if exists reviews_public_read on public.reviews;
create policy reviews_public_read on public.reviews as permissive for select to anon, authenticated using ((COALESCE(is_hidden, false) = false));

drop policy if exists setting_admin_all on public.setting;
create policy setting_admin_all on public.setting as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists showcase_comment_replies_admin_all on public.showcase_comment_replies;
create policy showcase_comment_replies_admin_all on public.showcase_comment_replies as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists showcase_comment_replies_public_insert on public.showcase_comment_replies;
create policy showcase_comment_replies_public_insert on public.showcase_comment_replies as permissive for insert to anon, authenticated with check (((is_active = true) AND ((length(TRIM(BOTH FROM COALESCE(comment, ''::text))) >= 1) AND (length(TRIM(BOTH FROM COALESCE(comment, ''::text))) <= 3000))));

drop policy if exists showcase_comment_replies_public_read on public.showcase_comment_replies;
create policy showcase_comment_replies_public_read on public.showcase_comment_replies as permissive for select to anon, authenticated using ((is_active = true));

drop policy if exists showcase_comments_admin_all on public.showcase_comments;
create policy showcase_comments_admin_all on public.showcase_comments as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists showcase_comments_public_insert on public.showcase_comments;
create policy showcase_comments_public_insert on public.showcase_comments as permissive for insert to anon, authenticated with check (((is_active = true) AND ((length(TRIM(BOTH FROM COALESCE(comment, ''::text))) >= 1) AND (length(TRIM(BOTH FROM COALESCE(comment, ''::text))) <= 3000))));

drop policy if exists showcase_comments_public_read on public.showcase_comments;
create policy showcase_comments_public_read on public.showcase_comments as permissive for select to anon, authenticated using ((is_active = true));

drop policy if exists showcase_data_owner_all on public.showcase_data;
create policy showcase_data_owner_all on public.showcase_data as permissive for all to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists showcase_data_public_shared_read on public.showcase_data;
create policy showcase_data_public_shared_read on public.showcase_data as permissive for select to anon using (((is_active = true) AND vsbil_invoice_private.is_shared_profile(user_id)));

drop policy if exists showcase_item_details_owner_all on public.showcase_item_details;
create policy showcase_item_details_owner_all on public.showcase_item_details as permissive for all to authenticated using ((EXISTS ( SELECT 1
   FROM showcase_items s
  WHERE ((s.id = showcase_item_details.item_id) AND (vsbil_invoice_private.owns_legacy_user(s.user_id) OR vsbil_invoice_private.is_admin()))))) with check ((EXISTS ( SELECT 1
   FROM showcase_items s
  WHERE ((s.id = showcase_item_details.item_id) AND (vsbil_invoice_private.owns_legacy_user(s.user_id) OR vsbil_invoice_private.is_admin())))));

drop policy if exists showcase_item_details_public_read on public.showcase_item_details;
create policy showcase_item_details_public_read on public.showcase_item_details as permissive for select to anon using ((EXISTS ( SELECT 1
   FROM showcase_items s
  WHERE ((s.id = showcase_item_details.item_id) AND (s.is_active = true) AND vsbil_invoice_private.is_shared_profile(s.user_id)))));

drop policy if exists showcase_items_owner_all on public.showcase_items;
create policy showcase_items_owner_all on public.showcase_items as permissive for all to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists showcase_items_public_shared_read on public.showcase_items;
create policy showcase_items_public_shared_read on public.showcase_items as permissive for select to anon using (((is_active = true) AND vsbil_invoice_private.is_shared_profile(user_id)));

drop policy if exists showcase_likes_admin_all on public.showcase_likes;
create policy showcase_likes_admin_all on public.showcase_likes as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists showcase_likes_public_insert on public.showcase_likes;
create policy showcase_likes_public_insert on public.showcase_likes as permissive for insert to anon, authenticated with check ((is_active = true));

drop policy if exists showcase_likes_public_read on public.showcase_likes;
create policy showcase_likes_public_read on public.showcase_likes as permissive for select to anon, authenticated using ((is_active = true));

drop policy if exists showcase_ratings_admin_all on public.showcase_ratings;
create policy showcase_ratings_admin_all on public.showcase_ratings as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists showcase_ratings_public_insert on public.showcase_ratings;
create policy showcase_ratings_public_insert on public.showcase_ratings as permissive for insert to anon, authenticated with check (((is_active = true) AND ((rating >= 1) AND (rating <= 5)) AND vsbil_invoice_private.is_shared_profile(user_id)));

drop policy if exists showcase_ratings_public_read on public.showcase_ratings;
create policy showcase_ratings_public_read on public.showcase_ratings as permissive for select to anon, authenticated using ((is_active = true));

drop policy if exists support_knowledge_admin_all on public.support_knowledge;
create policy support_knowledge_admin_all on public.support_knowledge as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists support_knowledge_public_read on public.support_knowledge;
create policy support_knowledge_public_read on public.support_knowledge as permissive for select to anon, authenticated using (true);

drop policy if exists support_messages_owner_admin_select on public.support_messages;
create policy support_messages_owner_admin_select on public.support_messages as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM support_tickets t
  WHERE ((t.id = support_messages.ticket_id) AND (vsbil_invoice_private.owns_legacy_user(t.user_id) OR vsbil_invoice_private.is_admin())))));

drop policy if exists support_messages_owner_insert on public.support_messages;
create policy support_messages_owner_insert on public.support_messages as permissive for insert to authenticated with check ((EXISTS ( SELECT 1
   FROM support_tickets t
  WHERE ((t.id = support_messages.ticket_id) AND (vsbil_invoice_private.owns_legacy_user(t.user_id) OR vsbil_invoice_private.is_admin())))));

drop policy if exists support_tickets_owner_admin_select on public.support_tickets;
create policy support_tickets_owner_admin_select on public.support_tickets as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists support_tickets_owner_admin_update on public.support_tickets;
create policy support_tickets_owner_admin_update on public.support_tickets as permissive for update to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists support_tickets_owner_insert on public.support_tickets;
create policy support_tickets_owner_insert on public.support_tickets as permissive for insert to authenticated with check (vsbil_invoice_private.owns_legacy_user(user_id));

drop policy if exists system_status_history_admin_all on public.system_status_history;
create policy system_status_history_admin_all on public.system_status_history as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists system_status_history_public_read on public.system_status_history;
create policy system_status_history_public_read on public.system_status_history as permissive for select to anon, authenticated using (true);

drop policy if exists system_updates_admin_all on public.system_updates;
create policy system_updates_admin_all on public.system_updates as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists system_updates_public_read on public.system_updates;
create policy system_updates_public_read on public.system_updates as permissive for select to anon, authenticated using ((status = ANY (ARRAY['active'::text, 'published'::text])));

drop policy if exists ticket_messages_admin_all on public.ticket_messages;
create policy ticket_messages_admin_all on public.ticket_messages as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists ticket_messages_owner_insert on public.ticket_messages;
create policy ticket_messages_owner_insert on public.ticket_messages as permissive for insert to authenticated with check (((vsbil_invoice_private.owns_legacy_user(user_id) AND (COALESCE(is_internal, false) = false) AND (EXISTS ( SELECT 1
   FROM support_tickets t
  WHERE ((t.id = ticket_messages.ticket_id) AND vsbil_invoice_private.owns_legacy_user(t.user_id))))) OR vsbil_invoice_private.is_admin()));

drop policy if exists ticket_messages_owner_select on public.ticket_messages;
create policy ticket_messages_owner_select on public.ticket_messages as permissive for select to authenticated using (((EXISTS ( SELECT 1
   FROM support_tickets t
  WHERE ((t.id = ticket_messages.ticket_id) AND (vsbil_invoice_private.owns_legacy_user(t.user_id) OR vsbil_invoice_private.is_admin())))) AND ((COALESCE(is_internal, false) = false) OR vsbil_invoice_private.is_admin())));

drop policy if exists user_admin_all on public."user";
create policy user_admin_all on public."user" as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists user_achievements_owner_all on public.user_achievements;
create policy user_achievements_owner_all on public.user_achievements as permissive for all to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists user_admin_chat_admin_all on public.user_admin_chat;
create policy user_admin_chat_admin_all on public.user_admin_chat as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists user_admin_chat_participant_read on public.user_admin_chat;
create policy user_admin_chat_participant_read on public.user_admin_chat as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(sender_id) OR vsbil_invoice_private.owns_legacy_user(receiver_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists user_admin_chat_receiver_update on public.user_admin_chat;
create policy user_admin_chat_receiver_update on public.user_admin_chat as permissive for update to authenticated using ((vsbil_invoice_private.owns_legacy_user(receiver_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(receiver_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists user_admin_chat_sender_insert on public.user_admin_chat;
create policy user_admin_chat_sender_insert on public.user_admin_chat as permissive for insert to authenticated with check ((vsbil_invoice_private.owns_legacy_user(sender_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists user_issues_owner_admin_select on public.user_issues;
create policy user_issues_owner_admin_select on public.user_issues as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists user_issues_owner_admin_update on public.user_issues;
create policy user_issues_owner_admin_update on public.user_issues as permissive for update to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists user_issues_owner_insert on public.user_issues;
create policy user_issues_owner_insert on public.user_issues as permissive for insert to authenticated with check (vsbil_invoice_private.owns_legacy_user(user_id));

drop policy if exists user_locations_owner_all on public.user_locations;
create policy user_locations_owner_all on public.user_locations as permissive for all to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists user_migrations_admin_all on public.user_migrations;
create policy user_migrations_admin_all on public.user_migrations as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists user_migrations_owner_read on public.user_migrations;
create policy user_migrations_owner_read on public.user_migrations as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists user_profiles_owner_read_write on public.user_profiles;
create policy user_profiles_owner_read_write on public.user_profiles as permissive for all to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin())) with check ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists user_profiles_public_shared_read on public.user_profiles;
create policy user_profiles_public_shared_read on public.user_profiles as permissive for select to anon using (vsbil_invoice_private.is_shared_profile(user_id));

drop policy if exists user_subscriptions_admin_all on public.user_subscriptions;
create policy user_subscriptions_admin_all on public.user_subscriptions as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists user_subscriptions_owner_read on public.user_subscriptions;
create policy user_subscriptions_owner_read on public.user_subscriptions as permissive for select to authenticated using ((vsbil_invoice_private.owns_legacy_user(user_id) OR vsbil_invoice_private.is_admin()));

drop policy if exists users_auth_insert_self on public.users;
create policy users_auth_insert_self on public.users as permissive for insert to authenticated with check ((auth_user_id = ( SELECT auth.uid() AS uid)));

drop policy if exists users_auth_select_self_or_admin on public.users;
create policy users_auth_select_self_or_admin on public.users as permissive for select to authenticated using (((auth_user_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists users_auth_update_self on public.users;
create policy users_auth_update_self on public.users as permissive for update to authenticated using ((auth_user_id = ( SELECT auth.uid() AS uid))) with check ((auth_user_id = ( SELECT auth.uid() AS uid)));

drop policy if exists users_public_shared_profile_read on public.users;
create policy users_public_shared_profile_read on public.users as permissive for select to anon using (((share_approved = true) AND (COALESCE(is_deleted, false) = false)));

drop policy if exists "analytics owner access" on public.vsbil_analytics_events;
create policy "analytics owner access" on public.vsbil_analytics_events as permissive for all to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin())) with check (((owner_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists "admin self read" on public.vsbil_app_admins;
create policy "admin self read" on public.vsbil_app_admins as permissive for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists "cookie consent owner access" on public.vsbil_cookie_consents;
create policy "cookie consent owner access" on public.vsbil_cookie_consents as permissive for all to authenticated using ((user_id = ( SELECT auth.uid() AS uid))) with check ((user_id = ( SELECT auth.uid() AS uid)));

drop policy if exists "help admin manage" on public.vsbil_help_articles;
create policy "help admin manage" on public.vsbil_help_articles as permissive for all to authenticated using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());

drop policy if exists "help published read" on public.vsbil_help_articles;
create policy "help published read" on public.vsbil_help_articles as permissive for select to anon, authenticated using ((published OR vsbil_invoice_private.is_admin()));

drop policy if exists "invoice owner access" on public.vsbil_invoices;
create policy "invoice owner access" on public.vsbil_invoices as permissive for all to authenticated using ((owner_id = ( SELECT auth.uid() AS uid))) with check ((owner_id = ( SELECT auth.uid() AS uid)));

drop policy if exists "portfolio comments owner moderate" on public.vsbil_portfolio_comments;
create policy "portfolio comments owner moderate" on public.vsbil_portfolio_comments as permissive for update to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin())) with check (((owner_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists "portfolio comments visible" on public.vsbil_portfolio_comments;
create policy "portfolio comments visible" on public.vsbil_portfolio_comments as permissive for select to anon, authenticated using ((approved OR (owner_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists "portfolio profile owner write" on public.vsbil_portfolio_profiles;
create policy "portfolio profile owner write" on public.vsbil_portfolio_profiles as permissive for all to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin())) with check (((user_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists "portfolio profile public read" on public.vsbil_portfolio_profiles;
create policy "portfolio profile public read" on public.vsbil_portfolio_profiles as permissive for select to anon, authenticated using ((published OR (user_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists "portfolio project owner write" on public.vsbil_portfolio_projects;
create policy "portfolio project owner write" on public.vsbil_portfolio_projects as permissive for all to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin())) with check (((owner_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists "portfolio project public read" on public.vsbil_portfolio_projects;
create policy "portfolio project public read" on public.vsbil_portfolio_projects as permissive for select to anon, authenticated using (((published AND (EXISTS ( SELECT 1
   FROM vsbil_portfolio_profiles p
  WHERE ((p.user_id = vsbil_portfolio_projects.owner_id) AND p.published)))) OR (owner_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists "support conversation create" on public.vsbil_support_conversations;
create policy "support conversation create" on public.vsbil_support_conversations as permissive for insert to authenticated with check ((user_id = ( SELECT auth.uid() AS uid)));

drop policy if exists "support conversation owner update" on public.vsbil_support_conversations;
create policy "support conversation owner update" on public.vsbil_support_conversations as permissive for update to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin())) with check (((user_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists "support conversations access" on public.vsbil_support_conversations;
create policy "support conversations access" on public.vsbil_support_conversations as permissive for select to authenticated using (((user_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin()));

drop policy if exists "support messages access" on public.vsbil_support_messages;
create policy "support messages access" on public.vsbil_support_messages as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM vsbil_support_conversations c
  WHERE ((c.id = vsbil_support_messages.conversation_id) AND ((c.user_id = ( SELECT auth.uid() AS uid)) OR vsbil_invoice_private.is_admin())))));

