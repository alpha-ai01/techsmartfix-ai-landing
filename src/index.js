import crypto from "node:crypto";
import express from "express";
import { askGemini } from "./gemini.js";

const app = express();
const PORT = Number(process.env.PORT || 10000);
const CHANNEL_SECRET = process.env.LINE_CHANNEL_SECRET || "";
const CHANNEL_ACCESS_TOKEN = process.env.LINE_CHANNEL_ACCESS_TOKEN || "";

function isValidLineSignature(rawBodyBuffer, signatureHeader, secret) {
  if (!Buffer.isBuffer(rawBodyBuffer) || !signatureHeader || !secret) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBodyBuffer)
    .digest();
  const received = Buffer.from(String(signatureHeader), "base64");
  if (expected.length !== received.length) {
    return false;
  }
  return crypto.timingSafeEqual(expected, received);
}

async function replyLineText(replyToken, text) {
  const safeText = String(text || "").slice(0, 1000) || "ขออภัยครับ ขณะนี้ยังไม่สามารถตอบกลับได้";
  const res = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${CHANNEL_ACCESS_TOKEN}`,
    },
    body: JSON.stringify({
      replyToken,
      messages: [{ type: "text", text: safeText }],
    }),
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`LINE reply failed (${res.status}): ${errBody}`);
  }
}

app.get("/", (_req, res) => {
  res.status(200).json({ status: "ok", service: "line-webhook", timestamp: new Date().toISOString() });
});

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

app.post(
  "/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  async (req, res) => {
    const signature = req.get("x-line-signature");
    if (!isValidLineSignature(req.body, signature, CHANNEL_SECRET)) {
      return res.status(401).json({ error: "Invalid LINE signature" });
    }

    let payload;
    try {
      payload = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.status(400).json({ error: "Invalid JSON payload" });
    }

    // ตอบ 200 ทันทีหลังยืนยันลายเซ็น เพื่อลดโอกาส LINE ยิงซ้ำระหว่างรอ LLM
    res.status(200).json({ ok: true });

    const events = Array.isArray(payload?.events) ? payload.events : [];
    for (const event of events) {
      if (event?.type !== "message" || event?.message?.type !== "text") {
        continue;
      }
      if (!event.replyToken || event.replyToken === "00000000000000000000000000000000") {
        // ข้าม dummy replyToken จากปุ่ม Verify ใน LINE Developers Console
        continue;
      }
      try {
        const answer = await askGemini(event.message.text);
        await replyLineText(event.replyToken, answer);
      } catch (err) {
        console.error("Webhook handling error:", err);
      }
    }
  }
);

app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
