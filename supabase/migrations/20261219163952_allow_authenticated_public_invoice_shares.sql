-- Shared invoice URLs are public only after explicit invoice approval.
-- Expose only the owner's display fields already granted to anon, not credentials.
create or replace function vsbil_invoice_private.is_public_invoice_owner(p_profile_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists(
    select 1 from public.users u join public.invoices i on i.user_id=u.id
    where u.id=p_profile_id and coalesce(u.is_deleted,false)=false
      and i.share_approved=true and coalesce(i.is_deleted,false)=false
  );
$$;
revoke all on function vsbil_invoice_private.is_public_invoice_owner(uuid) from public;
grant execute on function vsbil_invoice_private.is_public_invoice_owner(uuid) to anon,authenticated;

drop policy if exists users_public_shared_profile_read on public.users;
create policy users_public_shared_profile_read on public.users for select to anon,authenticated
using ((share_approved=true and coalesce(is_deleted,false)=false) or vsbil_invoice_private.is_public_invoice_owner(id));

drop policy if exists invoices_public_approved_read on public.invoices;
create policy invoices_public_approved_read on public.invoices for select to anon,authenticated
using (share_approved=true and coalesce(is_deleted,false)=false);

drop policy if exists invoice_items_public_approved_read on public.invoice_items;
create policy invoice_items_public_approved_read on public.invoice_items for select to anon,authenticated
using (exists(select 1 from public.invoices i where i.id=invoice_items.invoice_id and i.share_approved=true and coalesce(i.is_deleted,false)=false));

drop policy if exists user_profiles_public_shared_read on public.user_profiles;
create policy user_profiles_public_shared_read on public.user_profiles for select to anon,authenticated
using (vsbil_invoice_private.is_shared_profile(user_id));

drop policy if exists showcase_data_public_shared_read on public.showcase_data;
create policy showcase_data_public_shared_read on public.showcase_data for select to anon,authenticated
using (is_active=true and vsbil_invoice_private.is_shared_profile(user_id));

drop policy if exists showcase_items_public_shared_read on public.showcase_items;
create policy showcase_items_public_shared_read on public.showcase_items for select to anon,authenticated
using (is_active=true and vsbil_invoice_private.is_shared_profile(user_id));

drop policy if exists showcase_item_details_public_read on public.showcase_item_details;
create policy showcase_item_details_public_read on public.showcase_item_details for select to anon,authenticated
using (exists(select 1 from public.showcase_items s where s.id=showcase_item_details.item_id and s.is_active=true and vsbil_invoice_private.is_shared_profile(s.user_id)));
