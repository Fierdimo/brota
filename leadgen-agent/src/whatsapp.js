// Integración con la WhatsApp Cloud API oficial de Meta.
// Bot de ventas con memoria estructurada persistida.
import { config, whatsappEnabled, supabaseEnabled } from "./config.js";
import { salesReply, extractLeadData } from "./sales-agent.js";
import { getConversation, saveMessage } from "./store.js";
import { createLeadFromChat } from "./leads.js";

const seen = new Set();
const MAX_TURNS = 20;

export function verifyWebhook(query) {
  const mode = query["hub.mode"];
  const token = query["hub.verify_token"];
  const challenge = query["hub.challenge"];
  if (mode === "subscribe" && token === config.whatsapp.verifyToken) {
    return { ok: true, challenge };
  }
  return { ok: false };
}

export async function sendText(to, body) {
  const { token, phoneNumberId, apiVersion } = config.whatsapp;
  const url = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: body.slice(0, 4096) },
    }),
  });
  if (!res.ok) {
    throw new Error(`WhatsApp send falló (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

export async function handleIncoming(payload) {
  const value = payload?.entry?.[0]?.changes?.[0]?.value;
  const messages = value?.messages;
  if (!Array.isArray(messages)) return;

  for (const msg of messages) {
    if (msg.type !== "text" || !msg.text?.body) continue;
    if (seen.has(msg.id)) continue;
    seen.add(msg.id);

    const from = msg.from;

    // Cargar historial + memoria
    const { history, memory } = await getConversation("whatsapp", from);
    history.push({ role: "user", content: msg.text.body });

    try {
      const { reply, memory: updatedMemory } = await salesReply(
        history.slice(-MAX_TURNS),
        "whatsapp",
        memory,
      );

      // Persistir mensaje + memoria
      await saveMessage("whatsapp", from, "user", msg.text.body, updatedMemory);
      await saveMessage("whatsapp", from, "assistant", reply);

      await sendText(from, reply);

      // Crear lead
      if (supabaseEnabled()) {
        const fullHistory = [...history.slice(-MAX_TURNS), { role: "assistant", content: reply }];
        extractLeadData(fullHistory).then((leadData) => {
          if (leadData) {
            createLeadFromChat({
              userId: config.userId || undefined,
              areaId: config.areaId || undefined,
              ...leadData,
              telefono: leadData.telefono || from,
              source: "whatsapp",
              channelId: from,
            }).then((lead) => {
              if (lead && !lead.updated) {
                console.log(`Lead creado desde WhatsApp: ${leadData.nombre} (${lead.id})`);
              }
            }).catch((e) => console.error("Error creando lead:", e.message));
          }
        }).catch(() => {});
      }
    } catch (err) {
      console.error("Sales bot error:", err.message);
      await sendText(
        from,
        `Perdón, tuve un problema técnico 🙏. ¿Me repites? O prueba el demo directo: ${config.demoUrl}`,
      ).catch(() => {});
    }
  }
}

export { whatsappEnabled };
