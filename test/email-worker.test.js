import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.js";

const rawEmail = [
  "From: owner@example.org",
  "To: update@techsmartfix-it.org",
  "Subject: [RAG-UPDATE][catalog] Battery replacement",
  "MIME-Version: 1.0",
  'Content-Type: multipart/mixed; boundary="update-boundary"',
  "",
  "--update-boundary",
  'Content-Type: text/plain; charset="utf-8"',
  "",
  "Category: catalog",
  "Title: Battery replacement",
  "---",
  "Use the approved battery model.",
  "--update-boundary",
  'Content-Type: text/plain; name="details.txt"',
  'Content-Disposition: attachment; filename="details.txt"',
  "Content-Transfer-Encoding: base64",
  "",
  "QXR0YWNobWVudCBkZXRhaWxzLg==",
  "--update-boundary--",
  "",
].join("\r\n");

test("email worker sends parsed message and text attachments with its secret", async () => {
  const originalFetch = globalThis.fetch;
  let request;
  const rejects = [];
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return new Response(
      JSON.stringify({ ok: true, data: { batch_id: "test-batch-id" } }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  try {
    await worker.email(
      {
        from: "owner@example.org",
        raw: new Blob([rawEmail]).stream(),
        rawSize: new TextEncoder().encode(rawEmail).length,
        setReject: (reason) => rejects.push(reason),
      },
      {
        ALLOWED_SENDERS: "owner@example.org",
        RAG_UPDATE_URL: "https://techsmartfix-ai-landing.onrender.com/api/knowledge/update",
        RAG_UPDATE_SECRET: "test-secret",
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(rejects.length, 0);
  assert.equal(request.url, "https://techsmartfix-ai-landing.onrender.com/api/knowledge/update");
  assert.equal(request.options.headers["x-webhook-secret"], "test-secret");
  assert.deepEqual(JSON.parse(request.options.body), {
    source: "email_worker",
    from: "owner@example.org",
    category: "catalog",
    title: "Battery replacement",
    content: "Use the approved battery model.\n\n[ไฟล์แนบ: details.txt]\nAttachment details.",
  });
});

test("email worker rejects an empty sender allowlist without forwarding", async () => {
  const rejects = [];
  await worker.email(
    {
      from: "owner@example.org",
      raw: new Blob(["unused"]).stream(),
      rawSize: 6,
      setReject: (reason) => rejects.push(reason),
    },
    {
      ALLOWED_SENDERS: "",
      RAG_UPDATE_URL: "https://techsmartfix-ai-landing.onrender.com/api/knowledge/update",
      RAG_UPDATE_SECRET: "test-secret",
    }
  );
  assert.deepEqual(rejects, ["Email worker is not configured"]);
});
