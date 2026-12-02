import PostalMime from "postal-mime";

function parseUpdate(subject = "", text = "") {
  const body = String(text).replace(/\r\n/g, "\n").trim();
  const bodyFields = body.match(
    /^Category:\s*([^\n]*)\nTitle:\s*([^\n]*)\n---\s*\n([\s\S]*)$/i
  );
  const subjectFields = String(subject).match(/^\[RAG-UPDATE\]\[([^\]]+)\]\s*(.*)$/i);

  return {
    category: bodyFields?.[1]?.trim() || subjectFields?.[1]?.trim() || "general",
    title:
      bodyFields?.[2]?.trim() ||
      subjectFields?.[2]?.trim() ||
      String(subject).trim() ||
      "อัปเดตข้อมูลฐานความรู้",
    content: (bodyFields?.[3] ?? body).trim(),
  };
}

function reject(message, reason) {
  message.setReject(reason);
}

function isTextAttachment(attachment) {
  const filename = attachment.filename?.toLowerCase() || "";
  return (
    ["text/plain", "text/markdown", "text/csv", "application/csv"].includes(attachment.mimeType) ||
    /\.(txt|md|csv|tsv)$/.test(filename)
  );
}

function decodeAttachment(attachment) {
  if (typeof attachment.content === "string") {
    if (attachment.encoding !== "base64") return attachment.content;
    const binary = atob(attachment.content);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  const bytes =
    attachment.content instanceof ArrayBuffer
      ? new Uint8Array(attachment.content)
      : attachment.content;
  return new TextDecoder().decode(bytes);
}

export default {
  async email(message, env) {
    if (message.rawSize > 1_000_000) {
      reject(message, "Email exceeds the size limit");
      return;
    }

    const allowedSenders = (env.ALLOWED_SENDERS || "")
      .split(",")
      .map((sender) => sender.trim().toLowerCase())
      .filter(Boolean);

    if (!allowedSenders.length) {
      console.error("Email worker has no ALLOWED_SENDERS configured");
      reject(message, "Email worker is not configured");
      return;
    }

    if (!allowedSenders.includes(message.from.toLowerCase())) {
      reject(message, "Sender is not allowed");
      return;
    }

    if (!env.RAG_UPDATE_URL || !env.RAG_UPDATE_SECRET) {
      console.error("Email worker is missing RAG_UPDATE_URL or RAG_UPDATE_SECRET");
      reject(message, "Email worker is not configured");
      return;
    }

    try {
      const email = await PostalMime.parse(message.raw);
      const update = parseUpdate(email.subject || "", email.text || "");
      const attachmentText = email.attachments
        .filter(isTextAttachment)
        .map((attachment) => {
          const text = decodeAttachment(attachment).trim();
          return text ? `[ไฟล์แนบ: ${attachment.filename || "ข้อความ"}]\n${text}` : "";
        })
        .filter(Boolean);
      update.content = [update.content, ...attachmentText].filter(Boolean).join("\n\n");

      if (update.content.length > 50_000) {
        reject(message, "Email text exceeds the processing limit");
        return;
      }
      if (!update.content) {
        reject(message, "Email body is empty");
        return;
      }

      const response = await fetch(env.RAG_UPDATE_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-secret": env.RAG_UPDATE_SECRET,
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          source: "email_worker",
          from: message.from,
          ...update,
        }),
      });

      if (!response.ok) {
        console.error(`Knowledge update endpoint returned HTTP ${response.status}`);
        reject(message, "Knowledge update failed");
        return;
      }

      let receipt;
      try {
        receipt = await response.json();
      } catch {
        reject(message, "Knowledge update returned an invalid response");
        return;
      }
      if (receipt?.ok !== true || typeof receipt?.data?.batch_id !== "string") {
        reject(message, "Knowledge update was not confirmed");
        return;
      }
    } catch (error) {
      console.error(
        "Email processing failed:",
        error instanceof Error ? error.message : "unknown error"
      );
      reject(message, "Email processing failed");
    }
  },
};
