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
const serviceKey = Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const adminDb = serviceKey ? createClient(supabaseUrl, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
}) : null;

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
  const showMeterSquare = source.show_meter_square === true;
  const items = rawItems.slice(0, 40).map((entry) => {
    const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const qty = Number(item.qty);
    const price = Number(item.price);
    return {
      item: text(item.item, 180),
      qty: Number.isFinite(qty) ? qty : 0,
      qty_unit: text(item.qty_unit, 32),
      price: Number.isFinite(price) ? price : -1,
      meter: Number.isFinite(Number(item.meter)) && Number(item.meter) > 0 ? Number(item.meter) : (showMeterSquare ? 0 : 1),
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
    if (showMeterSquare && !(item.meter > 0)) missing.push(`M² value for ${item.item || `item ${index + 1}`}`);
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
      show_meter_square: showMeterSquare,
      items: items.filter(item => item.item && item.qty > 0 && item.price >= 0),
    },
  };
}

async function callGemini(instructions: string, prompt = systemPrompt) {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("Gemini is not configured.");
  const configuredModel = Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash-lite";
  // The old gemini-2.5-flash default is returning 404 for this API account.
  // Keep a supported current fallback instead of retrying the retired model.
  const models = [...new Set([configuredModel, "gemini-3.5-flash-lite"])];
  let lastError = "Gemini model unavailable.";
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt }] },
          contents: [{ role: "user", parts: [{ text: instructions }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 1600, responseMimeType: "application/json" },
        }),
      },
    );
    if (res.status === 404 && model !== models[models.length - 1]) {
      lastError = `Gemini model ${model} was not found; trying a supported fallback.`;
      continue;
    }
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 500);
      throw new Error(`Gemini request failed (${res.status}) for ${model}: ${detail}`);
    }
    const result = await res.json();
    const raw = result?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") ?? "";
    if (!raw) throw new Error("Gemini returned an empty response.");
    return { ...normalizeInvoice(parseJson(raw)), provider_used: { provider: "Gemini", model } };
  }
  throw new Error(lastError);
}


async function callGeminiImage(imageBase64: string, mimeType: string) {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new Error("Handwriting-aware image reading is not configured. Please try a clearer photo or contact support.");
  const model = Deno.env.get("GEMINI_VISION_MODEL") || "gemini-3.5-flash-lite";
  const prompt = [
    "Read this invoice or handwritten item list image and extract ONLY the item table.",
    "You must read handwritten pen writing as carefully as possible, including cursive and mixed printed/handwritten rows.",
    "Return JSON only in this shape: {ready:boolean,question:string,invoice:{customer_name:string,customer_address:string,invoice_date:string,workmanship:number,discount:number,discount_type:'percentage'|'fixed',show_meter_square:boolean,items:[{item:string,qty:number,qty_unit:string,meter:number,price:number}]}}.",
    "Detect the table schema from its actual headings. Set show_meter_square=true ONLY when a distinct M², m2, square metre, sqm or equivalent measurement column is present in the source table. Set it false when no such column exists. Do not infer an M² column from the word 'meter' in unrelated text.",
    "When an M² column is present, extract each row's value into item.meter, keeping it separate from qty and price. If the column exists but a row's value is blank or unreadable, do not silently substitute 1; set ready=false and explain which row's M² value needs checking. When there is no M² column, set meter=1 for every row.",
    "A visible M² column must be retained even if every row has the value 1. A hidden/absent M² column must not be enabled merely because the invoice editor supports it.",
    "Read all table headings and rows together. Preserve the original column order and do not mistake the line Amount for Unit Price.",
    "Do not invent, estimate, autocorrect, or silently guess any unclear description, quantity, or unit price. If a value is uncertain, keep the readable rows and set ready=false with a short question identifying the unclear row and field.",
    "Treat the amount/line-total column as a validation value, never as the unit price. If quantity × unit price conflicts with the printed amount, flag the row as uncertain instead of changing the numbers.",
    "Preserve measurements and units in descriptions (for example 2x4, 4 inches, 20mm). Ignore totals, discount, tax and payment details as item rows. Currency values are numeric only.",
    "If the image contains no invoice table, return ready=false, an explanatory question, and an empty items array."
  ].join("\n");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt }] },
        contents: [{ role: "user", parts: [
          { text: "Extract the invoice items from this image. Return strict JSON." },
          { inline_data: { mime_type: mimeType, data: imageBase64 } }
        ] }],
        generationConfig: { temperature: 0, maxOutputTokens: 2200, responseMimeType: "application/json" }
      })
    }
  );
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 350);
    throw new Error(`Handwriting-aware image reading failed (${response.status}): ${detail}`);
  }
  const payload = await response.json();
  const raw = payload?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") ?? "";
  if (!raw) throw new Error("The image reader returned an empty result. Try a brighter, closer photo.");
  return normalizeInvoice(parseJson(raw));
}

