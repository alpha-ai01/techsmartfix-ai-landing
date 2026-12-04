import { timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import express from "express";
import rateLimit from "express-rate-limit";
import {
  generateGroundedAnswer,
  ingestKnowledgeUpdate,
  NO_RAG_ANSWER,
  retrieveRelevantChunks,
  checkFirestoreReadiness,
  getUsageMetrics,
  recordChatMetric,
  recordKnowledgeUpdateMetric,
} from "./rag-service.js";

const app = express();
app.set("trust proxy", 1);
const PORT = process.env.PORT || 3000;
const siteOrigins = ["https://techsmartfix-it.org", "https://www.techsmartfix-it.org"];
const allowedOrigins = new Set(
  [...siteOrigins, ...(process.env.CORS_ORIGINS || "").split(",")]
    .map((origin) => origin.trim())
    .filter(Boolean)
);
const quotaFallback =
  "ขออภัยครับ ขณะนี้ระบบตอบคำถามเต็มโควตาชั่วคราว กรุณาลองใหม่ภายหลังหรือติดต่อทีมงาน";
const geminiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, reply: NO_RAG_ANSWER, fallback: true, source: "none" },
});
const metricsRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: "Too many metrics requests" },
});

app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Webhook-Secret");
    res.setHeader("Access-Control-Max-Age", "600");
  }
  if (req.method === "OPTIONS") {
    return origin && allowedOrigins.has(origin) ? res.sendStatus(204) : res.sendStatus(403);
  }
  return next();
});
app.use(express.json({ limit: "1mb" }));

app.get("/health/live", (_req, res) => {
  res.status(200).json({ ok: true, service: "techsmartfix-rag-backend", status: "live" });
});

app.get("/health", (_req, res) => {
  res.status(200).json({ ok: true, service: "techsmartfix-rag-backend", status: "live" });
});

app.get("/api/metrics", metricsRateLimit, async (_req, res) => {
  const metrics = await getUsageMetrics({ firestore: app.locals.metricsFirestore });
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ ok: true, metrics });
});

app.get("/health/ready", async (_req, res) => {
  try {
    const result = await checkFirestoreReadiness();
    res.status(result.ok ? 200 : 503).json({
      ok: result.ok,
      service: "techsmartfix-rag-backend",
      checks: {
        firestore: result.ok ? "ready" : "unavailable",
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        webhookConfigured: Boolean(process.env.RAG_UPDATE_SECRET),
      },
    });
  } catch {
    res.status(503).json({
      ok: false,
      service: "techsmartfix-rag-backend",
      checks: { firestore: "unavailable", geminiConfigured: Boolean(process.env.GEMINI_API_KEY), webhookConfigured: Boolean(process.env.RAG_UPDATE_SECRET) },
    });
  }
});

app.post("/api/knowledge/update", async (req, res) => {
  try {
    const expectedSecret = process.env.RAG_UPDATE_SECRET;
    if (!expectedSecret) {
      return res.status(503).json({ ok: false, error: "Update endpoint is not configured" });
    }

    const expected = Buffer.from(expectedSecret);
    const received = Buffer.from(req.get("x-webhook-secret") || "");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      return res.status(401).json({ ok: false, error: "Unauthorized webhook secret" });
    }

    const { from, category, title, content } = req.body || {};
    if (typeof content !== "string" || !content.trim()) {
      return res.status(400).json({ ok: false, error: "Missing required field: content" });
    }
    if (content.length > 50_000) {
      return res.status(413).json({ ok: false, error: "Knowledge update exceeds the size limit" });
    }

    const result = await ingestKnowledgeUpdate({
      source: "email_worker",
      from: typeof from === "string" ? from.trim().slice(0, 320) : "",
      category:
        typeof category === "string" && category.trim()
          ? category.trim().slice(0, 100)
          : "general",
      title:
        typeof title === "string" && title.trim()
          ? title.trim().slice(0, 200)
          : "อัปเดตข้อมูลฐานความรู้",
      content,
      apiKey: process.env.GEMINI_API_KEY,
    });

    void recordKnowledgeUpdateMetric(result.chunks_saved, {
      firestore: app.locals.metricsFirestore,
    });
    return res.status(200).json({ ok: true, data: result });
  } catch (err) {
    if (err.code === "QUOTA_EXHAUSTED" || err.status === 429) {
      return res.status(429).json({
        ok: false,
        error: "Quota exhausted (429 / RESOURCE_EXHAUSTED). Retries halted.",
      });
    }
    console.error("POST /api/knowledge/update error:", err);
    return res.status(500).json({ ok: false, error: "Internal server error" });
  }
});

app.post("/api/demo-chat", geminiRateLimit, async (req, res) => {
  const message = req.body?.message;
  if (typeof message !== "string" || !message.trim() || message.length > 2_000) {
    return res.status(400).json({
      ok: false,
      reply: NO_RAG_ANSWER,
      error: "Invalid message",
      source: "none",
    });
  }

  const startedAt = Date.now();
  try {
    const result = await generateGroundedAnswer(message.trim());
    void recordChatMetric({
      grounded: result.fallback !== true,
      latencyMs: Date.now() - startedAt,
      firestore: app.locals.metricsFirestore,
    });
    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    void recordChatMetric({
      grounded: false,
      latencyMs: Date.now() - startedAt,
      firestore: app.locals.metricsFirestore,
    });
    if (err.code === "QUOTA_EXHAUSTED" || err.status === 429) {
      return res.status(200).json({
        ok: true,
        reply: quotaFallback,
        sources: [],
        fallback: true,
        source: "none",
      });
    }
    console.error("POST /api/demo-chat failed:", {
      message: err.message,
      status: err.status,
      stack: err.stack,
    });
    return res.status(503).json({
      ok: false,
      reply: NO_RAG_ANSWER,
      fallback: true,
      source: "none",
    });
  }
});

app.post("/api/rag/query", (_req, res) =>
  res.status(404).json({ ok: false, error: "Endpoint disabled" })
);

export { app };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = app.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
  });
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, () => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(1), 10_000).unref();
    });
  }
}
