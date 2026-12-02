import assert from "node:assert/strict";
import test from "node:test";
import { checkFirestoreReadiness } from "../rag-service.js";

function firestoreWithGet(get) {
  return {
    collection() {
      return {
        limit() {
          return { get };
        },
      };
    },
  };
}

test("readiness returns success for a Firestore mock", async () => {
  const result = await checkFirestoreReadiness({
    timeoutMs: 250,
    firestore: firestoreWithGet(async () => ({ size: 1 })),
  });
  assert.deepEqual(result, { ok: true });
});

test("readiness returns a redacted unavailable result for a Firestore error", async () => {
  const result = await checkFirestoreReadiness({
    timeoutMs: 250,
    firestore: firestoreWithGet(async () => {
      throw new Error("sensitive provider detail");
    }),
  });
  assert.deepEqual(result, { ok: false });
  assert.doesNotMatch(JSON.stringify(result), /sensitive|provider|detail/);
});

test("readiness completes within the bounded timeout", async () => {
  const started = Date.now();
  const result = await checkFirestoreReadiness({
    timeoutMs: 250,
    firestore: firestoreWithGet(() => new Promise(() => {})),
  });
  assert.equal(result.ok, false);
  assert.ok(Date.now() - started < 1_000);
});

test("readiness returns unavailable for malformed credential configuration", async () => {
  const original = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "{not-json}";
  try {
    const result = await checkFirestoreReadiness({ timeoutMs: 250 });
    assert.deepEqual(result, { ok: false });
  } finally {
    if (original === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = original;
  }
});
