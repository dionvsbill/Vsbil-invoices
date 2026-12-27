import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey =
  Deno.env.get("SUPABASE_SECRET_KEY") ??
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
  (() => {
    try {
      const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
      return keys.default;
    } catch {
      return undefined;
    }
  })();

if (!supabaseUrl || !serviceKey) {
  throw new Error("Supabase server credentials are not configured.");
}

const db = createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

type User = { id: string; email?: string };
type ChatMessage = { id: string; sender_type: string; body: string; created_at: string };
type SupportAction = { type: "create_invoice"; instructions: string };

async function consumeAIAllowance(userId: string, operation: string) {
  const { data, error } = await db.rpc("consume_ai_request", {
    p_user_id: userId,
    p_operation: operation,
    p_daily_limit: 10,
  });
  if (error) throw new Error("AI usage could not be verified. Please try again shortly.");
  return Array.isArray(data) ? data[0] : data;
}

function isInvoiceCreationRequest(value: string) {
  const text = value.trim();
  if (/^(how|where|when|why|what|can you show|could you show|steps to|guide me)/i.test(text)) return false;
  return /\b(create|make|prepare|generate|draft|build)\b[\s\S]{0,55}\b(invoice|bill)\b/i.test(text) ||
    /\b(i need|i want|please do|can you make|can you prepare)\b[\s\S]{0,55}\b(invoice|bill)\b/i.test(text) ||
    /\b(invoice|bill)\b[\s\S]{0,45}\b(for|using|with)\b/i.test(text);
}

function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizeText(value: unknown, max = 8000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

async function authenticate(req: Request): Promise<User | null> {
  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? undefined };
}

async function isAdmin(userId: string): Promise<boolean> {
  const { data, error } = await db
    .from("vsbil_app_admins")
    .select("role")
    .eq("user_id", userId)
    .eq("active", true)
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

async function requireConversation(conversationId: string, user: User, admin: boolean) {
  const { data, error } = await db
    .from("vsbil_support_conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();
  if (error) throw error;
  if (!data || (!admin && data.user_id !== user.id)) {
    throw new Error("Conversation not found or access denied.");
  }
  return data;
}

async function insertMessage(
  conversationId: string,
  senderType: "user" | "ai" | "admin" | "system",
  body: string,
  senderId: string | null,
): Promise<ChatMessage> {
  const { data, error } = await db
    .from("vsbil_support_messages")
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      sender_type: senderType,
      body,
    })
    .select("id, sender_type, body, created_at")
    .single();
  if (error) throw error;
  return data as ChatMessage;
}

function parseModelReply(raw: string): { reply: string; handoff: boolean; reason: string; action: SupportAction | null } {
  const match = raw.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const parsed = JSON.parse(match[0]);
      const reply = normalizeText(parsed.reply, 5000);
      if (reply) return {
        reply,
        handoff: parsed.handoff === true,
        reason: normalizeText(parsed.reason, 300),
        action: parsed.action?.type === "create_invoice" && normalizeText(parsed.action.instructions, 4000).length >= 8
          ? { type: "create_invoice", instructions: normalizeText(parsed.action.instructions, 4000) }
          : null,
      };
    } catch {
      // Fall through to a plain-text answer.
    }
  }
  return {
    reply: normalizeText(raw, 5000) || "I couldn't produce a clear answer.",
    handoff: /\b(human|agent|person|representative|urgent|emergency)\b/i.test(raw),
    reason: "",
    action: null,
  };
}

