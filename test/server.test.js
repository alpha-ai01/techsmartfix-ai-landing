import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";

const originalCorsOrigins = process.env.CORS_ORIGINS;
process.env.CORS_ORIGINS = "https://preview.techsmartfix-it.org";
const { app } = await import("../server.js");
if (originalCorsOrigins === undefined) {
  delete process.env.CORS_ORIGINS;
} else {
  process.env.CORS_ORIGINS = originalCorsOrigins;
}

let server;
let baseUrl;

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test("health endpoint responds without contacting external services", async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.RAG_UPDATE_SECRET;
  delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

  for (const path of ["/health", "/health/live"]) {
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.status, "live");
  }
});

test("liveness and readiness endpoints are separate", async () => {
  const live = await fetch(`${baseUrl}/health/live`);
  assert.equal(live.status, 200);
  assert.equal((await live.json()).ok, true);

  const ready = await fetch(`${baseUrl}/health/ready`);
  const readyData = await ready.json();
  assert.ok([200, 503].includes(ready.status));
  assert.equal(typeof readyData.ok, "boolean");
  assert.doesNotMatch(JSON.stringify(readyData), /PRIVATE KEY|credential|stack|service account/i);
});

test("backend allows the canonical and configured web origins", async () => {
  for (const origin of [
    "https://techsmartfix-it.org",
    "https://www.techsmartfix-it.org",
    "https://preview.techsmartfix-it.org",
  ]) {
    const allowed = await fetch(`${baseUrl}/api/demo-chat`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
      },
    });
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers.get("access-control-allow-origin"), origin);
  }

  const denied = await fetch(`${baseUrl}/api/demo-chat`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://attacker.example",
      "Access-Control-Request-Method": "POST",
    },
  });
  assert.equal(denied.status, 403);
});

test("knowledge update rejects absent and invalid shared secrets", async () => {
  process.env.RAG_UPDATE_SECRET = "test-secret";
  const wrongSecret = await fetch(`${baseUrl}/api/knowledge/update`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-webhook-secret": "wrong-secret" },
    body: JSON.stringify({ content: "test" }),
  });
  assert.equal(wrongSecret.status, 401);

  delete process.env.RAG_UPDATE_SECRET;
  const noSecret = await fetch(`${baseUrl}/api/knowledge/update`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: "test" }),
  });
  assert.equal(noSecret.status, 503);
});

test("knowledge update halts on one Gemini quota response without a Firestore write", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  process.env.RAG_UPDATE_SECRET = "test-secret";
  process.env.GEMINI_API_KEY = "test-key";
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 });
  };

  try {
    const response = await originalFetch(`${baseUrl}/api/knowledge/update`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-webhook-secret": "test-secret" },
      body: JSON.stringify({ content: "quota probe" }),
    });
    assert.equal(response.status, 429);
    assert.equal(calls, 1);
    assert.equal((await response.json()).ok, false);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.GEMINI_API_KEY;
    delete process.env.RAG_UPDATE_SECRET;
  }
});

test("demo chat stops after one quota response and returns a safe fallback", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  process.env.GEMINI_API_KEY = "test-key";
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 });
  };

  try {
    const response = await originalFetch(`${baseUrl}/api/demo-chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "What is in the knowledge base?" }),
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(calls, 1);
    assert.equal(data.fallback, true);
    assert.equal(data.source, "none");
    assert.match(data.reply, /โควตา/);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.GEMINI_API_KEY;
  }
});
