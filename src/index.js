export default {
  async email(message, env, ctx) {
    try {
      const from = message.from || "";
      const to = message.to || "";
      const rawSubject = message.headers.get("subject") || "อัปเดตข้อมูลฐานความรู้ RAG";

      // ถ้ากำหนด ALLOWED_SENDERS (เช่น "admin@example.com,owner@domain.com") จะกรองเฉพาะผู้ส่งที่อนุญาต
      if (env.ALLOWED_SENDERS) {
        const allowed = env.ALLOWED_SENDERS
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        if (allowed.length > 0 && !allowed.includes(from.toLowerCase())) {
          console.warn(`Rejected email from unauthorized sender: ${from}`);
          return;
        }
      }

      const rawBody = await readStreamToText(message.raw);
      const cleanBody = extractPlainTextFromRawEmail(rawBody).trim();

      if (!cleanBody) {
        console.warn("Received empty email body, skipping RAG update.");
        return;
      }

      // แปลงแท็ก [RAG-UPDATE][catalog] ถ้ามีในหัวข้อ
      const categoryMatch = rawSubject.match(/\[RAG-UPDATE\]\[([^\]]+)\]/i);
      const category = categoryMatch ? categoryMatch[1].trim() : "general";
      const title = rawSubject.replace(/\[RAG-UPDATE\]\[[^\]]+\]\s*/i, "").trim() || "อัปเดตผ่านอีเมล";

      const payload = {
        source: "email_worker",
        from,
        to,
        category,
        title,
        content: cleanBody,
        received_at: new Date().toISOString(),
      };

      const headers = {
        "Content-Type": "application/json",
      };
      if (env.RAG_UPDATE_SECRET) {
        headers["x-webhook-secret"] = env.RAG_UPDATE_SECRET;
      }

      const targetUrl = env.RAG_UPDATE_URL || "https://bot.techsmartfix-it.org/api/knowledge/update";
      const res = await fetch(targetUrl, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`RAG backend responded with HTTP ${res.status}: ${errText}`);
      }

      console.log(`RAG updated from email: "${title}" (${category})`);
    } catch (err) {
      console.error("Email Worker error:", err);
      // กรณีต้องการแจ้งกลับเมื่อส่งเข้าหลังบ้านไม่สำเร็จ สามารถใช้ message.setReject(...) ได้
    }
  },
};

async function readStreamToText(stream) {
  if (!stream) return "";
  if (typeof stream === "string") return stream;
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let result = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    result += decoder.decode(value, { stream: true });
  }
  result += decoder.decode();
  return result;
}

function extractPlainTextFromRawEmail(raw) {
  // แยกส่วน Header ออก โดยหาบรรทัดว่างแรกหลัง Header
  const parts = raw.split(/\r?\n\r?\n/);
  if (parts.length < 2) return raw;

  let body = parts.slice(1).join("\n\n");

  // หากเป็นอีเมลแบบ multipart ให้พยายามดึงส่วน text/plain ก่อน
  const plainMatch = body.match(/Content-Type:\s*text\/plain[\s\S]*?\r?\n\r?\n([\s\S]*?)(?:\r?\n--|\s*$)/i);
  if (plainMatch && plainMatch[1]) {
    body = plainMatch[1];
  } else {
    // หากมีเฉพาะ HTML ให้ตัด tag ออกแบบเบื้องต้น
    body = body
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " ");
  }

  // ถอดรหัส Quoted-Printable แบบง่าย
  body = body
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

  return body
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}