async function callGemini(system: string, history: Array<{ role: string; content: string }>) {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("Gemini key is not configured.");
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash-lite";
  const contents = history.map((item) => ({
    role: item.role === "assistant" ? "model" : "user",
    parts: [{ text: item.content }],
  }));
  while (contents.length && contents[0].role === "model") contents.shift();
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(18000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: { temperature: 0.25, maxOutputTokens: 900, responseMimeType: "application/json" },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini request failed (${res.status}).`);
  const json = await res.json();
  const raw = json?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") ?? "";
  if (!raw) throw new Error("Gemini returned an empty response.");
  return { ...parseModelReply(raw), provider: "gemini" };
}


async function callOpenRouter(system: string, history: Array<{ role: string; content: string }>) {
  const key = Deno.env.get("OPENROUTER_API_KEY");
  if (!key) throw new Error("OpenRouter key is not configured.");
  const model = Deno.env.get("OPENROUTER_MODEL") || "openrouter/free";
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://vsbil.com",
      "X-Title": "Vsbil Invoice Support",
    },
    signal: AbortSignal.timeout(18000),
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: system },
        ...history.map((item) => ({ role: item.role, content: item.content })),
      ],
      temperature: 0.25,
      max_tokens: 900,
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter request failed (${res.status}).`);
  const json = await res.json();
  const raw = json?.choices?.[0]?.message?.content ?? "";
  if (!raw) throw new Error("OpenRouter returned an empty response.");
  return { ...parseModelReply(raw), provider: "openrouter" };
}

async function callCloudflare(system: string, history: Array<{ role: string; content: string }>) {
  const key = Deno.env.get("CLOUDFLARE_API_TOKEN");
  const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  if (!key || !accountId) throw new Error("Cloudflare Workers AI is not configured.");
  const model = Deno.env.get("CLOUDFLARE_MODEL") || "@cf/meta/llama-3.1-8b-instruct";
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(18000),
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: system },
        ...history.map((item) => ({ role: item.role, content: item.content })),
      ],
      temperature: 0.25,
      max_tokens: 900,
    }),
  });
  if (!res.ok) throw new Error(`Cloudflare Workers AI request failed (${res.status}).`);
  const json = await res.json();
  const raw = json?.choices?.[0]?.message?.content ?? "";
  if (!raw) throw new Error("Cloudflare Workers AI returned an empty response.");
  return { ...parseModelReply(raw), provider: "cloudflare" };
}

async function callGroq(system: string, history: Array<{ role: string; content: string }>) {
  const key = Deno.env.get("GROQ_API_KEY");
  if (!key) throw new Error("Groq key is not configured.");
  const model = Deno.env.get("GROQ_MODEL") || "openai/gpt-oss-20b";
  const messages = [
    { role: "system", content: system },
    ...history.map((item) => ({ role: item.role, content: item.content })),
  ];
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(18000),
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.25,
      max_tokens: 900,
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) throw new Error(`Groq request failed (${res.status}).`);
  const json = await res.json();
  const raw = json?.choices?.[0]?.message?.content ?? "";
  if (!raw) throw new Error("Groq returned an empty response.");
  return { ...parseModelReply(raw), provider: "groq" };
}

