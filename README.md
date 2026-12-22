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
