import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const authClient = createClient(supabaseUrl, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function text(value: unknown, max = 500): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseJson(raw: string): Record<string, unknown> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("AI returned invalid invoice data.");
  return parsed as Record<string, unknown>;
}

function normalizeInvoice(raw: Record<string, unknown>) {
  const source = (raw.invoice && typeof raw.invoice === "object" ? raw.invoice : raw) as Record<string, unknown>;
  const rawItems = Array.isArray(source.items) ? source.items : [];
  const items = rawItems.slice(0, 40).map((entry) => {
    const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const qty = Number(item.qty);
    const price = Number(item.price);
    return {
      item: text(item.item, 180),
      qty: Number.isFinite(qty) ? qty : 0,
      qty_unit: text(item.qty_unit, 32),
      price: Number.isFinite(price) ? price : -1,
    };
  });

  const customerName = text(source.customer_name, 160);
  const missing: string[] = [];
  if (!customerName) missing.push("customer name");
  if (!items.length) missing.push("at least one invoice item");
  items.forEach((item, index) => {
    if (!item.item) missing.push(`description for item ${index + 1}`);
    if (!(item.qty > 0)) missing.push(`quantity for ${item.item || `item ${index + 1}`}`);
    if (!(item.price >= 0)) missing.push(`unit price for ${item.item || `item ${index + 1}`}`);
  });

  const workmanship = Number(source.workmanship ?? 0);
  const discount = Number(source.discount ?? 0);
  const discountType = source.discount_type === "fixed" ? "fixed" : "percentage";
  const invoiceDate = text(source.invoice_date, 10);
  return {
    ready: raw.ready === true && missing.length === 0,
    question: text(raw.question, 500) || (missing.length
      ? `Please provide the ${[...new Set(missing)].join(", ")} so I can prepare an accurate invoice. I won't guess missing prices or quantities.`
      : ""),
    invoice: {
      customer_name: customerName,
      customer_address: text(source.customer_address, 300),
      invoice_date: /^\d{4}-\d{2}-\d{2}$/.test(invoiceDate) ? invoiceDate : "",
      workmanship: Number.isFinite(workmanship) && workmanship >= 0 ? workmanship : 0,
      discount: Number.isFinite(discount) && discount >= 0 ? discount : 0,
      discount_type: discountType,
      items: items.filter(item => item.item && item.qty > 0 && item.price >= 0),
    },
  };
}

async function callGemini(instructions: string) {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("Gemini is not configured.");
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash-lite";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: instructions }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 1200, responseMimeType: "application/json" },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini request failed (${res.status}).`);
  const result = await res.json();
  const raw = result?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") ?? "";
  if (!raw) throw new Error("Gemini returned an empty response.");
  return normalizeInvoice(parseJson(raw));
}

async function callGroq(instructions: string) {
  const key = Deno.env.get("GROQ_API_KEY");
  if (!key) throw new Error("Groq is not configured.");
  const model = Deno.env.get("GROQ_MODEL") || "openai/gpt-oss-20b";
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: instructions },
      ],
      temperature: 0.1,
      max_tokens: 1200,
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) throw new Error(`Groq request failed (${res.status}).`);
  const result = await res.json();
  const raw = result?.choices?.[0]?.message?.content ?? "";
  if (!raw) throw new Error("Groq returned an empty response.");
  return normalizeInvoice(parseJson(raw));
}

const systemPrompt = [
  "You are Vsbil Invoice's invoice-preparation assistant.",
  "Turn the user's natural-language instructions into structured invoice fields. Do not create or save the invoice.",
  "Extract customer_name, customer_address, invoice_date (YYYY-MM-DD only when explicitly provided), workmanship, discount, discount_type (percentage or fixed), and items.",
  "Each item must contain item (description), qty (number), qty_unit (unit text or empty string), and price (unit price as a number).",
  "Never invent customer names, quantities, unit prices, addresses, dates, workmanship, or discounts. Do not treat a line total as a unit price unless the user explicitly states it is the unit price.",
  "If any required customer name, item description, quantity, or unit price is missing or ambiguous, set ready=false and ask one concise clarification question. Include any known fields and known items, but do not guess missing values.",
  "If all required fields are clear, set ready=true. Calculate no totals; the Vsbil invoice editor will calculate all amounts locally.",
  "Currency is the user's stated currency. Do not convert currencies.",
  "Return ONLY valid JSON in this shape: {ready:boolean, question:string, invoice:{customer_name:string, customer_address:string, invoice_date:string, workmanship:number, discount:number, discount_type:'percentage'|'fixed', items:[{item:string,qty:number,qty_unit:string,price:number}]}}.",
].join("\n");

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Please sign in before creating an invoice with AI." }, 401);
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Your session has expired. Please sign in again." }, 401);

    const body = await req.json().catch(() => ({}));
    const instructions = text(body.instructions, 4000);
    if (instructions.length < 8) return json({ error: "Please provide more detail about the invoice." }, 400);
    if (instructions.length > 4000) return json({ error: "Instructions are too long." }, 400);

    try {
      return json(await callGemini(instructions));
    } catch (geminiError) {
      console.warn("Gemini invoice generation unavailable; trying Groq.", geminiError);
      try {
        return json(await callGroq(instructions));
      } catch (groqError) {
        console.error("Both invoice AI providers failed.", groqError);
        return json({ error: "The AI invoice service is temporarily unavailable. Please try again shortly or create the invoice manually." }, 503);
      }
    }
  } catch (error) {
    console.error("invoice-assistant error:", error);
    return json({ error: error instanceof Error ? error.message : "Could not prepare invoice." }, 500);
  }
});
