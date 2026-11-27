import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

function initFirestore() {
  if (!getApps().length) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      initializeApp({ credential: cert(serviceAccount) });
    } else {
      initializeApp();
    }
  }
  return getFirestore();
}

const db = initFirestore();
const COLLECTION_NAME = process.env.RAG_COLLECTION || "rag_knowledge";
const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001"; //

// ตัดลายเซ็นอีเมลและบรรทัดคั่นทั่วไปก่อนทำ Chunk
export function cleanEmailContent(rawText = "") {
  let text = String(rawText).replace(/\r\n/g, "\n").trim();

  // ตัดส่วนลายเซ็นหลังบรรทัด "--" หรือ "Sent from my" / "ส่งจาก"
  const signatureMarkers = [
    /\n--\s*\n[\s\S]*$/,
    /\nSent from my [^\n]+[\s\S]*$/i,
    /\nส่งจาก[^\n]*ของฉัน[\s\S]*$/,
  ];
  for (const pattern of signatureMarkers) {
    text = text.replace(pattern, "");
  }

  return text.replace(/\n{3,}/g, "\n\n").trim();
}

// แบ่งข้อความเป็น Chunk ขนาดพอดี พร้อมส่วนเหลื่อม (Overlap) เพื่อไม่ให้บริบทขาดตอน
export function chunkText(text, maxChars = 700, overlapChars = 80) {
  if (!text) return [];
  if (text.length <= maxChars) return [text];

  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  let current = "";

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      let start = 0;
      while (start < para.length) {
        const slice = para.slice(start, start + maxChars).trim();
        if (slice) chunks.push(slice);
        start += Math.max(1, maxChars - overlapChars);
      }
      continue;
    }

    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      chunks.push(current);
      const tail = current.slice(-overlapChars).trim();
      current = tail ? `${tail}\n\n${para}` : para;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

// สร้าง Embedding ด้วย Gemini API (หยุดทันทีหากเจอ 429 / RESOURCE_EXHAUSTED)
export async function generateEmbedding(text, apiKey) {
  if (!apiKey) throw new Error("Missing GEMINI_API_KEY");

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      model: `models/${EMBEDDING_MODEL}`,
      content: { parts: [{ text }] },
    }),
  });

  const bodyText = await res.text();
  if (res.status === 429 || bodyText.includes("RESOURCE_EXHAUSTED")) {
    const err = new Error("Gemini Embedding quota exceeded (429 / RESOURCE_EXHAUSTED)");
    err.code = "QUOTA_EXHAUSTED";
    err.status = 429;
    throw err;
  }

  if (!res.ok) {
    throw new Error(`Embedding API HTTP ${res.status}: ${bodyText}`);
  }

  const data = JSON.parse(bodyText);
  const values = data?.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error("Invalid embedding vector returned from Gemini API");
  }
  return values;
}

// บันทึกข้อมูลที่อัปเดตลง Firestore พร้อมสร้าง Vector แต่ละ Chunk
export async function ingestKnowledgeUpdate({
  source = "email_worker",
  from = "",
  category = "general",
  title = "อัปเดตข้อมูลฐานความรู้",
  content = "",
  apiKey = process.env.GEMINI_API_KEY,
}) {
  const cleaned = cleanEmailContent(content);
  if (!cleaned) {
    throw new Error("Cleaned content is empty");
  }

  const chunks = chunkText(cleaned);
  const batchId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const savedDocs = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunkContent = chunks[i];
    const enrichedText = `หัวข้อ: ${title}\nหมวดหมู่: ${category}\nรายละเอียด: ${chunkContent}`;
    const embedding = await generateEmbedding(enrichedText, apiKey);

    const docId = `${batchId}_chunk_${i + 1}`;
    const record = {
      id: docId,
      batch_id: batchId,
      chunk_index: i + 1,
      total_chunks: chunks.length,
      source,
      sender: from,
      category,
      title,
      content: chunkContent,
      embedding,
      embedding_model: EMBEDDING_MODEL,
      updated_at: FieldValue.serverTimestamp(),
    };

    await db.collection(COLLECTION_NAME).doc(docId).set(record);
    savedDocs.push({ id: docId, chunk_index: i + 1, length: chunkContent.length });
  }

  return {
    batch_id: batchId,
    title,
    category,
    chunks_saved: savedDocs.length,
    docs: savedDocs,
  };
}

function cosineSimilarity(a = [], b = []) {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
}

// ค้นหา Chunk ที่เกี่ยวข้องกับคำถามลูกค้ามากที่สุดจาก Firestore
export async function retrieveRelevantChunks(query, topK = 4, apiKey = process.env.GEMINI_API_KEY) {
  const queryVec = await generateEmbedding(query, apiKey);
  const snap = await db.collection(COLLECTION_NAME).get();

  const scored = [];
  snap.forEach((doc) => {
    const data = doc.data();
    if (Array.isArray(data.embedding) && data.content) {
      scored.push({
        id: doc.id,
        title: data.title || "",
        category: data.category || "",
        content: data.content,
        score: cosineSimilarity(queryVec, data.embedding),
      });
    }
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, topK);
}