async function callCloudflareImage(imageBase64: string, mimeType: string) {
  const key = Deno.env.get("CLOUDFLARE_API_TOKEN");
  const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  if (!key || !accountId) throw new Error("Cloudflare Vision is not configured. Add CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.");
  const model = Deno.env.get("CLOUDFLARE_VISION_MODEL") || "@cf/meta/llama-3.2-11b-vision-instruct";
  const prompt = [
    "Read this invoice image and extract the invoice table and summary into strict JSON.",
    "Return ONLY {ready:boolean,question:string,invoice:{customer_name:string,customer_address:string,invoice_date:string,workmanship:number,discount:number,discount_type:'percentage'|'fixed',show_meter_square:boolean,items:[{item:string,qty:number,qty_unit:string,meter:number,price:number}]}}.",
    "Read handwriting and printed text. Detect table columns from headings; preserve row order and descriptions exactly.",
    "Set show_meter_square=true only if the source has a distinct M²/m2/sqm column. Keep its values separate. If present but unreadable, set ready=false and identify the row. If absent, set false and meter=1.",
    "Do not confuse line Amount with Unit Price. Do not invent unreadable values. If quantity × unit price does not match printed amount, flag it instead of changing the figures.",
    "Extract workmanship and discount separately. Detect whether discount is percentage or fixed. Ignore totals as item rows.",
    "For long pages or tiny text, focus on the visible table; do not omit rows. If the whole table is not legible, explain which area needs a clearer image.",
  ].join("\n");
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`;
  const requestBody = { prompt, image: `data:${mimeType};base64,${imageBase64}`, max_tokens: 3000, temperature: 0 };
  const requestHeaders = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  let res = await fetch(endpoint, {
    method: "POST",
    headers: requestHeaders,
    signal: AbortSignal.timeout(60000),
    body: JSON.stringify(requestBody),
  });
  if (!res.ok) {
    const detail = await res.text();
    // Cloudflare requires an initial licence-agreement request for some Meta models.
    // Only send it when Cloudflare's response explicitly indicates an agreement/terms gate.
    if (/licen[cs]e|terms of use|must agree|agreement required|accept.*terms/i.test(detail)) {
      const agreement = await fetch(endpoint, {
        method: "POST",
        headers: requestHeaders,
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({ prompt: "agree" }),
      });
      if (!agreement.ok) {
        const agreementDetail = (await agreement.text()).slice(0, 350);
        throw new Error(`Cloudflare Vision licence acceptance failed (${agreement.status}): ${agreementDetail}`);
      }
      res = await fetch(endpoint, {
        method: "POST",
        headers: requestHeaders,
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify(requestBody),
      });
    } else {
      throw new Error(`Cloudflare Vision request failed (${res.status}): ${detail.slice(0, 500)}`);
    }
  }
  const payload = await res.json();
  const raw = payload?.result?.response ?? payload?.result?.description ?? payload?.response ?? "";
  if (typeof raw !== "string" || !raw.trim()) throw new Error("Cloudflare Vision returned an empty response.");
  return { ...normalizeInvoice(parseJson(raw)), provider_used: { provider: "Cloudflare Workers AI Vision", model } };
}

async function callOpenRouter(instructions: string, prompt = systemPrompt) {
  const key = Deno.env.get("OPENROUTER_API_KEY");
  if (!key) throw new Error("OpenRouter is not configured.");
  const model = Deno.env.get("OPENROUTER_MODEL") || "openrouter/free";
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://vsbil.com",
      "X-Title": "Vsbil Invoice",
    },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: prompt },
        { role: "user", content: instructions },
      ],
      temperature: 0.1,
      max_tokens: 1200,
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 500);
    throw new Error(`OpenRouter request failed (${res.status}): ${detail}`);
  }
  const result = await res.json();
  const content = result?.choices?.[0]?.message?.content;
  const raw = typeof content === "string" ? content :
    Array.isArray(content) ? content.map((part: { text?: string }) => part?.text ?? "").join("") :
    String(result?.choices?.[0]?.message?.reasoning ?? "");
  if (!raw) throw new Error("OpenRouter returned an empty response: " + JSON.stringify(result).slice(0, 350));
  return { ...normalizeInvoice(parseJson(raw)), provider_used: { provider: "OpenRouter", model } };
}

async function callCloudflare(instructions: string, prompt = systemPrompt) {
  const key = Deno.env.get("CLOUDFLARE_API_TOKEN");
  const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  if (!key || !accountId) throw new Error("Cloudflare Workers AI is not configured.");
  const model = Deno.env.get("CLOUDFLARE_MODEL") || "@cf/meta/llama-3.1-8b-instruct";
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: prompt },
        { role: "user", content: instructions },
      ],
      temperature: 0.1,
      max_tokens: 1200,
    }),
  });
  if (!res.ok) throw new Error(`Cloudflare Workers AI request failed (${res.status}).`);
  const result = await res.json();
  const raw = result?.choices?.[0]?.message?.content ?? "";
  if (!raw) throw new Error("Cloudflare Workers AI returned an empty response.");
  return { ...normalizeInvoice(parseJson(raw)), provider_used: { provider: "Cloudflare Workers AI", model } };
}

async function callGroq(instructions: string, prompt = systemPrompt) {
  const key = Deno.env.get("GROQ_API_KEY");
  if (!key) throw new Error("Groq is not configured.");
  const configuredModel = Deno.env.get("GROQ_MODEL") || "openai/gpt-oss-120b";
  const models = [...new Set([configuredModel, "openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"])];
  let lastError = "Groq returned no usable response.";
  for (const model of models) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: prompt },
          { role: "user", content: instructions },
        ],
        temperature: 0.1,
        ...(model.startsWith("openai/gpt-oss") ? { max_completion_tokens: 1600 } : { max_tokens: 1600 }),
      }),
    });
    if ([400, 404, 422].includes(res.status) && model !== models[models.length - 1]) {
      lastError = (await res.text()).slice(0, 500);
      continue;
    }
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 500);
      throw new Error(`Groq request failed (${res.status}) for ${model}: ${detail}`);
    }
    const result = await res.json();
    const content = result?.choices?.[0]?.message?.content;
    const raw = typeof content === "string" ? content :
      Array.isArray(content) ? content.map((part: { text?: string }) => part?.text ?? "").join("") : "";
    if (!raw) throw new Error("Groq returned an empty response.");
    return { ...normalizeInvoice(parseJson(raw)), provider_used: { provider: "Groq", model } };
  }
  throw new Error("Groq could not use the configured model; fallback detail: " + lastError);
}

const reviewPrompt = [
  "You are the proofreading assistant for Vsbil invoices.",
  "Proofread only the invoice item descriptions supplied. Identify clear spelling mistakes and obvious grammar/wording errors that affect readability.",
  "Do not change customer names, brands, product models, measurements, quantities, units, prices, trade terms, or local Ghanaian wording unless there is an unmistakable typo.",
  "Do not rewrite descriptions for style. Preserve their meaning exactly. If uncertain, return no correction.",
  "Return only JSON: {corrections:[{index:number,original:string,correction:string,reason:string}]}. Index is the zero-based item position.",
].join("\n");

function calculateInvoiceCheck(invoice: Record<string, unknown>) {
  const rawItems = Array.isArray(invoice.items) ? invoice.items.slice(0, 40) : [];
  const meterEnabled = invoice.meter_enabled === true && invoice.furniture !== true;
  const issues: string[] = [];
  let subtotal = 0;
  const lines = rawItems.map((entry, index) => {
    const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const description = text(item.description, 180);
    const qty = Number(item.qty);
    const unitPrice = Number(item.unit_price);
    const meter = Number(item.meter ?? 1);
    if (!description) issues.push(`Item ${index + 1} is missing a description.`);
    if (!Number.isFinite(qty) || qty <= 0) issues.push(`Item ${index + 1} has an invalid quantity.`);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) issues.push(`Item ${index + 1} has an invalid unit price.`);
    if (meterEnabled && (!Number.isFinite(meter) || meter <= 0)) issues.push(`Item ${index + 1} has an invalid meter value.`);
    const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
    const safePrice = Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0;
    const safeMeter = meterEnabled && Number.isFinite(meter) && meter > 0 ? meter : 1;
    const calculatedAmount = safeQty * safePrice * (meterEnabled ? safeMeter : 1);
    subtotal += calculatedAmount;
    const displayedAmount = Number(item.displayed_amount);
    if (Number.isFinite(displayedAmount) && Math.abs(displayedAmount - calculatedAmount) > 0.011) {
      issues.push(`Item ${index + 1} displayed amount differs from the independently calculated amount.`);
    }
    return {
      index,
      description,
      qty: safeQty,
      qty_unit: text(item.qty_unit, 32),
      unit_price: safePrice,
      meter: safeMeter,
      calculated_amount: Number(calculatedAmount.toFixed(2)),
    };
  });
  const workmanshipRaw = Number(invoice.workmanship ?? 0);
  const workmanship = Number.isFinite(workmanshipRaw) && workmanshipRaw >= 0 ? workmanshipRaw : 0;
  const discountRaw = Number(invoice.discount ?? 0);
  const discount = Number.isFinite(discountRaw) && discountRaw >= 0 ? discountRaw : 0;
  const beforeDiscount = subtotal + workmanship;
  const discountType = invoice.discount_type === "fixed" ? "fixed" : "percentage";
  const discountAmount = discountType === "percentage"
    ? beforeDiscount * (Math.min(discount, 100) / 100)
    : Math.min(discount, beforeDiscount);
  const calculatedTotal = Math.max(0, beforeDiscount - discountAmount);
  const displayedTotal = Number(invoice.displayed_total);
  if (Number.isFinite(displayedTotal) && Math.abs(displayedTotal - calculatedTotal) > 0.011) {
    issues.push("The displayed grand total differs from the independently calculated total.");
  }
  return {
    matches: issues.length === 0,
    issues,
    lines,
    subtotal: Number(subtotal.toFixed(2)),
    workmanship: Number(workmanship.toFixed(2)),
    discount_amount: Number(discountAmount.toFixed(2)),
    calculated_total: Number(calculatedTotal.toFixed(2)),
    displayed_total: Number.isFinite(displayedTotal) ? Number(displayedTotal.toFixed(2)) : 0,
  };
}

function normalizeCorrections(raw: Record<string, unknown>, descriptions: string[]) {
  const entries = Array.isArray(raw.corrections) ? raw.corrections : [];
  return entries.slice(0, 40).flatMap(entry => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    const index = Number(item.index);
    const original = text(item.original, 180);
    const correction = text(item.correction, 180);
    if (!Number.isInteger(index) || index < 0 || index >= descriptions.length) return [];
    if (original !== descriptions[index] || !correction || correction === original) return [];
    return [{ index, original, correction, reason: text(item.reason, 120) }];
  });
}

async function callGeminiReview(descriptions: string[]) {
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
        systemInstruction: { parts: [{ text: reviewPrompt }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify(descriptions.map((description, index) => ({ index, description }))) }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 900, responseMimeType: "application/json" },
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini proofreading failed (${res.status}).`);
  const result = await res.json();
  const raw = result?.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") ?? "";
  if (!raw) throw new Error("Gemini returned an empty proofreading response.");
  return normalizeCorrections(parseJson(raw), descriptions);
}


