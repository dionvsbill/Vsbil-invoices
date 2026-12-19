-- Public shared-card policies use a private SECURITY DEFINER lookup so anonymous
-- visitors do not need table-level access to the private users table.
create or replace function vsbil_invoice_private.is_shared_profile(p_profile_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists(select 1 from public.users u where u.id=p_profile_id
    and u.share_approved=true and coalesce(u.is_deleted,false)=false);
$$;
revoke all on function vsbil_invoice_private.is_shared_profile(uuid) from public;
grant execute on function vsbil_invoice_private.is_shared_profile(uuid) to anon,authenticated;

drop policy if exists user_profiles_public_shared_read on public.user_profiles;
create policy user_profiles_public_shared_read on public.user_profiles for select to anon
using (vsbil_invoice_private.is_shared_profile(user_id));
drop policy if exists showcase_data_public_shared_read on public.showcase_data;
create policy showcase_data_public_shared_read on public.showcase_data for select to anon
using (is_active=true and vsbil_invoice_private.is_shared_profile(user_id));
drop policy if exists showcase_items_public_shared_read on public.showcase_items;
create policy showcase_items_public_shared_read on public.showcase_items for select to anon
using (is_active=true and vsbil_invoice_private.is_shared_profile(user_id));
drop policy if exists showcase_item_details_public_read on public.showcase_item_details;
create policy showcase_item_details_public_read on public.showcase_item_details for select to anon
using (exists(select 1 from public.showcase_items s where s.id=showcase_item_details.item_id
  and s.is_active=true and vsbil_invoice_private.is_shared_profile(s.user_id)));
drop policy if exists showcase_ratings_public_insert on public.showcase_ratings;
create policy showcase_ratings_public_insert on public.showcase_ratings for insert to anon,authenticated
with check (is_active=true and rating between 1 and 5 and vsbil_invoice_private.is_shared_profile(user_id));
