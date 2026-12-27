import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => probe.once("error", reject).listen(0, "127.0.0.1", resolve));
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

test("gateway health, CORS and route guard", async (t) => {
  const port = await freePort();
  const child = spawn(process.execPath, ["server.js"], {
    env: {
      ...process.env,
      PORT: String(port),
      SUPABASE_URL: "https://test-project.supabase.co",
      ALLOWED_ORIGINS: "https://vsbil.netlify.app"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  child.stdout.on("data", (chunk) => output += chunk.toString());
  child.stderr.on("data", (chunk) => output += chunk.toString());

  t.after(() => {
    if (child.exitCode === null) child.kill("SIGTERM");
  });

  let ready = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/healthz`);
      if (response.ok) { ready = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(ready, true, `server did not become ready: ${output}`);

  const health = await fetch(`http://127.0.0.1:${port}/healthz`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).service, "vsbil-backend-gateway");

  const browserHealth = await fetch(`http://127.0.0.1:${port}/healthz`, {
    headers: { Origin: "https://vsbil.netlify.app" }
  });
  assert.equal(browserHealth.status, 200);
  assert.equal(browserHealth.headers.get("access-control-allow-origin"), "https://vsbil.netlify.app");

  const blockedHealth = await fetch(`http://127.0.0.1:${port}/healthz`, {
    headers: { Origin: "https://attacker.example" }
  });
  assert.equal(blockedHealth.status, 403);

  const unknown = await fetch(`http://127.0.0.1:${port}/admin/secrets`);
  assert.equal(unknown.status, 404);

  const blocked = await fetch(`http://127.0.0.1:${port}/rest/v1/invoices`, {
    headers: { Origin: "https://attacker.example" }
  });
  assert.equal(blocked.status, 403);

  const preflight = await fetch(`http://127.0.0.1:${port}/rest/v1/invoices`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://vsbil.netlify.app",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "x-application,authorization,apikey,content-type"
    }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "https://vsbil.netlify.app");
  assert.match(preflight.headers.get("access-control-allow-headers") || "", /x-application/i);
});
