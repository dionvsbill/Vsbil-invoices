// DEPRECATED AND DISABLED.
//
// The previous browser-side migration script was unsafe: it attempted to use
// Auth admin methods in a public client and generated synthetic email addresses
// and fallback passwords. Do not run bulk migration from a browser.
//
// Legacy accounts must be migrated one account at a time through
// /migrate-account.html. The legacy-account-migration Edge Function verifies
// the existing credential server-side, sends an email invitation, links the
// original profile ID, and preserves all existing invoices.
export async function migrateExistingUsers() {
  throw new Error("Bulk legacy migration is disabled. Use the secure account migration flow.");
}