async function generateAnswer(conversationId: string) {
  const { data: rows, error: historyError } = await db
    .from("vsbil_support_messages")
    .select("sender_type, body, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(14);
  if (historyError) throw historyError;
  const historyRows = (rows ?? []).reverse();
  const history = historyRows.map((row) => ({
    role: row.sender_type === "user" ? "user" : "assistant",
    content: normalizeText(row.body, 5000),
  }));

  const { data: articles, error: articleError } = await db
    .from("vsbil_help_articles")
    .select("title, summary, body")
    .eq("published", true)
    .limit(30);
  if (articleError) throw articleError;

  // Keep follow-up context instead of ranking only the last short message.
  const recentUserTurns = historyRows
    .filter((row) => row.sender_type === "user")
    .slice(-6)
    .map((row) => normalizeText(row.body, 1200));
  const knowledgeQuery = recentUserTurns.join(" ");
  const stopWords = new Set([
    "the", "and", "for", "with", "from", "that", "this", "about", "here",
    "there", "what", "when", "where", "which", "who", "how", "can", "could",
    "would", "should", "tell", "please", "now", "help", "read", "article",
    "app", "into", "your", "you", "me", "my", "is", "are", "was", "were",
    "does", "did", "do", "to", "of", "in", "on", "at", "it", "be", "i",
    "we", "they", "a", "an", "or", "if", "as", "by", "up"
  ]);
  const rawTerms = knowledgeQuery.toLowerCase().split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !stopWords.has(word));
  const synonymMap: Record<string, string[]> = {
    photo: ["image", "picture", "handwriting", "handwritten", "camera", "scan"],
    photos: ["photo", "image", "picture", "handwriting", "handwritten"],
    image: ["photo", "picture", "handwriting", "handwritten", "scan"],
    images: ["photo", "picture", "handwriting", "handwritten", "scan"],
    picture: ["photo", "image", "handwriting", "handwritten"],
    pictures: ["photo", "image", "handwriting", "handwritten"],
    handwritten: ["handwriting", "pen", "photo", "image", "ocr"],
    handwriting: ["handwritten", "pen", "photo", "image", "ocr"],
    pdf: ["document", "import", "invoice", "table"],
    invoice: ["billing", "items", "customer", "quantity", "price"],
    import: ["upload", "photo", "image", "pdf", "csv", "extract"],
    upload: ["import", "photo", "image", "pdf", "csv"],
    report: ["analytics", "totals", "revenue"],
    reports: ["analytics", "totals", "revenue"]
  };
  const expandedTerms = new Set(rawTerms);
  for (const term of rawTerms) {
    for (const synonym of synonymMap[term] ?? []) expandedTerms.add(synonym);
  }
  const rankedArticles = (articles ?? []).map((article) => {
    const title = String(article.title ?? "").toLowerCase();
    const summary = String(article.summary ?? "").toLowerCase();
    const body = String(article.body ?? "").toLowerCase();
    const haystack = title + " " + summary + " " + body;
    let score = 0;
    for (const term of expandedTerms) {
      if (title.includes(term)) score += 5;
      else if (summary.includes(term)) score += 3;
      else if (haystack.includes(term)) score += 1;
    }
    return { article, score };
  }).filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  const knowledge = rankedArticles.map(({ article }) =>
    "TITLE: " + article.title + "\nSUMMARY: " + article.summary + "\nARTICLE: " + article.body
  ).join("\n\n");

  const productGuide = `
PRODUCT KNOWLEDGE — VSBIL INVOICE

You support users of Vsbil Invoice, a web app for creating, managing, sharing and tracking professional invoices. Explain the app's real workflows in plain language, not generic customer-service replies.

CORE FEATURES
- Dashboard/Home: overview of invoice activity and business performance. Figures depend on saved records. Never fabricate or claim access to a user's account.
- New Invoice/Create Invoice: users can enter customer details and line items, set quantity and unit price, apply discounts, review totals, save and share/export. A line amount is quantity × unit price; subtotal is the sum of line amounts; a percentage discount is applied to subtotal before the final total. Do not assume tax is enabled unless confirmed by the user or a published article.
- Photo/PDF/CSV import: to import from a photo, open New Invoice, choose Import Image, select a JPG/PNG/WebP or supported iPhone photo, wait for extraction, then review the item rows in the editable invoice form before saving. For a PDF, choose Import PDF; for a spreadsheet export, choose Import CSV. The importer is deliberately table-focused: it extracts item descriptions, quantities, units and unit prices; it does not build the whole invoice from the photo/PDF or copy customer details, invoice headers, printed totals or footers. Add or confirm the customer and invoice date in the invoice form. CSV supports common headings such as Description/Item, Qty/Quantity, Unit Price/Price and Amount/Line Total. Handwriting recognition can read clear pen writing, but cursive, faint ink, skewed pages, shadows, low resolution and ambiguous digits can still cause mistakes. If uncertain, the assistant must ask the user to confirm the unclear row rather than guess. Always verify descriptions, quantities, unit prices and totals before saving.
- Invoice editing: users can correct descriptions, quantities, prices, discounts and customer information. To add a missing item, use the add-item control in the invoice editor; if it is missing or unresponsive, ask which screen/device they are using and offer human handoff.
- AI invoice editing: users can ask AI to revise existing invoice details and add line items. Users must review changes before saving. Never claim AI saved or sent anything unless the app confirms it.
- Sharing: users can share an invoice link with a customer. Encourage checking the preview before sharing. Never expose another user's invoice or private details.
- PDF/download: guide users to the available export/download controls without inventing exact labels. If a PDF will not open, ask device/browser and suggest retrying from the invoice preview.
- Customers/contacts: customer details are used on invoices. Do not claim you can edit records directly.
- Portfolio/showcase: users can display selected work or business media where available in navigation.
- Analytics/reports: figures depend on saved data and selected periods. For incorrect totals or percentages, ask which screen and date range, then offer escalation.
- Account/settings: guide users through available profile/preferences. Never request passwords or OTPs.
- Help/contact/support: users can keep saved support conversations. AI is first-line support; a human teammate can be requested and conversation history stays with the account.
- Admin-only functions: never provide instructions to access another user's records, impersonation, moderation or privileged controls. Do not bypass authorization.

RESPONSE RULES
- Identify the user's actual goal and give concrete, ordered steps. Troubleshoot the specific workflow rather than listing generic features.
- If a user refers to an article, earlier question, image, or previous message, use the recent conversation context and retrieved published articles. Never answer that you cannot read an article merely because the latest message is a short follow-up. If no article content was actually supplied or found, say so plainly and answer from the verified product guide where possible.
- When a user asks how to import a photo, give the exact steps: New Invoice → Import Image → choose photo → wait → review extracted item rows → add/confirm customer details and date → save. Clearly explain that only the item table is extracted, not the entire invoice.
- Use feature names above when relevant, but do not invent exact button positions, menu labels, plan prices, limits, payment providers or settings.
- If the screen is unclear, ask one focused question (for example, which page or device/browser).
- Never claim to inspect, change, submit, refund, send or access anything in the user's account. You can guide; the app and authorized staff perform actions.
- For reproducible bugs, missing controls, wrong totals, import errors or data-loss concerns, acknowledge the issue and offer human handoff rather than pretending it is fixed.
- Ask users to redact sensitive data from screenshots. Never request passwords, OTPs, API keys, full card numbers or secret keys.
- If the user explicitly asks for a human, reports a security/privacy incident, suspected account takeover, data loss, or a problem requiring staff access, set handoff=true.
`;

  const system = [
    "You are the knowledgeable, patient first-line product support specialist for Vsbil Invoice.",
    "You understand the app's invoice creation, item editing, AI editing, image/PDF/CSV imports, sharing, customer records, analytics, portfolio, account and support workflows described in the product guide.",
    "Answer the exact question with useful steps and brief explanations. Avoid vague replies when you can explain the workflow.",
    "Treat the product guide and published help articles as the source of truth. If they conflict, prefer the published article for current implementation details. Never invent prices, plan limits, payment status, account details or unconfirmed UI labels.",
    "Never claim to have performed an action in the user's account. Never ask for passwords, one-time codes, full card numbers, API keys or secret keys.",
    "If the user explicitly asks for a human, reports a security/privacy incident, suspected account takeover, data loss, or a reproducible bug that needs staff access, set handoff=true. Otherwise answer directly when possible.",
    "Return ONLY valid JSON with keys reply (string), handoff (boolean), reason (short string), action (object or null). If the user clearly asks you to create, make, prepare or generate an invoice, set action to {type:\"create_invoice\",instructions:\"the complete invoice description from the conversation\"}. Do not use this action for questions about how to create an invoice.",
    productGuide,
    "Relevant published help articles:\\n" + (knowledge || "No matching published help articles were found."),
  ].join("\\n\\n");

  const recent = history.slice(-12);
  try {
    return await callGemini(system, recent);
  } catch (geminiError) {
    console.warn("Gemini unavailable; trying Groq fallback.", geminiError);
    try {
      return await callGroq(system, recent);
    } catch (groqError) {
      console.warn("Groq unavailable; trying OpenRouter fallback.", groqError);
      try {
        return await callOpenRouter(system, recent);
      } catch (openRouterError) {
        console.warn("OpenRouter unavailable; trying Cloudflare Workers AI fallback.", openRouterError);
        return await callCloudflare(system, recent);
      }
    }
  }
}