async function callOpenRouterReview(descriptions: string[]) {
  const key = Deno.env.get("OPENROUTER_API_KEY");
  if (!key) throw new Error("OpenRouter is not configured.");
  const model = Deno.env.get("OPENROUTER_MODEL") || "openrouter/free";
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://vsbil.com",
      "X-Title": "Vsbil Invoice",
    },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: reviewPrompt },
        { role: "user", content: JSON.stringify(descriptions.map((description, index) => ({ index, description }))) },
      ],
      temperature: 0.1,
      max_tokens: 900,
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter proofreading failed (${res.status}).`);
  const result = await res.json();
  const raw = result?.choices?.[0]?.message?.content ?? "";
  if (!raw) throw new Error("OpenRouter returned an empty proofreading response.");
  return normalizeCorrections(parseJson(raw), descriptions);
}

async function callCloudflareReview(descriptions: string[]) {
  const key = Deno.env.get("CLOUDFLARE_API_TOKEN");
  const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  if (!key || !accountId) throw new Error("Cloudflare Workers AI is not configured.");
  const model = Deno.env.get("CLOUDFLARE_MODEL") || "@cf/meta/llama-3.1-8b-instruct";
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: reviewPrompt },
        { role: "user", content: JSON.stringify(descriptions.map((description, index) => ({ index, description }))) },
      ],
      temperature: 0.1,
      max_tokens: 900,
    }),
  });
  if (!res.ok) throw new Error(`Cloudflare proofreading failed (${res.status}).`);
  const result = await res.json();
  const raw = result?.choices?.[0]?.message?.content ?? "";
  if (!raw) throw new Error("Cloudflare returned an empty proofreading response.");
  return normalizeCorrections(parseJson(raw), descriptions);
}

async function callGroqReview(descriptions: string[]) {
  const key = Deno.env.get("GROQ_API_KEY");
  if (!key) throw new Error("Groq is not configured.");
  const model = Deno.env.get("GROQ_MODEL") || "llama-3.3-70b-versatile";
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: reviewPrompt },
        { role: "user", content: JSON.stringify(descriptions.map((description, index) => ({ index, description }))) },
      ],
      temperature: 0.1,
      max_tokens: 1000,
    }),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 500);
    throw new Error(`Groq proofreading failed (${res.status}): ${detail}`);
  }
  const result = await res.json();
  const content = result?.choices?.[0]?.message?.content;
  const raw = typeof content === "string" ? content :
    Array.isArray(content) ? content.map((part: { text?: string }) => part?.text ?? "").join("") : "";
  if (!raw) throw new Error("Groq returned an empty proofreading response.");
  return normalizeCorrections(parseJson(raw), descriptions);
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
    if (!adminDb) return json({ error: "AI usage controls are not configured. Please contact support." }, 503);
    const operation = body.mode === "review" ? "review" : body.mode === "edit" ? "edit" : body.mode === "image_ocr" ? "image_ocr" : "generate";
    const { data: quotaRows, error: quotaError } = await adminDb
      .rpc("consume_ai_request", {
        p_user_id: authData.user.id,
        p_operation: operation,
        p_daily_limit: 10,
      });
    if (quotaError) {
      console.error("AI allowance check failed.", quotaError);
      return json({ error: "AI usage could not be verified. Please try again shortly." }, 503);
    }
    const quota = Array.isArray(quotaRows) ? quotaRows[0] : quotaRows;
    if (!quota?.allowed) {
      return json({
        error: "You have used today's 10 free AI requests. Your allowance resets at midnight UTC. You can add more AI requests with a future paid plan.",
        provider_status: "quota_exceeded",
        remaining: 0,
      }, 429);
    }
    if (body.mode === "image_ocr") {
      const image = body.image && typeof body.image === "object" ? body.image as Record<string, unknown> : {};
      const mimeType = String(image.mime_type || "");
      const base64 = String(image.data || "");
      if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
        return json({ error: "Please upload a JPG, PNG or WebP image." }, 400);
      }
      if (!base64 || base64.length > 10_000_000 || !/^[A-Za-z0-9+/=]+$/.test(base64)) {
        return json({ error: "The image is empty or too large. Choose a smaller, clearer photo and try again." }, 400);
      }
      let result: ReturnType<typeof normalizeInvoice> & { provider_used?: { provider: string; model: string } } | null = null;
      const providerErrors: string[] = [];
      try {
        result = await callGeminiImage(base64, mimeType);
      } catch (error) {
        providerErrors.push(error instanceof Error ? error.message : "Gemini Vision failed.");
        console.warn("Gemini Vision unavailable; trying Cloudflare Vision.", error);
      }
      if (!result && Deno.env.get("CLOUDFLARE_API_TOKEN") && Deno.env.get("CLOUDFLARE_ACCOUNT_ID")) {
        try {
          result = await callCloudflareImage(base64, mimeType);
        } catch (error) {
          providerErrors.push(error instanceof Error ? error.message : "Cloudflare Vision failed.");
          console.error("Cloudflare Vision fallback failed.", error);
        }
      }
      if (!result) {
        return json({
          error: providerErrors.length
            ? `All configured image-reading providers failed. ${providerErrors.join(" | ")}`
            : "No image-reading provider is configured. Add GEMINI_API_KEY or Cloudflare Workers AI credentials.",
          provider_status: "vision_unavailable",
        }, 503);
      }
      if (!result.invoice.items.length) {
        return json({ error: result.question || "No invoice item rows could be read. Retake the photo with the full table in focus." }, 422);
      }
      const uncertainItemFields = /description for item|quantity for|unit price for|M² value for/i.test(result.question);
      if (uncertainItemFields) {
        return json({ error: result.question || "Some handwritten item values are unclear. Retake the photo closer to the table." }, 422);
      }
      // Customer details may be added in the invoice form after import;
      // item descriptions, quantities and unit prices must be readable now.
      return json({ ...result, ready: true, question: "", remaining: quota?.remaining ?? null, unlimited: quota?.unlimited === true });
    }
    if (body.mode === "review") {
      const invoice = body.invoice && typeof body.invoice === "object" ? body.invoice as Record<string, unknown> : {};
      const rawItems = Array.isArray(invoice.items) ? invoice.items.slice(0, 40) : [];
      if (!rawItems.length) return json({ error: "Add at least one invoice item before checking." }, 400);
      const calculation = calculateInvoiceCheck(invoice);
      const descriptions = calculation.lines.map(line => line.description);
      let corrections: ReturnType<typeof normalizeCorrections> = [];
      let proofreadingAvailable = true;
      let proofreadingMessage = "";
      try {
        corrections = await callGeminiReview(descriptions);
      } catch (geminiError) {
        console.warn("Gemini proofreading unavailable; trying Groq.", geminiError);
        try {
          corrections = await callGroqReview(descriptions);
        } catch (groqError) {
          console.warn("Groq proofreading unavailable; trying OpenRouter.", groqError);
          try {
            corrections = await callOpenRouterReview(descriptions);
          } catch (openRouterError) {
            console.warn("OpenRouter proofreading unavailable; trying Cloudflare Workers AI.", openRouterError);
            try {
              corrections = await callCloudflareReview(descriptions);
            } catch (cloudflareError) {
              console.error("All proofreading providers failed.", cloudflareError);
              proofreadingAvailable = false;
              proofreadingMessage = "Arithmetic was checked, but spelling review is temporarily unavailable.";
            }
          }
        }
      }
      return json({
        calculation,
        corrections,
        proofreading_available: proofreadingAvailable,
        proofreading_message: proofreadingMessage,
      });
    }

    const instructions = text(body.instructions, 4000);
    if (instructions.length < 8) return json({ error: "Please provide more detail about the invoice." }, 400);
    if (instructions.length > 4000) return json({ error: "Instructions are too long." }, 400);

    let requestText = instructions;
    let requestPrompt = systemPrompt;
    if (body.mode === "edit") {
      const currentInvoice = body.invoice && typeof body.invoice === "object"
        ? body.invoice as Record<string, unknown>
        : null;
      if (!currentInvoice || !Array.isArray(currentInvoice.items)) {
        return json({ error: "The current invoice could not be read. Please reopen it and try again." }, 400);
      }
      requestPrompt = [
        "You are editing an existing Vsbil invoice in the live invoice editor.",
        "Apply only the changes explicitly requested by the user. Keep every other field and item unchanged.",
        "Support precise edits such as changing one item description, quantity, unit price, customer address, discount, and adding or removing items.",
        "A single instruction may request multiple operations together, such as editing an existing item's quantity and adding two new items. Perform every requested operation in the same response.",
        "For mixed edit-and-add requests, return the entire invoice with all requested edits applied and all new items appended. Never return only the new items or discard unchanged rows.",
        "Do not treat a request to add a new item as permission to overwrite an existing row. Do not treat a request to edit one item as permission to alter other rows.",
        "When the user asks to ADD, INCLUDE, INSERT, APPEND, or add another item, append each requested new item to the existing items array. Do not replace, rewrite, rename, reorder, or omit any existing item.",
        "For an add-item request, return every existing item exactly as supplied in CURRENT INVOICE JSON, followed by the new item rows. Do not return only the new rows.",
        "If the new item description, quantity, or unit price is missing, keep all known existing items and set ready=false with one concise question asking only for the missing information. Never invent a missing value.",
        "When changing or removing an existing item, identify it by its description and other supplied details; if more than one row could match, ask one concise question rather than guessing.",
        "Return the complete updated invoice object, not a patch, in the required JSON format.",
        "The invoice editor will calculate all totals locally. Do not calculate totals.",
        "Preserve show_meter_square and each item's meter value when present in the current invoice.",
        "Return ONLY valid JSON: {ready:boolean,question:string,invoice:{customer_name:string,customer_address:string,invoice_date:string,workmanship:number,discount:number,discount_type:'percentage'|'fixed',show_meter_square:boolean,items:[{item:string,qty:number,qty_unit:string,price:number,meter:number}]}}.",
      ].join("\n");
      requestText = "CURRENT INVOICE JSON:\n" + JSON.stringify(currentInvoice) +
        "\n\nUSER'S EXACT EDIT INSTRUCTIONS:\n" + instructions;
    }

    try {
      const result = await callGemini(requestText, requestPrompt);
      return json({ ...result, remaining: quota?.remaining ?? null, unlimited: quota?.unlimited === true });
    } catch (geminiError) {
      console.warn("Gemini invoice generation unavailable; trying Groq.", geminiError);
      try {
        const result = await callGroq(requestText, requestPrompt);
        return json({ ...result, remaining: quota?.remaining ?? null, unlimited: quota?.unlimited === true });
      } catch (groqError) {
        console.warn("Groq invoice generation unavailable; trying OpenRouter.", groqError);
        try {
          const result = await callOpenRouter(requestText, requestPrompt);
          return json({ ...result, remaining: quota?.remaining ?? null, unlimited: quota?.unlimited === true });
        } catch (openRouterError) {
          console.warn("OpenRouter unavailable.", openRouterError);
          const cloudflareConfigured = !!(Deno.env.get("CLOUDFLARE_API_TOKEN") && Deno.env.get("CLOUDFLARE_ACCOUNT_ID"));
          if (cloudflareConfigured) {
            try {
              const result = await callCloudflare(requestText, requestPrompt);
              return json({ ...result, remaining: quota?.remaining ?? null, unlimited: quota?.unlimited === true });
            } catch (cloudflareError) {
              console.warn("Cloudflare Workers AI unavailable.", cloudflareError);
            }
          }
          console.error("All configured invoice AI providers failed.");
          return json({
            error: "The AI invoice service could not reach an available provider. You can still create the invoice manually. Please try AI again in a moment.",
            provider_status: "unavailable",
          }, 503);
        }
      }
    }
  } catch (error) {
    console.error("invoice-assistant error:", error);
    return json({ error: error instanceof Error ? error.message : "Could not prepare invoice." }, 500);
  }
});
