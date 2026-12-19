-- Secure the legacy invoice tables using the migrated Supabase Auth identity.
-- Legacy profile IDs remain the foreign-key owner IDs; auth_user_id bridges them to auth.uid().

create or replace function vsbil_invoice_private.owns_legacy_user(p_legacy_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and exists (
       select 1
       from public.users u
       where u.id = p_legacy_user_id
         and u.auth_user_id = (select auth.uid())
         and coalesce(u.is_deleted, false) = false
     );
$$;

revoke all on function vsbil_invoice_private.owns_legacy_user(uuid) from public;
grant execute on function vsbil_invoice_private.owns_legacy_user(uuid) to authenticated;

-- Profiles: remove the old anonymous read/insert policies that exposed password and reset-token columns.
alter table public.users enable row level security;
drop policy if exists "Anyone can insert users" on public.users;
drop policy if exists "Enable insert for all users" on public.users;
drop policy if exists "Users can read own profile" on public.users;
drop policy if exists "Users can update own profile" on public.users;
drop policy if exists users_auth_select_self_or_admin on public.users;
drop policy if exists users_public_shared_profile_read on public.users;
drop policy if exists users_auth_insert_self on public.users;
drop policy if exists users_auth_update_self on public.users;

create policy users_auth_select_self_or_admin
on public.users for select to authenticated
using (auth_user_id = (select auth.uid()) or vsbil_invoice_private.is_admin());

create policy users_public_shared_profile_read
on public.users for select to anon
using (share_approved = true and coalesce(is_deleted, false) = false);

create policy users_auth_insert_self
on public.users for insert to authenticated
with check (auth_user_id = (select auth.uid()));

create policy users_auth_update_self
on public.users for update to authenticated
using (auth_user_id = (select auth.uid()))
with check (auth_user_id = (select auth.uid()));

-- Anonymous shared-card pages may read only display/contact fields, never credentials or reset tokens.
revoke select on public.users from anon;
grant select (
  id, username, full_name, is_verified, logo_url, primary_color, accent_color,
  text_color, letterhead, is_deleted, is_banned, share_approved, phone, terms,
  about_me, bio, title, skills, experience_years, client_count,
  experience_start_date, email, website, social_links, business_hours,
  location_data, furniture
) on public.users to anon;

-- Invoice records: ownership is checked against the Auth-linked legacy profile.
alter table public.invoices enable row level security;
drop policy if exists invoices_owner_or_admin_select on public.invoices;
drop policy if exists invoices_owner_or_admin_insert on public.invoices;
drop policy if exists invoices_owner_or_admin_update on public.invoices;
drop policy if exists invoices_owner_or_admin_delete on public.invoices;
drop policy if exists invoices_public_approved_read on public.invoices;

create policy invoices_owner_or_admin_select
on public.invoices for select to authenticated
using (
  vsbil_invoice_private.owns_legacy_user(user_id)
  or vsbil_invoice_private.owns_legacy_user(shared_user_id)
  or vsbil_invoice_private.is_admin()
);

create policy invoices_owner_or_admin_insert
on public.invoices for insert to authenticated
with check (
  vsbil_invoice_private.owns_legacy_user(user_id)
  or vsbil_invoice_private.is_admin()
);

create policy invoices_owner_or_admin_update
on public.invoices for update to authenticated
using (
  vsbil_invoice_private.owns_legacy_user(user_id)
  or vsbil_invoice_private.is_admin()
)
with check (
  vsbil_invoice_private.owns_legacy_user(user_id)
  or vsbil_invoice_private.is_admin()
);

create policy invoices_owner_or_admin_delete
on public.invoices for delete to authenticated
using (
  vsbil_invoice_private.owns_legacy_user(user_id)
  or vsbil_invoice_private.is_admin()
);

create policy invoices_public_approved_read
on public.invoices for select to anon
using (share_approved = true and coalesce(is_deleted, false) = false);

-- Items inherit the access decision from their parent invoice.
alter table public.invoice_items enable row level security;
drop policy if exists invoice_items_owner_or_admin_select on public.invoice_items;
drop policy if exists invoice_items_owner_or_admin_insert on public.invoice_items;
drop policy if exists invoice_items_owner_or_admin_update on public.invoice_items;
drop policy if exists invoice_items_owner_or_admin_delete on public.invoice_items;
drop policy if exists invoice_items_public_approved_read on public.invoice_items;

create policy invoice_items_owner_or_admin_select
on public.invoice_items for select to authenticated
using (
  exists (
    select 1 from public.invoices i
    where i.id = invoice_items.invoice_id
      and (
        vsbil_invoice_private.owns_legacy_user(i.user_id)
        or vsbil_invoice_private.owns_legacy_user(i.shared_user_id)
        or vsbil_invoice_private.is_admin()
      )
  )
);

create policy invoice_items_owner_or_admin_insert
on public.invoice_items for insert to authenticated
with check (
  exists (
    select 1 from public.invoices i
    where i.id = invoice_items.invoice_id
      and (
        vsbil_invoice_private.owns_legacy_user(i.user_id)
        or vsbil_invoice_private.is_admin()
      )
  )
);

create policy invoice_items_owner_or_admin_update
on public.invoice_items for update to authenticated
using (
  exists (
    select 1 from public.invoices i
    where i.id = invoice_items.invoice_id
      and (
        vsbil_invoice_private.owns_legacy_user(i.user_id)
        or vsbil_invoice_private.is_admin()
      )
  )
)
with check (
  exists (
    select 1 from public.invoices i
    where i.id = invoice_items.invoice_id
      and (
        vsbil_invoice_private.owns_legacy_user(i.user_id)
        or vsbil_invoice_private.is_admin()
      )
  )
);

create policy invoice_items_owner_or_admin_delete
on public.invoice_items for delete to authenticated
using (
  exists (
    select 1 from public.invoices i
    where i.id = invoice_items.invoice_id
      and (
        vsbil_invoice_private.owns_legacy_user(i.user_id)
        or vsbil_invoice_private.is_admin()
      )
  )
);

create policy invoice_items_public_approved_read
on public.invoice_items for select to anon
using (
  exists (
    select 1 from public.invoices i
    where i.id = invoice_items.invoice_id
      and i.share_approved = true
      and coalesce(i.is_deleted, false) = false
  )
);

-- Portfolio profile details: public read is permitted only when the owner approved sharing.
alter table public.user_profiles enable row level security;
drop policy if exists user_profiles_owner_read_write on public.user_profiles;
drop policy if exists user_profiles_public_shared_read on public.user_profiles;

create policy user_profiles_owner_read_write
on public.user_profiles for all to authenticated
using (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin())
with check (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin());

create policy user_profiles_public_shared_read
on public.user_profiles for select to anon
using (
  exists (
    select 1 from public.users u
    where u.id = user_profiles.user_id
      and u.share_approved = true
      and coalesce(u.is_deleted, false) = false
  )
);

revoke select on public.user_profiles from anon;
grant select (
  id, user_id, awards, certifications, education, portfolio_url,
  website, social_links, bio, profile_picture, company_name,
  company_logo, title
) on public.user_profiles to anon;

-- Showcase content is public only for profiles whose owner approved sharing.
alter table public.showcase_data enable row level security;
drop policy if exists showcase_data_owner_all on public.showcase_data;
drop policy if exists showcase_data_public_shared_read on public.showcase_data;
create policy showcase_data_owner_all
on public.showcase_data for all to authenticated
using (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin())
with check (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin());
create policy showcase_data_public_shared_read
on public.showcase_data for select to anon
using (
  is_active = true and exists (
    select 1 from public.users u
    where u.id = showcase_data.user_id
      and u.share_approved = true
      and coalesce(u.is_deleted, false) = false
  )
);

alter table public.showcase_items enable row level security;
drop policy if exists showcase_items_owner_all on public.showcase_items;
drop policy if exists showcase_items_public_shared_read on public.showcase_items;
create policy showcase_items_owner_all
on public.showcase_items for all to authenticated
using (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin())
with check (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin());
create policy showcase_items_public_shared_read
on public.showcase_items for select to anon
using (
  is_active = true and exists (
    select 1 from public.users u
    where u.id = showcase_items.user_id
      and u.share_approved = true
      and coalesce(u.is_deleted, false) = false
  )
);

-- Private per-user data.
alter table public.user_achievements enable row level security;
drop policy if exists user_achievements_owner_all on public.user_achievements;
create policy user_achievements_owner_all on public.user_achievements for all to authenticated
using (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin())
with check (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin());

alter table public.user_locations enable row level security;
drop policy if exists user_locations_owner_all on public.user_locations;
create policy user_locations_owner_all on public.user_locations for all to authenticated
using (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin())
with check (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin());

alter table public.user_subscriptions enable row level security;
drop policy if exists user_subscriptions_owner_read on public.user_subscriptions;
drop policy if exists user_subscriptions_admin_all on public.user_subscriptions;
create policy user_subscriptions_owner_read on public.user_subscriptions for select to authenticated
using (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin());
create policy user_subscriptions_admin_all on public.user_subscriptions for all to authenticated
using (vsbil_invoice_private.is_admin())
with check (vsbil_invoice_private.is_admin());

alter table public.notifications enable row level security;
drop policy if exists notifications_owner_all on public.notifications;
create policy notifications_owner_all on public.notifications for all to authenticated
using (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin())
with check (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin());

alter table public.user_migrations enable row level security;
drop policy if exists user_migrations_owner_read on public.user_migrations;
drop policy if exists user_migrations_admin_all on public.user_migrations;
create policy user_migrations_owner_read on public.user_migrations for select to authenticated
using (vsbil_invoice_private.owns_legacy_user(user_id) or vsbil_invoice_private.is_admin());
create policy user_migrations_admin_all on public.user_migrations for all to authenticated
using (vsbil_invoice_private.is_admin())
with check (vsbil_invoice_private.is_admin());

-- Customer support requests on an explicitly shared invoice can be submitted without an account.
alter table public.invoice_support_requests enable row level security;
drop policy if exists invoice_support_public_create_for_shared_invoice on public.invoice_support_requests;
drop policy if exists invoice_support_admin_read on public.invoice_support_requests;
drop policy if exists invoice_support_admin_update on public.invoice_support_requests;
create policy invoice_support_public_create_for_shared_invoice
on public.invoice_support_requests for insert to anon, authenticated
with check (
  length(trim(coalesce(message, ''))) between 1 and 4000
  and exists (
    select 1 from public.invoices i
    where i.id::text = invoice_support_requests.invoice_id
      and i.share_approved = true
      and coalesce(i.is_deleted, false) = false
  )
);
create policy invoice_support_admin_read
on public.invoice_support_requests for select to authenticated
using (vsbil_invoice_private.is_admin());
create policy invoice_support_admin_update
on public.invoice_support_requests for update to authenticated
using (vsbil_invoice_private.is_admin())
with check (vsbil_invoice_private.is_admin());

-- Keep the admin role table itself restricted to the server-side bootstrap/admin path.
alter table public.vsbil_app_admins enable row level security;