function wantsHuman(text: string) {
  return /\b(human|real person|live agent|support agent|representative|talk to someone|manager|supervisor|urgent|emergency|speak to a person)\b/i.test(text);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);

  try {
    const user = await authenticate(req);
    if (!user) return response({ error: "Please sign in to use support." }, 401);
    const body = await req.json().catch(() => ({}));
    const action = normalizeText(body.action, 40);
    const admin = await isAdmin(user.id);

    if (action === "admin_status") {
      const { data: adminRecord, error: adminError } = await db.from("vsbil_app_admins").select("role").eq("user_id", user.id).eq("active", true).maybeSingle();
      if (adminError) throw adminError;
      return response({ is_admin: !!adminRecord, role: adminRecord?.role ?? null });
    }

    if (action === "bootstrap_admin") {
      const allowedEmail = (Deno.env.get("INITIAL_ADMIN_EMAIL") ?? "").trim().toLowerCase();
      if (!allowedEmail || !user.email || user.email.toLowerCase() !== allowedEmail) {
        return response({ error: "This account is not authorized for initial admin activation." }, 403);
      }
      const { error } = await db.from("vsbil_app_admins").upsert({
        user_id: user.id, role: "superadmin", active: true,
      }, { onConflict: "user_id" });
      if (error) throw error;
      return response({ success: true, role: "superadmin" });
    }

    if (action === "faq_answer") {
      const question = normalizeText(body.question, 1200);
      if (question.length < 4) return response({ error: "Please enter a question to search." }, 400);
      const quota = await consumeAIAllowance(user.id, "faq_fallback");
      if (!quota?.allowed) {
        return response({
          error: "You’ve used today’s 10 AI requests. Your allowance resets at midnight UTC. You can still browse saved FAQs or request human support.",
          provider_status: "quota_exceeded",
          remaining: 0,
        }, 429);
      }
      const [{ data: faqs, error: faqError }, { data: articles, error: articleError }] = await Promise.all([
        db.from("help_faqs").select("question, answer, category").eq("is_active", true).limit(80),
        db.from("vsbil_help_articles").select("title, summary, body").eq("published", true).limit(40),
      ]);
      if (faqError) throw faqError;
      if (articleError) throw articleError;
      const knowledge = [
        ...(faqs ?? []).map((item) => `FAQ [${item.category || "General"}]: ${item.question}\nAnswer: ${item.answer}`),
        ...(articles ?? []).map((item) => `HELP ARTICLE: ${item.title}\nSUMMARY: ${item.summary}\nARTICLE: ${item.body}`),
      ].join("\n\n").slice(0, 24000);
      const system = [
        "You are Vsbil Invoice's first-line Help Center assistant.",
        "Answer the user's question using only the verified product knowledge below and the established Vsbil invoice workflows.",
        "If the answer is not supported by the available knowledge, say what is not confirmed and offer live support. Never invent prices, plan limits, account details, or actions.",
        "Return ONLY JSON with reply, handoff and reason.",
        "This answer is temporary for this user's search. Do not write or suggest publishing it as a global FAQ.",
        "VERIFIED HELP CONTENT:\n" + (knowledge || "No published FAQ or help articles are available."),
      ].join("\n\n");
      const history = [{ role: "user", content: question }];
      try {
        let answer;
        try { answer = await callGemini(system, history); }
        catch (geminiError) {
          console.warn("FAQ Gemini unavailable; trying Groq.", geminiError);
          try { answer = await callGroq(system, history); }
          catch (groqError) {
            console.warn("FAQ Groq unavailable; trying OpenRouter.", groqError);
            try { answer = await callOpenRouter(system, history); }
            catch (openRouterError) {
              console.warn("FAQ OpenRouter unavailable; trying Cloudflare.", openRouterError);
              answer = await callCloudflare(system, history);
            }
          }
        }
        return response({
          answer: answer.reply,
          temporary: true,
          provider: answer.provider,
          remaining: quota?.remaining ?? null,
          unlimited: quota?.unlimited === true,
        });
      } catch (providerError) {
        console.error("Temporary FAQ answer generation failed.", providerError);
        return response({ error: "The AI FAQ helper is temporarily unavailable. Please use Live Support or try again later." }, 503);
      }
    }

    if (action === "history") {
      const { data, error } = await db
        .from("vsbil_support_conversations")
        .select("id, subject, status, needs_human, is_premium, created_at, last_message_at")
        .eq("user_id", user.id)
        .order("last_message_at", { ascending: false })
        .limit(25);
      if (error) throw error;
      return response({ conversations: data ?? [] });
    }

    if (action === "start" || action === "resume") {
      let conversation = null;
      if (action === "resume" || action === "start") {
        const { data, error } = await db
          .from("vsbil_support_conversations")
          .select("*")
          .eq("user_id", user.id)
          .in("status", ["open", "waiting_admin"])
          .order("last_message_at", { ascending: false })
          .limit(1);
        if (error) throw error;
        conversation = data?.[0] ?? null;
      }
      if (!conversation && action === "start") {
        const subject = normalizeText(body.subject, 160) || "Support request";
        const { data, error } = await db
          .from("vsbil_support_conversations")
          .insert({ user_id: user.id, subject, is_premium: body.is_premium === true, status: "open", needs_human: false })
          .select("*")
          .single();
        if (error) throw error;
        conversation = data;
        await insertMessage(
          conversation.id,
          "ai",
          "Hello! I'm Vsbil's AI support assistant. Tell me what you need help with and I'll try to resolve it. If you need a person, you can request human support at any time.",
          null,
        );
      }
      if (!conversation) return response({ conversation: null, messages: [] });
      const { data: messages, error } = await db
        .from("vsbil_support_messages")
        .select("id, conversation_id, sender_id, sender_type, body, created_at")
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return response({ conversation, messages: messages ?? [] });
    }

    if (action === "switch_to_ai") {
      const conversationId = normalizeText(body.conversation_id, 80);
      if (!conversationId) return response({ error: "A conversation is required." }, 400);
      const conversation = await requireConversation(conversationId, user, admin);
      if (conversation.user_id !== user.id && !admin) return response({ error: "Access denied." }, 403);
      if (!["open", "waiting_admin"].includes(conversation.status)) {
        return response({ error: "This conversation is closed. Start a new chat to continue with AI." }, 409);
      }
      const { error } = await db.from("vsbil_support_conversations").update({
        needs_human: false, status: "open", last_message_at: new Date().toISOString(),
      }).eq("id", conversationId);
      if (error) throw error;
      const systemMessage = await insertMessage(conversationId, "system", "You switched this conversation back to the Vsbil AI assistant. You can request a human teammate again at any time.", null);
      return response({ success: true, mode: "ai", system_message: systemMessage });
    }

    if (action === "message" || action === "request_human") {
      const conversationId = normalizeText(body.conversation_id, 80);
      if (!conversationId) return response({ error: "A conversation is required." }, 400);
      const conversation = await requireConversation(conversationId, user, admin);
      if (conversation.user_id !== user.id && !admin) return response({ error: "Access denied." }, 403);

      if (action === "request_human") {
        const { error } = await db.from("vsbil_support_conversations").update({
          needs_human: true, status: "waiting_admin", last_message_at: new Date().toISOString(),
        }).eq("id", conversationId);
        if (error) throw error;
        const systemMessage = await insertMessage(conversationId, "system", "A human support teammate has been requested and this conversation is now in the support queue.", null);
        return response({ success: true, handoff: true, system_message: systemMessage });
      }

      const message = normalizeText(body.message);
      if (!message) return response({ error: "Please enter a message." }, 400);
      if (message.length < 1) return response({ error: "Message is empty." }, 400);

      const cutoff = new Date(Date.now() - 60_000).toISOString();
      const { count, error: rateError } = await db
        .from("vsbil_support_messages")
        .select("id", { count: "exact", head: true })
        .eq("conversation_id", conversationId)
        .eq("sender_type", "user")
        .gte("created_at", cutoff);
      if (rateError) throw rateError;
      if ((count ?? 0) >= 12) return response({ error: "Please wait a moment before sending more messages." }, 429);

      const userMessage = await insertMessage(conversationId, "user", message, user.id);
      await db.from("vsbil_support_conversations").update({
        last_message_at: new Date().toISOString(),
      }).eq("id", conversationId);

      if (conversation.needs_human || conversation.status === "waiting_admin") {
        return response({ success: true, user_message: userMessage, assistant_message: null, human_queue: true });
      }

      // Carry the user's earlier invoice details forward when they say "go ahead",
      // "make it", or "create it now" in the same support conversation.
      const { data: recentUserTurns, error: contextError } = await db
        .from("vsbil_support_messages")
        .select("body")
        .eq("conversation_id", conversationId)
        .eq("sender_type", "user")
        .order("created_at", { ascending: false })
        .limit(8);
      if (contextError) throw contextError;
      const invoiceContext = (recentUserTurns ?? [])
        .map((row) => normalizeText(row.body, 1200))
        .filter(Boolean)
        .reverse();
      const hasInvoiceContext = /\\b(invoice|bill|customer|quantity|unit price|workmanship|discount)\\b/i.test(invoiceContext.join(" "));
      const createFromContext = hasInvoiceContext &&
        /\\b(create it|make it|prepare it|generate it|do it|go ahead|proceed|yes,?\\s*please)\\b/i.test(message);

      // Invoice creation is an app action, not a support answer. Route it to the
      // existing invoice composer so invoice-assistant owns extraction and its quota.
      if (isInvoiceCreationRequest(message) || createFromContext) {
        const instructions = invoiceContext.join("\\n").slice(-4000) || message;
        const assistantMessage = await insertMessage(
          conversationId,
          "ai",
          "I can prepare that invoice for you. I’m opening the invoice creator now; please review the details before saving.",
          null,
        );
        return response({
          success: true,
          user_message: userMessage,
          assistant_message: assistantMessage,
          action: { type: "create_invoice", instructions },
          handoff: false,
          invoice_handoff: true,
        });
      }

      if (wantsHuman(message)) {
        const { error } = await db.from("vsbil_support_conversations").update({
          needs_human: true, status: "waiting_admin", last_message_at: new Date().toISOString(),
        }).eq("id", conversationId);
        if (error) throw error;
        const assistantMessage = await insertMessage(conversationId, "ai", "Of course. I've placed this conversation in the human support queue. A support teammate can continue with you here.", null);
        return response({ success: true, user_message: userMessage, assistant_message: assistantMessage, handoff: true });
      }

      const quota = await consumeAIAllowance(user.id, "support_chat");
      if (!quota?.allowed) {
        const assistantMessage = await insertMessage(
          conversationId,
          "system",
          "You’ve used today’s 10 AI requests. Your allowance resets at midnight UTC. You can still request a human support teammate, or continue with saved Help Center articles.",
          null,
        );
        return response({ success: true, user_message: userMessage, assistant_message: assistantMessage, quota_exceeded: true, remaining: 0 });
      }

      let answer;
      try {
        answer = await generateAnswer(conversationId);
      } catch (providerError) {
        console.error("All configured AI providers failed or are unavailable.", providerError);
        const { error } = await db.from("vsbil_support_conversations").update({
          needs_human: true, status: "waiting_admin", last_message_at: new Date().toISOString(),
        }).eq("id", conversationId);
        if (error) throw error;
        const assistantMessage = await insertMessage(conversationId, "system", "AI support is temporarily unavailable. I've placed your message in the human support queue so your request is not lost.", null);
        return response({ success: true, user_message: userMessage, assistant_message: assistantMessage, handoff: true, provider_unavailable: true });
      }

      if (answer.handoff) {
        const { error } = await db.from("vsbil_support_conversations").update({
          needs_human: true, status: "waiting_admin", last_message_at: new Date().toISOString(),
        }).eq("id", conversationId);
        if (error) throw error;
      }
      const assistantMessage = await insertMessage(
        conversationId,
        "ai",
        answer.reply,
        null,
      );
      return response({
        success: true,
        user_message: userMessage,
        assistant_message: assistantMessage,
        handoff: answer.handoff,
        provider: answer.provider,
        handoff_reason: answer.reason,
        action: answer.action ?? null,
        remaining: quota?.remaining ?? null,
        unlimited: quota?.unlimited === true,
      });
    }

    if (action === "admin_list") {
      if (!admin) return response({ error: "Admin access required." }, 403);
      const { data, error } = await db
        .from("vsbil_support_conversations")
        .select("id, user_id, subject, is_premium, status, needs_human, assigned_admin, last_message_at, created_at")
        .eq("needs_human", true)
        .neq("status", "resolved")
        .order("last_message_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return response({ conversations: data ?? [] });
    }

    if (action === "admin_messages") {
      if (!admin) return response({ error: "Admin access required." }, 403);
      const conversationId = normalizeText(body.conversation_id, 80);
      const conversation = await requireConversation(conversationId, user, true);
      const { data, error } = await db
        .from("vsbil_support_messages")
        .select("id, conversation_id, sender_id, sender_type, body, created_at")
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return response({ conversation, messages: data ?? [] });
    }

    if (action === "admin_reply") {
      if (!admin) return response({ error: "Admin access required." }, 403);
      const conversationId = normalizeText(body.conversation_id, 80);
      const conversation = await requireConversation(conversationId, user, true);
      const message = normalizeText(body.message);
      if (!message) return response({ error: "Reply cannot be empty." }, 400);
      const reply = await insertMessage(conversationId, "admin", message, user.id);
      const { error } = await db.from("vsbil_support_conversations").update({
        assigned_admin: user.id, needs_human: true, status: "waiting_admin",
        last_message_at: new Date().toISOString(),
      }).eq("id", conversation.id);
      if (error) throw error;
      return response({ success: true, message: reply });
    }

    if (action === "admin_resolve") {
      if (!admin) return response({ error: "Admin access required." }, 403);
      const conversationId = normalizeText(body.conversation_id, 80);
      const conversation = await requireConversation(conversationId, user, true);
      const { error } = await db.from("vsbil_support_conversations").update({
        status: "resolved", needs_human: false, last_message_at: new Date().toISOString(),
      }).eq("id", conversation.id);
      if (error) throw error;
      const systemMessage = await insertMessage(conversationId, "system", "This support conversation has been marked as resolved.", user.id);
      return response({ success: true, system_message: systemMessage });
    }

    return response({ error: "Unknown support action." }, 400);
  } catch (error) {
    console.error("support-assistant error:", error);
    return response({ error: error instanceof Error ? error.message : "Support service error." }, 500);
  }
});
