import http from "node:http";
import https from "node:https";
import { URL } from "node:url";

const PORT = Number(process.env.PORT || 10000);
const rawTarget = process.env.SUPABASE_URL;
if (!rawTarget) throw new Error("SUPABASE_URL is required.");

const target = new URL(rawTarget);
if (target.protocol !== "https:" || !target.hostname.endsWith(".supabase.co")) {
  throw new Error("SUPABASE_URL must be an HTTPS Supabase project URL.");
}

const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || "https://vsbil.netlify.app")
    .split(",").map((value) => value.trim()).filter(Boolean)
);

const allowedPrefixes = [
  "/rest/v1",
  "/auth/v1",
  "/storage/v1",
  "/functions/v1",
  "/realtime/v1",
  "/graphql/v1"
];
const allowedMethods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
const buckets = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MINUTE || 300);

function isAllowedPath(pathname) {
  return allowedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(prefix + "/"));
}

function getClientKey(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length) {
    return forwarded.split(",")[0].trim().slice(0, 80);
  }
  return req.socket.remoteAddress || "unknown";
}

function rateLimited(req) {
  const now = Date.now();
  const key = getClientKey(req);
  const current = buckets.get(key);
  if (!current || now - current.start >= RATE_WINDOW_MS) {
    buckets.set(key, { start: now, count: 1 });
    return false;
  }
  current.count += 1;
  return current.count > RATE_LIMIT;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (now - bucket.start >= RATE_WINDOW_MS) buckets.delete(key);
  }
}, 5 * RATE_WINDOW_MS).unref();

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cache-Control", "no-store");
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (!allowedOrigins.has(origin)) return false;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Accept,Authorization,Content-Type,apikey,cache-control,content-profile,prefer,range,accept-profile,x-application,x-client-info,x-client-version,x-supabase-api-version,x-upsert"
  );
  res.setHeader("Access-Control-Expose-Headers", "Content-Range,Preference-Applied");
  res.setHeader("Access-Control-Max-Age", "600");
  return true;
}

function cleanRequestHeaders(headers, originalHost) {
  const result = { ...headers };
  for (const name of ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "upgrade"]) {
    delete result[name];
  }
  result.host = target.host;
  result["x-forwarded-host"] = originalHost || "";
  result["x-forwarded-proto"] = "https";
  return result;
}

function cleanResponseHeaders(headers) {
  const result = { ...headers };
  for (const name of ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization"]) {
    delete result[name];
  }
  return result;
}

function sendJson(res, status, body) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  setSecurityHeaders(res);

  const pathname = new URL(req.url || "/", "http://gateway.local").pathname;
  // Apply CORS before health routes too, so the browser support page can
  // verify the live Render service from the approved Vsbil frontend origin.
  if (!applyCors(req, res)) return sendJson(res, 403, { error: "Origin is not allowed." });
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  if (pathname === "/" || pathname === "/healthz" || pathname === "/health") {
    if (req.method !== "GET" && req.method !== "HEAD") return sendJson(res, 405, { error: "Method not allowed." });
    return sendJson(res, 200, {
      status: "ok",
      service: "vsbil-backend-gateway",
      timestamp: new Date().toISOString(),
      upstream: target.hostname
    });
  }
  if (!allowedMethods.has(req.method)) return sendJson(res, 405, { error: "Method not allowed." });
  if (!isAllowedPath(pathname)) return sendJson(res, 404, { error: "Unknown backend route." });
  if (rateLimited(req)) return sendJson(res, 429, { error: "Too many requests. Please try again shortly." });

  const upstream = https.request({
    protocol: target.protocol,
    hostname: target.hostname,
    port: target.port || 443,
    method: req.method,
    path: req.url,
    headers: cleanRequestHeaders(req.headers, req.headers.host),
    timeout: 120_000
  }, (upstreamRes) => {
    const headers = cleanResponseHeaders(upstreamRes.headers);
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      headers["access-control-allow-origin"] = origin;
      headers.vary = "Origin";
      headers["access-control-expose-headers"] = "Content-Range,Preference-Applied";
    }
    res.writeHead(upstreamRes.statusCode || 502, upstreamRes.statusMessage, headers);
    upstreamRes.pipe(res);
  });

  upstream.on("timeout", () => upstream.destroy(new Error("Upstream request timed out.")));
  upstream.on("error", (error) => {
    console.error("Supabase upstream request failed:", error.message);
    sendJson(res, 502, { error: "The application data service is temporarily unavailable." });
  });
  req.on("aborted", () => upstream.destroy());
  req.pipe(upstream);
});

server.on("upgrade", (req, socket, head) => {
  const pathname = new URL(req.url || "/", "http://gateway.local").pathname;
  const origin = req.headers.origin;
  if (!isAllowedPath(pathname) || !pathname.startsWith("/realtime/v1")) {
    socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    return;
  }
  if (origin && !allowedOrigins.has(origin)) {
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    return;
  }

  const upstream = https.request({
    protocol: target.protocol,
    hostname: target.hostname,
    port: target.port || 443,
    method: "GET",
    path: req.url,
    headers: {
      ...cleanRequestHeaders(req.headers, req.headers.host),
      connection: "Upgrade",
      upgrade: "websocket"
    }
  });

  upstream.on("upgrade", (upstreamRes, upstreamSocket, upstreamHead) => {
    const statusLine = `HTTP/${upstreamRes.httpVersion} ${upstreamRes.statusCode} ${upstreamRes.statusMessage}\r\n`;
    let responseHeaders = "";
    for (let i = 0; i < upstreamRes.rawHeaders.length; i += 2) {
      responseHeaders += `${upstreamRes.rawHeaders[i]}: ${upstreamRes.rawHeaders[i + 1]}\r\n`;
    }
    socket.write(statusLine + responseHeaders + "\r\n");
    if (upstreamHead?.length) socket.write(upstreamHead);
    if (head?.length) upstreamSocket.write(head);
    upstreamSocket.pipe(socket);
    socket.pipe(upstreamSocket);
    socket.on("error", () => upstreamSocket.destroy());
    upstreamSocket.on("error", () => socket.destroy());
  });

  upstream.on("response", (upstreamRes) => {
    socket.end(`HTTP/1.1 ${upstreamRes.statusCode || 502} Upstream Error\r\nConnection: close\r\n\r\n`);
  });
  upstream.on("error", (error) => {
    console.error("Supabase realtime upgrade failed:", error.message);
    socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
  });
  upstream.end();
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Vsbil backend gateway listening on port ${PORT}`);
});

process.on("SIGTERM", () => server.close(() => process.exit(0)));
process.on("SIGINT", () => server.close(() => process.exit(0)));
