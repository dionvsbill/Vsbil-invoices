# Vsbil Invoice

Vsbil helps individuals and businesses create professional invoices, manage customers, track payments, and present their work through a shareable portfolio.

## What you can do with Vsbil

- Create, edit, download, and share branded invoices.
- Add invoice items manually or import supported CSV and PDF documents.
- Organize customers, invoice records, and payment information.
- Review business activity through dashboard statistics and reports.
- Build a professional profile and showcase projects, skills, achievements, and experience.
- Share a public portfolio and let visitors explore projects, view media, leave feedback, and contact you.
- Customize your profile and portfolio presentation.
- Get help through the Help Centre and AI-assisted customer support, with human support available when needed.
- Manage account preferences and privacy choices.

## Getting started

1. Create an account or sign in.
2. Complete your business and profile details.
3. Set your experience level and portfolio information.
4. Create your first invoice or add projects to your showcase.
5. Use the dashboard to manage activity and share your work.

## Help and support

Visit the Help Centre or Support page from the app to find guidance and contact the Vsbil support team.

## Privacy and account choices

Vsbil provides Privacy, Terms of Service, and Cookie Policy pages. Visitors can review and change their cookie preferences at any time using the cookie settings controls shown in the app.

---

Vsbil Invoice — professional invoicing, business management, and portfolio presentation in one place.


## AI provider fallback configuration

The Supabase Edge Functions `invoice-assistant` and `support-assistant` try providers in this order:

1. Google Gemini (`GEMINI_API_KEY`, optional `GEMINI_MODEL`)
2. Groq (`GROQ_API_KEY`, optional `GROQ_MODEL`)
3. OpenRouter (`OPENROUTER_API_KEY`, optional `OPENROUTER_MODEL`; defaults to `openrouter/free`)
4. Cloudflare Workers AI (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, optional `CLOUDFLARE_MODEL`; defaults to `@cf/meta/llama-3.1-8b-instruct`)

Add provider credentials only as Supabase Edge Function secrets (Supabase Dashboard → Edge Functions → Secrets). Never put API keys in frontend files, GitHub source, or client-side environment variables. OpenRouter's free models have strict request quotas; Cloudflare Workers AI has a daily free Neuron allowance, so neither should be treated as unlimited production capacity. If all providers fail, invoice AI returns a temporary-unavailable response and support safely hands the conversation to the human support queue.


## Contact form email notifications

The public Contact page stores each message in `public.contact_submissions` and calls the protected Supabase Edge Function `contact-notification`. The function is deployed with JWT verification and only sends a notification for a saved submission.

To enable delivery to the support mailbox, add these secrets in Supabase Dashboard → Edge Functions → Secrets:

- `RESEND_API_KEY`: your Resend API key.
- `RESEND_FROM_EMAIL`: a sender address on a domain verified in Resend.
- `SUPPORT_NOTIFICATION_EMAIL`: the mailbox that should receive contact submissions.

Until those secrets are configured, the form still saves messages in the database and the admin Contact Inbox can display them; the form reports that the email notification is not configured. The function records notification delivery status in `notification_sent_at` and any delivery error in `notification_error`.
