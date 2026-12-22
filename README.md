# Vsbil Invoice

The existing Vsbil web application is served by Netlify. Its data, identity, authorization, files, and realtime services remain on the existing Supabase project. This repository adds a Render-hosted backend gateway so the browser reaches the Supabase API through the Vsbil backend domain.

## Architecture

- **Frontend:** Netlify static site.
- **Backend gateway:** Node.js 22 service on Render.
- **Database and identity:** Existing Supabase project `tkfuzbbomhzbkkxktwjx` (project name: `invoices`).
- **Authorization:** Supabase Auth JWTs and existing PostgreSQL Row Level Security policies.
- **Files and realtime:** Supabase Storage and Realtime, proxied through the gateway.
- **AI support:** Supabase Edge Functions; provider credentials must be configured as Supabase Function secrets, never in browser code.

The gateway does not use a service-role key. It forwards the browser's publishable/anon API key and signed-in user's JWT to Supabase, where RLS continues to enforce ownership and permissions. Do not add a service-role or secret key to frontend code.

## Render deployment

Create a Node Web Service from this repository and branch `feat/render-backend-gateway`.

- Runtime: Node
- Build command: `npm ci --omit=dev`
- Start command: `npm start`
- Health check: `/healthz`
- Region: Frankfurt
- Plan: Free for initial live testing

Required environment variables:

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | `https://tkfuzbbomhzbkkxktwjx.supabase.co` |
| `ALLOWED_ORIGINS` | `https://vsbil.netlify.app` |
| `RATE_LIMIT_PER_MINUTE` | `300` |
| `NODE_VERSION` | `22` |

No database password, service-role key, Gemini key, or Groq key is required by this gateway.

## Routes

- `/healthz` — Render health check.
- `/rest/v1/*` — PostgREST API.
- `/auth/v1/*` — Supabase Auth.
- `/storage/v1/*` — Supabase Storage.
- `/functions/v1/*` — Supabase Edge Functions.
- `/realtime/v1/*` — Supabase Realtime WebSocket.
- `/graphql/v1/*` — Supabase GraphQL.

Unknown paths are rejected. CORS is restricted to the configured origins. API requests are streamed and not stored on the Render filesystem.

## Frontend cutover

The Render gateway is deployed at `https://vsbil-backend.onrender.com`. The `js/supabase.js` client base URL has been updated on this branch to use that gateway while retaining the existing public anon key. The currently published Netlify deploy is a manual deploy with no Git branch attached, so it still needs a fresh publish of this branch's frontend file before browser traffic will use the gateway. Keep the Supabase redirect URLs configured for `https://vsbil.netlify.app`.

## AI support provider keys

The `support-assistant` Edge Function is deployed to the active Supabase project. To enable the requested Gemini-primary / Groq-fallback responses, add these two secrets in [Supabase Edge Function Secrets](https://supabase.com/dashboard/project/tkfuzbbomhzbkkxktwjx/functions/secrets):

- `GEMINI_API_KEY`
- `GROQ_API_KEY`

Do not put either key in GitHub, Netlify browser variables, or frontend JavaScript. Supabase makes Edge Function secrets available to the deployed function immediately; a function redeploy is not required after adding them. If both provider keys are missing or unavailable, the function sends the conversation to the human-support queue rather than losing the user's message.

## Important free-plan limitation

Render Free services sleep after inactivity, have no persistent local disk, and can have a cold start. Supabase remains the durable data store. Free is suitable for initial validation, but it is not a dependable always-on production tier for customers. Upgrade the Render service before relying on it for time-critical customer operations.

## Local checks

- `npm ci`
- `npm run check`
- Start with `SUPABASE_URL` and `ALLOWED_ORIGINS` configured, then request `/healthz`.


## Secure legacy account upgrade

Legacy accounts are no longer authenticated by browser-side password comparisons or a cached `activeUser` value. Use `/migrate-account.html` to upgrade one account at a time:

1. The user enters their existing username or phone, old password, and an email address they control.
2. The `legacy-account-migration` Supabase Edge Function verifies the old credential server-side, enforces the existing failed-attempt lockout, and sends an email invitation.
3. The existing `public.users.id` is linked to the invited Supabase Auth user. Existing invoices retain their original `user_id`; no invoice rows are rewritten.
4. The Auth signup trigger recognizes this server-initiated legacy invitation and skips creating a duplicate profile; the existing profile ID remains the invoice owner. The user follows the invitation, chooses a new password, and the callback clears the old legacy password value.
5. Private invoice pages require a real Supabase Auth session and an auth-linked profile. RLS remains enabled; do not add anonymous invoice-write policies.

The migration function uses the Supabase server-side `SUPABASE_SERVICE_ROLE_KEY` only inside the Edge Function. It is never placed in Netlify or browser code. The old browser-side bulk migration script is disabled because its synthetic email and fallback-password behavior was unsafe.

For production invitation delivery, configure a custom SMTP provider and ensure `https://vsbil.netlify.app/auth/callback.html` is included in Supabase Auth redirect URLs. Users who cannot receive the invitation should contact support; do not manually link accounts by email.

## Invoice import and API integrations

The active dashboard entry point is `js/apps.js`. New Invoice opens a choice dialog for manual entry, CSV import or PDF import. CSV files are parsed locally; text-based PDFs are read with PDF.js in the browser. Imported rows are inserted into the existing editable invoice form and must be reviewed before saving. Image-only/scanned PDFs may not contain selectable text and should be converted to text/CSV or entered manually.

Invoice line quantities remain numeric for calculations, with the display unit stored separately in `invoice_items.qty_unit` (for example `7 Lengths`, `25 Pieces`, or `3 doubles`). The additive migration is `20261222220000_add_invoice_item_quantity_unit.sql`; existing rows receive an empty unit by default.

The Contact page writes submissions to the protected `contact_submissions` table with optional phone and newsletter preference fields; it no longer simulates a successful submission. The additive migration is `20261222221500_extend_contact_submission_fields.sql`.

API documentation is published at `/api.html`, with an OpenAPI 3.1 specification at `/openapi.yaml`. The production API base is `https://vsbil-backend.onrender.com`. Integrations authenticate as the Vsbil user with Supabase Auth access tokens and remain subject to Row Level Security. The public publishable/anon key is not a secret; never expose a service-role key. Browser integrations from other domains require their exact origin to be added to Render's `ALLOWED_ORIGINS`.
