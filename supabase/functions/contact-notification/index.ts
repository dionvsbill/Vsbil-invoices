import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SECRET_KEY") ??
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  (() => {
    try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default; }
    catch { return undefined; }
  })();

function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  if (!supabaseUrl || !serviceKey) return reply({ sent: false, code: "server_not_configured" }, 503);

  try {
    // Supabase's gateway verifies the JWT before this function runs. The
    // contact form is intentionally available to signed-out visitors too.
    if (!req.headers.get("Authorization")) return reply({ error: "A valid Supabase request is required." }, 401);
    const db = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await req.json().catch(() => ({}));
    if (body.action === "health") {
      const configured = !!Deno.env.get("RESEND_API_KEY") &&
        !!Deno.env.get("RESEND_FROM_EMAIL") &&
        !!Deno.env.get("SUPPORT_NOTIFICATION_EMAIL");
      return reply({ status: configured ? "operational" : "not_configured" });
    }
    const submissionId = typeof body.submission_id === "string" ? body.submission_id.trim() : "";
    if (!submissionId || submissionId.length > 80) return reply({ error: "A valid submission ID is required." }, 400);

    const { data: submission, error: lookupError } = await db
      .from("contact_submissions")
      .select("id,name,email,subject,message,created_at,notification_sent_at")
      .eq("id", submissionId)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!submission) return reply({ error: "Contact submission not found." }, 404);
    if (submission.notification_sent_at) return reply({ sent: true, already_sent: true });

    const apiKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("RESEND_FROM_EMAIL");
    const to = Deno.env.get("SUPPORT_NOTIFICATION_EMAIL");
    if (!apiKey || !from || !to) {
      await db.from("contact_submissions").update({
        notification_error: "Resend is not configured. Set RESEND_API_KEY, RESEND_FROM_EMAIL and SUPPORT_NOTIFICATION_EMAIL.",
      }).eq("id", submission.id);
      return reply({ sent: false, code: "email_not_configured" }, 503);
    }

    const html = [
      "<h2>New Vsbil contact message</h2>",
      "<p><strong>Name:</strong> " + escapeHtml(submission.name) + "</p>",
      "<p><strong>Email:</strong> " + escapeHtml(submission.email) + "</p>",
      "<p><strong>Subject:</strong> " + escapeHtml(submission.subject) + "</p>",
      "<p><strong>Received:</strong> " + escapeHtml(new Date(submission.created_at).toISOString()) + "</p>",
      "<hr><p style=\"white-space:pre-wrap\">" + escapeHtml(submission.message) + "</p>",
      "<p>Reply directly to: <a href=\"mailto:" + encodeURIComponent(submission.email) + "\">" + escapeHtml(submission.email) + "</a></p>",
    ].join("");

    const mail = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: submission.email,
        subject: "Vsbil contact: " + submission.subject,
        html,
      }),
    });

    if (!mail.ok) {
      const detail = (await mail.text()).slice(0, 800);
      await db.from("contact_submissions").update({ notification_error: "Resend " + mail.status + ": " + detail }).eq("id", submission.id);
      return reply({ sent: false, code: "email_delivery_failed", detail }, 502);
    }

    await db.from("contact_submissions").update({
      notification_sent_at: new Date().toISOString(),
      notification_error: null,
    }).eq("id", submission.id);
    return reply({ sent: true });
  } catch (error) {
    console.error("contact-notification error:", error);
    return reply({ error: error instanceof Error ? error.message : "Notification failed." }, 500);
  }
});
