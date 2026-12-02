import assert from "node:assert/strict";
import test from "node:test";
import {
  generateChatResponse,
  generateEmbedding,
  keywordSimilarity,
  isEmbeddingLocationError,
} from "../rag-service.js";

test("only precise location unsupported 400 errors are classified for keyword fallback", () => {
  assert.equal(
    isEmbeddingLocationError({ status: 400, message: "Location is not supported for this model" }),
    true
  );
  assert.equal(
    isEmbeddingLocationError({ status: 400, message: "Invalid argument: model not found" }),
    false
  );
  assert.equal(isEmbeddingLocationError({ status: 404, message: "Location is not supported" }), false);
});

test("embedding errors preserve the Gemini HTTP status and response body", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response('{"error":{"code":404,"message":"Unsupported embedding model"}}', {
      status: 404,
    });

  try {
    await assert.rejects(
      generateEmbedding("คำถาม", "test-api-key"),
      (error) =>
        error.status === 404 &&
        error.message.includes("Unsupported embedding model")
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("keyword similarity retrieves matching Thai and English terms", () => {
  const relevant = keywordSimilarity(
    "ซ่อมหน้าจอ iPhone",
    "บริการซ่อมหน้าจอ iPhone เปลี่ยนจอและตรวจเช็กเครื่อง"
  );
  const unrelated = keywordSimilarity(
    "ซ่อมหน้าจอ iPhone",
    "บริการจัดส่งสินค้าและอุปกรณ์เสริม"
  );

  assert.ok(relevant > unrelated);
});

test("chat falls back once from Gemini 3.5 Flash Lite to 3.1 Flash Lite on quota", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    if (requests.length === 1) {
      return new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 });
    }
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: "ตอบจากข้อมูล RAG" }] } }],
      }),
      { status: 200 }
    );
  };

  try {
    const reply = await generateChatResponse("คำถาม", "บริบท RAG", "test-api-key");
    assert.equal(reply, "ตอบจากข้อมูล RAG");
    assert.deepEqual(
      requests.map(({ url }) => url.match(/models\/([^:]+):/)[1]),
      ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]
    );
    assert.equal(requests[0].options.headers["x-goog-api-key"], "test-api-key");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat does not retry when the fallback model is also quota exhausted", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    return new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 });
  };

  try {
    await assert.rejects(
      generateChatResponse("คำถาม", "บริบท RAG", "test-api-key"),
      (error) => error.code === "QUOTA_EXHAUSTED"
    );
    assert.equal(requests.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("chat falls back when Gemini reports RESOURCE_EXHAUSTED without HTTP 429", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) {
      return new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 503 });
    }
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: "ตอบสำรอง" }] } }],
      }),
      { status: 200 }
    );
  };

  try {
    assert.equal(await generateChatResponse("คำถาม", "บริบท", "test-api-key"), "ตอบสำรอง");
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
