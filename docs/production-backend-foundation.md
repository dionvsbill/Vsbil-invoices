# Vsbil Invoice — production backend and database security

## What is implemented

- Supabase Auth is now required for private invoice operations.
- The app resolves the Auth user to public.users through users.auth_user_id; invoice foreign keys continue using the existing profile UUID.
- The browser client no longer deletes its persisted Auth session during page startup.
- New Auth signups create the matching public.users profile through a server-side Auth trigger, including email-confirmation signups with no browser session.
- Approved shared invoices remain viewable by anonymous and authenticated visitors. Anonymous access to users and user_profiles is limited to approved display/profile columns; password hashes and reset/verification tokens are not granted.
- Owner policies cover invoices and invoice items; profile ownership policies cover portfolio, profile, location, notification, subscription, migration, and related records.
- Admin-only policies protect administration, configuration, moderation, and system-management records.
- Published help/FAQ/knowledge content and approved showcase/shared content retain their public-read paths.

## Database RLS rollout

RLS is enabled on all 67 public base tables in the connected Supabase project. The migration history includes:

- 20261219163426_secure_legacy_invoice_rls
- 20261219163530_harden_remaining_legacy_rls
- 20261219163614_tighten_legacy_rls_write_paths
- 20261219163632_create_auth_linked_user_profiles
- 20261219163710_fix_public_share_rls_helpers
- 20261219163952_allow_authenticated_public_invoice_shares

The rollout preserves existing invoice rows and invoice-item rows. It does not bulk-rewrite owner IDs or delete legacy profiles.

### Identity coverage discovered

At rollout time, 30 profile rows existed. Only 9 had a valid auth_user_id mapping; 21 profiles were not linked and those profiles owned 244 invoices. Those rows remain in the database, but their owners cannot access private invoice data until their profiles are linked to the correct Supabase Auth users. No email-only auto-linking was performed because it could attach an account to the wrong person.

### RLS verification performed

- Confirmed all 67 public base tables have RLS enabled.
- Simulated an authenticated linked owner: their 19 existing invoices were visible.
- Simulated invoice and invoice-item INSERTs as that owner in one transaction; both passed the policy checks and were rolled back, leaving no test rows in production.
- Simulated a different authenticated user; the first user's invoices were not visible.
- Anonymous access returned only approved shared invoices/items.
- Anonymous access to users.password_hash was denied.
- Verified the Auth profile-creation trigger exists.

These are SQL-level policy checks, not a full browser end-to-end test with real customer accounts.

## Operational items still required

1. Link the 21 remaining legacy profiles to the correct Auth identities before those account holders need private invoice access. Do not match by email automatically without confirming uniqueness and ownership.
2. Provision the first administrator in vsbil_app_admins. The table is currently empty, so admin-only screens remain unavailable until a verified Auth account is bootstrapped. Set INITIAL_ADMIN_EMAIL to the exact administrator Auth email in Edge Function secrets, sign in, run the one-time bootstrap, then remove the secret.
3. Configure GEMINI_API_KEY and GROQ_API_KEY, deploy the support-assistant Edge Function, and test a real AI response, handoff, and admin reply before calling AI support live.
4. The legacy orders and singular user tables are now admin-only because their identity relationship is separate from the invoice profile/Auth bridge. If a customer-facing order/bundle flow still uses them, it needs its own verified ownership mapping before customer access is re-enabled.

## Important notes

- No invoice or invoice-item records were deleted or re-owned by this rollout.
- Legacy users without a Supabase Auth session are intentionally denied private invoice operations.
- The SQL migrations are committed on the feature branch and the pull request remains a draft; the live database RLS changes have already been applied and verified at SQL level.
- The AI-support Edge Function is not yet deployed, and provider secrets are not configured by this change.
