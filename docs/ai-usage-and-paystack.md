# AI usage, recovery, and future Paystack upgrades

## Current AI allowance
- Standard accounts receive 10 AI operations per UTC day.
- Invoice generation, live AI edits, and AI invoice checks use the allowance.
- An active account with the `superadmin` role in `public.vsbil_app_admins` is unlimited.
- Failed AI provider calls are currently recorded as attempted AI operations; the allowance is not silently bypassed when a provider is unavailable.
- The browser never decides whether a user is unlimited. The authenticated Edge Function checks the server-side admin registry and consumes usage through a service-role-only database function.

## Tables
- `public.ai_usage_events`: auditable AI operation usage.
- `public.ai_credit_wallets`: purchased credits balance. Users can read only their own balance; browser clients cannot update it.
- `public.ai_payment_orders`: future Paystack order records, initially pending. Browser clients can read only their own orders and cannot mark them paid or grant credits.

## Paystack integration path (not activated yet)
1. Add a server-side Edge Function to create a Paystack transaction using a server-held secret key.
2. Create a pending `ai_payment_orders` record with a unique reference, amount in pesewas, GHS currency, and the number of credits to grant.
3. Redirect the user to Paystack's hosted checkout.
4. Verify the Paystack webhook signature and independently verify the transaction/reference, amount, currency, and status with Paystack.
5. In one database transaction, mark the order paid and add the purchased credits to `ai_credit_wallets`. Make the operation idempotent so duplicate webhooks never add credits twice.
6. Show the purchased balance and request packs in the account's AI usage area.

No Paystack secret key is required for the current allowance/recovery features, and no payment can be taken until the checkout and verified webhook are implemented.
