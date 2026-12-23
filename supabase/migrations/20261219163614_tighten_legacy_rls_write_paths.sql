-- Keep users from changing their own moderation or privilege flags.
revoke insert, update on public.users from authenticated;
grant insert (auth_user_id,email,full_name,username,phone,logo_url,created_at,updated_at,signup_method)
on public.users to authenticated;
grant update (username,full_name,logo_url,primary_color,accent_color,text_color,letterhead,terms,
about_me,bio,title,skills,experience_years,client_count,experience_start_date,email,website,
social_links,business_hours,location_data,phone,share_approved,furniture,updated_at)
on public.users to authenticated;

drop policy if exists ban_lift_requests_owner_select_insert on public.ban_lift_requests;
drop policy if exists ban_lift_requests_owner_select on public.ban_lift_requests;
create policy ban_lift_requests_owner_select on public.ban_lift_requests for select to authenticated
using (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin());
drop policy if exists ban_lift_requests_owner_insert on public.ban_lift_requests;
create policy ban_lift_requests_owner_insert on public.ban_lift_requests for insert to authenticated
with check (vsbil_invoice_private.owns_legacy_user(user_id));

drop policy if exists password_reset_requests_owner_select_insert on public.password_reset_requests;
drop policy if exists password_reset_requests_owner_select on public.password_reset_requests;
create policy password_reset_requests_owner_select on public.password_reset_requests for select to authenticated
using (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin());
drop policy if exists password_reset_requests_owner_insert on public.password_reset_requests;
create policy password_reset_requests_owner_insert on public.password_reset_requests for insert to authenticated
with check (vsbil_invoice_private.owns_legacy_user(user_id));

drop policy if exists showcase_ratings_owner_admin on public.showcase_ratings;
drop policy if exists showcase_ratings_admin_all on public.showcase_ratings;
create policy showcase_ratings_admin_all on public.showcase_ratings for all to authenticated
using (vsbil_invoice_private.is_admin()) with check (vsbil_invoice_private.is_admin());
