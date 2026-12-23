import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const url = Deno.env.get("SUPABASE_URL")!;
const key = Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

function reply(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  if (!url || !key) return reply({ error: "Notification service is not configured." }, 503);
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "Sign in required." }, 401);

  try {
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: auth, error: authError } = await db.auth.getUser(token);
    if (authError || !auth.user) return reply({ error: "Invalid session." }, 401);
    const body = await req.json().catch(() => ({}));
    const type = String(body.type ?? "");
    const data = body.data && typeof body.data === "object" ? body.data : {};
    const { data: admins, error: adminError } = await db.from("vsbil_app_admins")
      .select("user_id").eq("active", true);
    if (adminError) throw adminError;
    const adminAuthIds = (admins ?? []).map((item: { user_id: string }) => item.user_id);
    if (!adminAuthIds.length) return reply({ sent: 0 });

    const { data: profiles, error: profileError } = await db.from("users")
      .select("id,auth_user_id,full_name").in("auth_user_id", adminAuthIds);
    if (profileError) throw profileError;
    const recipients = (profiles ?? []).map((profile: { id: string }) => profile.id);
    if (!recipients.length) return reply({ sent: 0 });

    let title = "Vsbil support update";
    let message = "A support event needs your attention.";
    let payload: Record<string, unknown> = {};

    if (type === "new_ticket") {
      const ticketId = String(data.ticket_id ?? "");
      if (!ticketId) return reply({ error: "Ticket ID is required." }, 400);
      const { data: userProfile, error: userProfileError } = await db.from("users")
        .select("id,full_name").eq("auth_user_id", auth.user.id).maybeSingle();
      if (userProfileError) throw userProfileError;
      if (!userProfile) return reply({ error: "User profile not found." }, 404);
      const { data: ticket, error: ticketError } = await db.from("support_tickets")
        .select("id,ticket_number,subject,user_id").eq("id", ticketId).maybeSingle();
      if (ticketError) throw ticketError;
      if (!ticket || ticket.user_id !== userProfile.id) return reply({ error: "Ticket not found or not owned by this user." }, 404);
      title = "New support ticket";
      message = "Ticket #" + ticket.ticket_number + " — " + ticket.subject;
      payload = { ticket_id: ticket.id, ticket_number: ticket.ticket_number, subject: ticket.subject };
    } else if (type === "human_chat_requested") {
      const conversationId = String(body.conversation_id ?? "");
      if (!conversationId) return reply({ error: "Conversation ID is required." }, 400);
      const { data: conversation, error: conversationError } = await db.from("vsbil_support_conversations")
        .select("id,subject,user_id,needs_human").eq("id", conversationId).maybeSingle();
      if (conversationError) throw conversationError;
      if (!conversation || conversation.user_id !== auth.user.id || !conversation.needs_human) {
        return reply({ error: "Conversation not found or not waiting for human support." }, 404);
      }
      title = "Customer requested a human teammate";
      message = conversation.subject || "A customer is waiting for support.";
      payload = { conversation_id: conversation.id, subject: conversation.subject };
    } else {
      return reply({ error: "Unsupported notification type." }, 400);
    }

    const rows = recipients.map(user_id => ({ user_id, type: "support", title, message, data: payload, is_read: false }));
    const { error: insertError } = await db.from("notifications").insert(rows);
    if (insertError) throw insertError;
    return reply({ sent: rows.length });
  } catch (error) {
    console.error("support-notification error:", error);
    return reply({ error: error instanceof Error ? error.message : "Notification failed." }, 500);
  }
});
