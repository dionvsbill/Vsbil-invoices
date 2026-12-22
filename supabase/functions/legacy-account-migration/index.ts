import { createClient } from "npm:@supabase/supabase-js@2.102.0";
import bcrypt from "npm:bcryptjs@2.4.3";

const SITE_URL = "https://vsbil.netlify.app";
const ALLOWED_ORIGINS = new Set([SITE_URL]);

function headers(origin: string | null): HeadersInit {
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type, x-application",
    "Vary": "Origin",
    "Cache-Control": "no-store",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

function response(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: headers(origin) });
}

function normalizePhone(value: string): string {
  let digits = value.replace(/\\D/g, "");
  if (digits.startsWith("0") && digits.length >= 10) digits = "233" + digits.slice(1);
  return digits;
}

async function constantTimeTextEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [da, db] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const aa = new Uint8Array(da);
  const bb = new Uint8Array(db);
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

async function verifyLegacyPassword(input: string, stored: string): Promise<boolean> {
  if (!stored) return false;
  if (/^\\$2[aby]\\$/.test(stored)) {
    try { return await bcrypt.compare(input, stored); } catch { return false; }
  }
  // Historical Vsbil accounts used a direct legacy comparison. This is done
  // only inside this server function and the old value is cleared after invite acceptance.
  return constantTimeTextEqual(input, stored);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed", { status: 403 });
    return new Response(null, { status: 204, headers: headers(origin) });
  }
  if (req.method !== "POST") return response(405, { error: "Method not allowed" }, origin);
  if (origin && !ALLOWED_ORIGINS.has(origin)) return response(403, { error: "Origin not allowed" }, origin);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) {
    console.error("Legacy migration service configuration is incomplete.");
    return response(500, { error: "Account migration is temporarily unavailable. Please contact support." }, origin);
  }

  let payload: { identifier?: unknown; password?: unknown; email?: unknown };
  try { payload = await req.json(); } catch {
    return response(400, { error: "Please provide your account details." }, origin);
  }

  const identifier = typeof payload.identifier === "string" ? payload.identifier.trim() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";

  if (!identifier || identifier.length > 160 || !password || password.length > 256 ||
      !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254) {
    return response(400, { error: "Enter your old username or phone, old password, and a valid email address." }, origin);
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    let query = admin.from("users").select(
      "id, username, full_name, email, phone, password_hash, auth_user_id, is_banned, is_deleted, status, failed_login_attempts"
    );

    if (identifier.includes("@")) {
      query = query.eq("email", identifier.toLowerCase());
    } else if (identifier.replace(/\\D/g, "").length >= 9) {
      query = query.eq("phone", normalizePhone(identifier));
    } else {
      query = query.eq("username", identifier.toLowerCase());
    }

    const { data: account, error: lookupError } = await query.maybeSingle();
    if (lookupError) {
      console.error("Legacy account lookup failed:", lookupError.message);
      return response(500, { error: "We could not verify this account. Please try again or contact support." }, origin);
    }

    if (!account || account.auth_user_id || !account.password_hash ||
        account.is_banned || account.is_deleted || account.status === "banned") {
      return response(400, { error: "We could not verify an eligible legacy account. Check your details or contact support." }, origin);
    }

    const failedAttempts = Number(account.failed_login_attempts || 0);
    if (failedAttempts >= 5) {
      return response(423, { error: "This legacy account is locked after repeated failed attempts. Please contact Vsbil support." }, origin);
    }

    const validPassword = await verifyLegacyPassword(password, account.password_hash);
    if (!validPassword) {
      await admin.from("users").update({
        failed_login_attempts: failedAttempts + 1,
      }).eq("id", account.id).is("auth_user_id", null);

      return response(401, {
        error: "The username/phone or old password is incorrect. Please check and try again.",
      }, origin);
    }

    const { data: otherProfile, error: emailLookupError } = await admin
      .from("users")
      .select("id")
      .eq("email", email)
      .neq("id", account.id)
      .maybeSingle();

    if (emailLookupError) {
      console.error("Email ownership lookup failed:", emailLookupError.message);
      return response(500, { error: "We could not verify that email. Please try again." }, origin);
    }
    if (otherProfile) {
      return response(409, { error: "That email is already attached to another Vsbil profile. Use a different email or contact support." }, origin);
    }

    const redirectTo = `${SITE_URL}/auth/callback.html?flow=legacy-invite`;
    const { data: inviteData, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: {
        full_name: account.full_name || account.username || "Vsbil user",
        username: account.username || "",
        legacy_profile_id: account.id,
        migration: "legacy-account",
      },
    });

    if (inviteError || !inviteData?.user?.id) {
      console.warn("Legacy migration invite could not be created:", inviteError?.message || "No user returned");
      return response(409, {
        error: "We could not send an invitation to that email. It may already belong to a Supabase account. Use an email you control that is not already registered, or contact support.",
      }, origin);
    }

    const authUserId = inviteData.user.id;
    const { data: linked, error: linkError } = await admin
      .from("users")
      .update({
        auth_user_id: authUserId,
        email,
        auth_provider: "email",
        is_legacy: false,
        must_change_password: true,
        failed_login_attempts: 0,
        updated_at: new Date().toISOString(),
      })
      .eq("id", account.id)
      .is("auth_user_id", null)
      .select("id")
      .maybeSingle();

    if (linkError || !linked) {
      console.error("Legacy profile link failed:", linkError?.message || "Profile was already linked");
      await admin.auth.admin.deleteUser(authUserId);
      return response(409, { error: "Your account changed while migration was running. Please try again or contact support." }, origin);
    }

    return response(200, {
      success: true,
      email,
      message: "Verification invitation sent. Open the email, follow its secure link, and choose a new password to finish upgrading your account.",
    }, origin);
  } catch (error) {
    console.error("Legacy migration request failed:", error instanceof Error ? error.message : "Unknown error");
    return response(500, { error: "Account migration failed safely. Please try again or contact support." }, origin);
  }
});
