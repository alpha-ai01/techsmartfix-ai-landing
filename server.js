import express from "express";
import { ingestKnowledgeUpdate, retrieveRelevantChunks } from "./rag-service.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.status(200).json({ ok: true, service: "techsmartfix-rag-backend" });
});

app.post("/api/knowledge/update", async (req, res) => {
  try {
    // ตรวจสอบ Shared Secret ที่ส่งมาจาก Cloudflare Email Worker
    const expectedSecret = process.env.RAG_UPDATE_SECRET;
    if (expectedSecret) {
      const receivedSecret = req.get("x-webhook-secret") || "";
      if (receivedSecret !== expectedSecret) {
        return res.status(401).json({ ok: false, error: "Unauthorized webhook secret" });
      }
    }

    const { source, from, category, title, content } = req.body || {};
    if (!content || typeof content !== "string" || !content.trim()) {
      return res.status(400).json({ ok: false, error: "Missing required field: content" });
    }

    const result = await ingestKnowledgeUpdate({
      source: source || "email_worker",
      from: from || "",
      category: category || "general",
      title: title || "อัปเดตข้อมูลฐานความรู้",
      content,
      apiKey: process.env.GEMINI_API_KEY,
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

// ตัวอย่าง Endpoint ทดสอบดึงบริบท RAG สำหรับนำไปประกอบ Prompt ของ LLM
app.post("/api/rag/query", async (req, res) => {
  try {
    const { query, topK } = req.body || {};
    if (!query || typeof query !== "string" || !query.trim()) {
      return res.status(400).json({ ok: false, error: "Missing required field: query" });
    }
    const matches = await retrieveRelevantChunks(query.trim(), Number(topK) || 4);
    return res.status(200).json({ ok: true, matches });
  } catch (err) {
    if (err.code === "QUOTA_EXHAUSTED" || err.status === 429) {
      return res.status(429).json({ ok: false, error: "Quota exhausted (429 / RESOURCE_EXHAUSTED)" });
    }
    console.error("POST /api/rag/query error:", err);
    return res.status(500).json({ ok: false, error: "Internal server error" });
  }
});

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
