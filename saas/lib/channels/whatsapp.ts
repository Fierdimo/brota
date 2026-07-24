import { getAdmin } from "@/lib/admin";
import { decryptFields } from "@/lib/crypto";

// ── Resolver credenciales de un agente ────────────────────────
//
// Preferir la integración propia de este agente; si no tiene, caer a la compartida
// (agent_id null) — ver migración 033. Usado tanto por el webhook entrante (una
// conversación ya en curso) como por el disparo saliente de LeadGen (/api/extract).
export async function getWhatsAppCredentialsForAgent(
  userId: string,
  agentId: string
): Promise<{ credentials: { phone_number_id: string; access_token: string }; platformProvided: boolean } | null> {
  const { data: scoped } = await getAdmin()
    .from("user_integrations")
    .select("credentials, platform_provided")
    .eq("user_id", userId)
    .eq("provider", "whatsapp")
    .eq("agent_id", agentId)
    .eq("status", "active")
    .maybeSingle();

  const data = scoped ?? (await getAdmin()
    .from("user_integrations")
    .select("credentials, platform_provided")
    .eq("user_id", userId)
    .eq("provider", "whatsapp")
    .is("agent_id", null)
    .eq("status", "active")
    .maybeSingle()).data;

  if (!data?.credentials) return null;

  const creds = decryptFields(data.credentials as Record<string, unknown>) as unknown as { phone_number_id: string; access_token: string };
  if (!creds.phone_number_id || !creds.access_token) return null;

  return { credentials: creds, platformProvided: data.platform_provided || false };
}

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

// ── Enviar mensaje de plantilla (abre conversación con alguien que nunca escribió) ──
//
// `sendWhatsAppMessage` (arriba) manda texto libre, pero la Cloud API SOLO lo permite
// dentro de una "ventana de servicio" de 24h después de que la otra persona escribió
// primero. Para que el NEGOCIO inicie el contacto (el caso de LeadGen con un prospecto
// que nunca habló con nadie de acá) no hay forma de mandar texto libre — Meta exige una
// "plantilla de mensaje" (message template) aprobada de antemano en Meta Business
// Manager. No es una opción de configuración de este código, es un requisito duro de la
// API: un intento de mensaje de tipo "template" con un nombre no aprobado, o fuera de la
// ventana de 24h con tipo "text", es rechazado por WhatsApp con un error, no enviado.
//
// Cómo funciona una plantilla, en corto (para quien configure esto en LeadGenConfig):
// 1. El dueño redacta el texto en Meta Business Manager con placeholders numerados fijos,
//    ej: "Hola {{1}}, somos {{2}}. {{3}} ¿Te interesa? Respondé STOP para no recibir más
//    mensajes." — el texto de alrededor de los placeholders NO se puede cambiar después
//    sin volver a mandar la plantilla a aprobación.
// 2. Meta la revisa (puede tardar de horas a días) y la aprueba o rechaza — plantillas
//    que sea puedan leerse como spam, sin identificar quién escribe, o sin forma de optar
//    por no recibir más mensajes, se rechazan más seguido.
// 3. Una vez aprobada, se manda por API dando el `name` exacto de la plantilla, el
//    `language` code (ej. "es"), y los valores concretos para cada `{{n}}` en orden — acá
//    es donde entra el `first_message` que genera la IA: se parte y se manda como UNA
//    variable dentro de esa estructura fija, no como texto libre.
//
// `bodyParams[i]` llena `{{i+1}}` en el orden en que Meta aprobó la plantilla.
export async function sendWhatsAppTemplateMessage(
  to: string,
  templateName: string,
  languageCode: string,
  bodyParams: string[],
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
      type: "template",
      template: {
        name: templateName,
        language: { code: languageCode },
        components: bodyParams.length > 0
          ? [{ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text })) }]
          : [],
      },
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    return { success: false, error: data.error?.message || "Error sending WhatsApp template message" };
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
