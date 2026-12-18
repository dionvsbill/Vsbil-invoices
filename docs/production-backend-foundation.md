# Vsbil Invoice — production backend foundation

## What this release adds

- A Supabase Edge Function named `support-assistant` that authenticates every caller with their Supabase Auth access token.
- Real AI-first support: Gemini is tried first; Groq is the fallback. If neither provider is configured or both fail, the conversation is not given a fabricated answer — it is placed in the human-support queue.
- Persistent conversations and messages in `vsbil_support_conversations` and `vsbil_support_messages`, including a premium-support marker.
- Published help articles are retrieved as context for the AI assistant.
- Human handoff, admin replies, resolution, per-conversation message history, Realtime updates, and a dedicated admin inbox.
- The support page now uses the Edge Function instead of its old hard-coded keyword replies and simulated AI timeout.

## Required Supabase Edge Function secrets

Set these in Supabase Dashboard → Edge Functions → Secrets. Do not place them in browser JavaScript or commit them to GitHub:

- `GEMINI_API_KEY` — primary AI provider.
- `GROQ_API_KEY` — fallback AI provider.
- `INITIAL_ADMIN_EMAIL` — exact email address of the first administrator's Supabase Auth account; used only for the one-time bootstrap action.

Optional model overrides:

- `GEMINI_MODEL` (default `gemini-2.5-flash-lite`)
- `GROQ_MODEL` (default `openai/gpt-oss-20b`)

Supabase supplies the project URL and server secret/service-role key to Edge Functions. The function never sends a server key to the browser.

## First administrator activation

1. Create or identify the administrator's Supabase Auth account and verify its email.
2. Set `INITIAL_ADMIN_EMAIL` to that exact email in Edge Function secrets.
3. Sign in to the app with that account.
4. Call the function action `bootstrap_admin` (the admin bootstrap UI can be added to the inbox if needed) to add that Auth user to `vsbil_app_admins` as `superadmin`.
5. Remove `INITIAL_ADMIN_EMAIL` after the first successful bootstrap.

The legacy `admin_users` records are not automatically trusted as Auth identities: inspection found they are not linked to Supabase Auth users. Do not copy their role or PIN into a browser authorization check.

## Database migration

Apply `supabase/migrations/20261218000100_ai_first_support.sql` after reviewing it. It tightens only the new `vsbil_*` support tables and adds indexes/Realtime publication. It deliberately does not blanket-enable RLS on legacy application tables.

## Important security work still required before production cutover

The existing project has 47 public legacy tables with RLS disabled, including `users`, `invoices`, `invoice_items`, admin records, and messaging tables. The `users` table contains password/reset-token fields. This is a critical exposure. Do not apply a blanket RLS toggle: the old app uses a mixed legacy profile ID and Supabase Auth ID model, and enabling RLS without table-specific policies can lock out real users or admins.

Before calling the whole app production-secure, map each legacy profile to `auth.users.id`, replace browser-trusted admin flags with server-verified roles, add owner/admin policies table by table, remove public access to credential/reset columns, migrate invoice ownership safely, and test with existing customer/admin accounts.

## Validation status

The source includes an automated Deno type-check workflow. A real provider response, end-to-end Realtime session, and human admin handoff still require configured provider keys and a verified administrator account. Do not advertise AI support as live until those are configured and tested.
