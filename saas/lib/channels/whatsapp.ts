import { getAdmin } from "@/lib/admin";

// ── Enviar mensaje por WhatsApp Business API ──────────────────

export async function sendWhatsAppMessage(
  to: string,
  message: string,
  credentials: { phone_number_id: string; access_token: string }
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const url = `https://graph.facebook.com/v18.0/${credentials.phone_number_id}/messages`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${credentials.access_token}`,
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: message },
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    return { success: false, error: data.error?.message || "Error sending WhatsApp message" };
  }

  const messageId = data.messages?.[0]?.id;
  return { success: true, messageId };
}

// ── Enviar imagen por WhatsApp ────────────────────────────────

export async function sendWhatsAppImage(
  to: string,
  imageUrl: string,
  caption: string,
  credentials: { phone_number_id: string; access_token: string }
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const url = `https://graph.facebook.com/v18.0/${credentials.phone_number_id}/messages`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${credentials.access_token}`,
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "image",
      image: { link: imageUrl, caption },
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    return { success: false, error: data.error?.message || "Error sending WhatsApp image" };
  }

  const messageId = data.messages?.[0]?.id;
  return { success: true, messageId };
}

// ── Enviar documento por WhatsApp ─────────────────────────────

export async function sendWhatsAppDocument(
  to: string,
  documentUrl: string,
  filename: string,
  caption: string,
  credentials: { phone_number_id: string; access_token: string }
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  const url = `https://graph.facebook.com/v18.0/${credentials.phone_number_id}/messages`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${credentials.access_token}`,
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "document",
      document: { link: documentUrl, filename, caption },
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    return { success: false, error: data.error?.message || "Error sending WhatsApp document" };
  }

  const messageId = data.messages?.[0]?.id;
  return { success: true, messageId };
}

// ── Verificar webhook (para setup) ───────────────────────────

export function verifyWhatsAppWebhook(
  mode: string | null,
  token: string | null,
  challenge: string | null,
  verifyToken: string
): string | null {
  if (mode === "subscribe" && token === verifyToken) {
    return challenge;
  }
  return null;
}

// ── Parsear mensaje entrante ──────────────────────────────────

export type WhatsAppIncomingMessage = {
  from: string;
  timestamp: string;
  messageId: string;
  type: string;
  text?: string;
  image?: { url: string; caption?: string };
  document?: { url: string; filename?: string; caption?: string };
};

export function parseWhatsAppMessage(body: Record<string, unknown>): WhatsAppIncomingMessage | null {
  const entryArr = body.entry as Record<string, unknown>[] | undefined;
  const entry = entryArr?.[0] as Record<string, unknown> | undefined;
  const changesArr = entry?.changes as Record<string, unknown>[] | undefined;
  const changes = changesArr?.[0] as Record<string, unknown> | undefined;
  const value = changes?.value as Record<string, unknown> | undefined;

  const messages = value?.messages as Record<string, unknown>[] | undefined;
  if (!messages?.[0]) return null;

  const msg = messages[0] as Record<string, unknown>;
  const from = msg.from as string;

  const textObj = msg.text as Record<string, unknown> | undefined;
  const imageObj = msg.image as Record<string, unknown> | undefined;
  const docObj = msg.document as Record<string, unknown> | undefined;

  const base = {
    from,
    timestamp: String(msg.timestamp || ""),
    messageId: String(msg.id || ""),
    type: String(msg.type || ""),
  };

  if (msg.type === "text") {
    return { ...base, text: textObj?.body as string };
  }

  if (msg.type === "image") {
    return { ...base, image: { url: imageObj?.url as string, caption: imageObj?.caption as string | undefined } };
  }

  if (msg.type === "document") {
    return {
      ...base,
      document: { url: docObj?.url as string, filename: docObj?.filename as string | undefined, caption: docObj?.caption as string | undefined },
    };
  }

  return base as WhatsAppIncomingMessage;
}
