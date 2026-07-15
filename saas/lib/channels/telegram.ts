// ── Enviar mensaje por Telegram Bot API ───────────────────────

export async function setTelegramWebhook(
  botToken: string,
  webhookUrl: string
): Promise<{ success: boolean; error?: string }> {
  const url = `https://api.telegram.org/bot${botToken}/setWebhook`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: webhookUrl,
      allowed_updates: ["message", "edited_message"],
      drop_pending_updates: true,
    }),
  });

  const data = await res.json();

  if (!data.ok) {
    return { success: false, error: data.description || "Error setting webhook" };
  }

  return { success: true };
}

export async function getTelegramWebhookInfo(
  botToken: string
): Promise<{ url: string; hasCustomCertificate: boolean; pendingUpdateCount: number; error?: string }> {
  const url = `https://api.telegram.org/bot${botToken}/getWebhookInfo`;

  const res = await fetch(url);
  const data = await res.json();

  if (!data.ok) {
    return { url: "", hasCustomCertificate: false, pendingUpdateCount: 0, error: data.description };
  }

  return {
    url: data.result.url || "",
    hasCustomCertificate: data.result.has_custom_certificate || false,
    pendingUpdateCount: data.result.pending_update_count || 0,
  };
}

export async function deleteTelegramWebhook(
  botToken: string
): Promise<{ success: boolean; error?: string }> {
  const url = `https://api.telegram.org/bot${botToken}/deleteWebhook`;

  const res = await fetch(url);
  const data = await res.json();

  if (!data.ok) {
    return { success: false, error: data.description || "Error deleting webhook" };
  }

  return { success: true };
}

export async function sendTelegramMessage(
  chatId: string,
  message: string,
  botToken: string
): Promise<{ success: boolean; messageId?: number; error?: string }> {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: message,
      parse_mode: "Markdown",
    }),
  });

  const data = await res.json();

  if (!data.ok) {
    return { success: false, error: data.description || "Error sending Telegram message" };
  }

  return { success: true, messageId: data.result?.message_id };
}

// ── Enviar imagen por Telegram ────────────────────────────────

export async function sendTelegramPhoto(
  chatId: string,
  photo: string,
  caption: string,
  botToken: string
): Promise<{ success: boolean; messageId?: number; error?: string }> {
  const url = `https://api.telegram.org/bot${botToken}/sendPhoto`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      photo,
      caption,
      parse_mode: "Markdown",
    }),
  });

  const data = await res.json();

  if (!data.ok) {
    return { success: false, error: data.description || "Error sending Telegram photo" };
  }

  return { success: true, messageId: data.result?.message_id };
}

// ── Enviar documento por Telegram ─────────────────────────────

export async function sendTelegramDocument(
  chatId: string,
  document: string,
  caption: string,
  botToken: string
): Promise<{ success: boolean; messageId?: number; error?: string }> {
  const url = `https://api.telegram.org/bot${botToken}/sendDocument`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      document,
      caption,
    }),
  });

  const data = await res.json();

  if (!data.ok) {
    return { success: false, error: data.description || "Error sending Telegram document" };
  }

  return { success: true, messageId: data.result?.message_id };
}

// ── Verificar webhook ─────────────────────────────────────────

export function verifyTelegramWebhook(
  body: Record<string, unknown>,
  botToken: string
): boolean {
  // Telegram envía un update de verificación con un token
  // Por ahora solo verificamos que sea un update válido
  return typeof body.update_id === "number";
}

// ── Parsear mensaje entrante ──────────────────────────────────

export type TelegramIncomingMessage = {
  chatId: string;
  userId: string;
  username?: string;
  firstName?: string;
  timestamp: number;
  messageId: number;
  type: string;
  text?: string;
  photo?: { fileId: string; caption?: string };
  document?: { fileId: string; filename?: string; caption?: string };
};

export function parseTelegramMessage(body: Record<string, unknown>): TelegramIncomingMessage | null {
  const message = (body.message || body.edited_message) as Record<string, unknown> | undefined;
  if (!message) return null;

  const chat = message.chat as Record<string, unknown> | undefined;
  const from = message.from as Record<string, unknown> | undefined;

  const base = {
    chatId: String(chat?.id || ""),
    userId: String(from?.id || ""),
    username: from?.username as string | undefined,
    firstName: from?.first_name as string | undefined,
    timestamp: message.date as number,
    messageId: message.message_id as number,
  };

  if (message.text) {
    return { ...base, type: "text", text: message.text as string };
  }

  if (message.photo) {
    const photoArr = message.photo as Record<string, unknown>[];
    const largest = photoArr[photoArr.length - 1];
    return {
      ...base,
      type: "photo",
      photo: { fileId: largest.file_id as string, caption: message.caption as string | undefined },
    };
  }

  if (message.document) {
    const doc = message.document as Record<string, unknown>;
    return {
      ...base,
      type: "document",
      document: { fileId: doc.file_id as string, filename: doc.file_name as string | undefined, caption: message.caption as string | undefined },
    };
  }

  return null;
}
