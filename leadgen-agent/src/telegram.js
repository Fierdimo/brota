// Integración con la Telegram Bot API.
// Bot de ventas con memoria estructurada persistida.
import { config, telegramEnabled, supabaseEnabled } from "./config.js";
import { salesReply, extractLeadData } from "./sales-agent.js";
import { getConversation, saveMessage } from "./store.js";
import { createLeadFromChat } from "./leads.js";

const seen = new Set();
const MAX_TURNS = 20;

const TG_API = "https://api.telegram.org";

export async function sendText(chatId, text) {
  const url = `${TG_API}/bot${config.telegram.token}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: text.slice(0, 4096),
      parse_mode: "Markdown",
    }),
  });
  if (!res.ok) {
    throw new Error(`Telegram send falló (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

export async function setWebhook(url) {
  const res = await fetch(`${TG_API}/bot${config.telegram.token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url,
      secret_token: config.telegram.verifyToken,
      allowed_updates: ["message"],
    }),
  });
  return res.json();
}

export async function handleIncoming(payload) {
  const msg = payload?.message;
  if (!msg?.text) return;

  if (seen.has(msg.message_id)) return;
  seen.add(msg.message_id);

  const chatId = String(msg.chat.id);

  // Cargar historial + memoria desde Supabase
  const { history, memory } = await getConversation("telegram", chatId);
  history.push({ role: "user", content: msg.text });

  try {
    const { reply, memory: updatedMemory } = await salesReply(
      history.slice(-MAX_TURNS),
      "telegram",
      memory,
    );

    // Persistir mensaje + memoria actualizada
    await saveMessage("telegram", chatId, "user", msg.text, updatedMemory);
    await saveMessage("telegram", chatId, "assistant", reply);

    await sendText(chatId, reply);

    // Crear lead si tenemos suficiente info
    if (supabaseEnabled()) {
      const fullHistory = [...history.slice(-MAX_TURNS), { role: "assistant", content: reply }];
      extractLeadData(fullHistory).then((leadData) => {
        if (leadData) {
          createLeadFromChat({
            userId: config.userId || undefined,
            areaId: config.areaId || undefined,
            ...leadData,
            telefono: leadData.telefono || null,
            source: "telegram",
            channelId: chatId,
          }).then((lead) => {
            if (lead && !lead.updated) {
              console.log(`Lead creado desde Telegram: ${leadData.nombre} (${lead.id})`);
            }
          }).catch((e) => console.error("Error creando lead:", e.message));
        }
      }).catch(() => {});
    }
  } catch (err) {
    console.error("Telegram bot error:", err.message);
    await sendText(
      chatId,
      `Perdón, tuve un problema técnico 🙏. ¿Me repites? O prueba el demo directo: ${config.demoUrl}`,
    ).catch(() => {});
  }
}

export function verifyWebhook(headers) {
  const secret = headers["x-telegram-bot-api-secret-token"];
  if (secret === config.telegram.verifyToken) {
    return { ok: true };
  }
  return { ok: false };
}

export { telegramEnabled };
