import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { app } from "../server.js";
import {
  getUsageMetrics,
  recordChatMetric,
  recordKnowledgeUpdateMetric,
} from "../rag-service.js";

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

function metricsFirestore() {
  const lastKnowledgeUpdateAt = new Date("2026-12-01T10:00:00.000Z");
  let latestHour;
  const hourlyCollection = {
    where(_field, operator, value) {
      if (operator === "<=") latestHour = value;
      return this;
    },
    orderBy() {
      return this;
    },
    get: async () => ({
      forEach(callback) {
        const key = latestHour.slice(0, 13).replace(/[-T]/g, "");
        callback({
          id: key,
          exists: true,
          data: () => ({
            requests: 4,
            groundedHits: 3,
            fallbackCount: 1,
            googleSearchCount: 1,
            noEvidenceCount: 0,
          }),
        });
      },
    }),
  };
  return {
    collection(name) {
      if (name === "rag_knowledge") {
        return { count: () => ({ get: async () => ({ data: () => ({ count: 42 }) }) }) };
      }
      return {
        doc(id) {
          if (id === "summary") {
            return {
              get: async () => ({
                exists: true,
                data: () => ({
                  totalChatRequests: 12,
                  groundedHits: 9,
                  fallbackCount: 3,
                  googleSearchCount: 2,
                  noEvidenceCount: 1,
                  totalResponseLatencyMs: 6_000,
                  knowledgeUpdates: 2,
                  lastKnowledgeUpdateAt,
                  chatText: "private message should never be returned",
                  email: "private@example.com",
                }),
              }),
            };
          }
          return {
            collection: () => hourlyCollection,
          };
        },
      };
    },
  };
}

test("GET /api/metrics returns sanitized aggregate usage with CORS headers", async () => {
  const previousFirestore = app.locals.metricsFirestore;
  app.locals.metricsFirestore = metricsFirestore();
  try {
    const response = await fetch(`${baseUrl}/api/metrics`, {
      headers: { Origin: "https://techsmartfix-it.org" },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://techsmartfix-it.org");
    assert.equal(response.headers.get("cache-control"), "no-store");
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.metrics.totalChatRequests, 12);
    assert.equal(body.metrics.groundedHits, 9);
    assert.equal(body.metrics.fallbackCount, 3);
    assert.equal(body.metrics.googleSearchCount, 2);
    assert.equal(body.metrics.noEvidenceCount, 1);
    assert.equal(body.metrics.averageResponseLatencyMs, 500);
    assert.equal(body.metrics.groundedHitRate, 75);
    assert.equal(body.metrics.knowledgeChunks, 42);
    assert.equal(body.metrics.knowledgeUpdates, 2);
    assert.equal(body.metrics.lastKnowledgeUpdateAt, "2026-12-01T10:00:00.000Z");
    assert.equal(body.metrics.buckets.length, 24);
    assert.deepEqual(body.metrics.buckets.at(-1), {
      hour: body.metrics.buckets.at(-1).hour,
      requests: 4,
      groundedHits: 3,
      fallbackCount: 1,
      googleSearchCount: 1,
      noEvidenceCount: 0,
    });
    assert.doesNotMatch(JSON.stringify(body), /private message|private@example\.com/);
  } finally {
    app.locals.metricsFirestore = previousFirestore;
  }
});

test("metric recording persists aggregates and serves in-memory fallback on read failure", async () => {
  const writes = [];
  const firestore = {
    batch: () => ({
      set(reference, data) {
        writes.push({ path: reference.path, data });
      },
      commit: async () => {},
    }),
    collection: (name) => ({
      doc: (id) => ({
        path: `${name}/${id}`,
        collection: () => ({ doc: (key) => ({ path: `${name}/${id}/buckets/${key}` }) }),
      }),
    }),
  };
  const now = new Date("2026-12-04T12:34:00.000Z");

  await recordChatMetric({ grounded: true, latencyMs: 120, now, firestore });
  await recordChatMetric({ source: "google_search", latencyMs: 280, now, firestore });
  await recordChatMetric({ source: "none", latencyMs: 100, now, firestore });
  await recordKnowledgeUpdateMetric(5, { now, firestore });

  assert.equal(writes.length, 7);
  assert.ok(writes.some(({ path }) => path === "rag_metrics/summary"));
  assert.ok(writes.some(({ path }) => path.startsWith("rag_metrics/hourly/buckets/")));
  assert.ok(writes.some(({ data }) => data.knowledgeUpdates));

  const fallbackMetrics = await getUsageMetrics({
    now,
    firestore: { collection: () => { throw new Error("unavailable"); } },
  });
  assert.equal(fallbackMetrics.totalChatRequests, 3);
  assert.equal(fallbackMetrics.groundedHits, 1);
  assert.equal(fallbackMetrics.fallbackCount, 2);
  assert.equal(fallbackMetrics.googleSearchCount, 1);
  assert.equal(fallbackMetrics.noEvidenceCount, 1);
  assert.equal(fallbackMetrics.averageResponseLatencyMs, 167);
  assert.equal(fallbackMetrics.knowledgeUpdates, 1);
  assert.equal(fallbackMetrics.knowledgeChunks, 5);
  assert.equal(fallbackMetrics.lastKnowledgeUpdateAt, now.toISOString());
  assert.equal(fallbackMetrics.buckets.at(-1).requests, 3);
  assert.equal(fallbackMetrics.buckets.at(-1).googleSearchCount, 1);
  assert.equal(fallbackMetrics.buckets.at(-1).noEvidenceCount, 1);
});

test("failed metric writes are included alongside persisted aggregates", async () => {
  const firestore = {
    batch: () => ({
      set() {},
      commit: async () => {
        throw new Error("Firestore unavailable");
      },
    }),
    collection: () => ({ doc: () => ({}) }),
  };
  const now = new Date();
  await recordChatMetric({ grounded: true, latencyMs: 50, now, firestore });

  const metrics = await getUsageMetrics({ firestore: metricsFirestore(), now });
  assert.equal(metrics.totalChatRequests, 13);
  assert.equal(metrics.groundedHits, 10);
  assert.equal(metrics.fallbackCount, 3);
  assert.equal(metrics.googleSearchCount, 2);
  assert.equal(metrics.noEvidenceCount, 1);
  assert.equal(metrics.averageResponseLatencyMs, 465);
  assert.equal(metrics.buckets.at(-1).requests, 5);
});
