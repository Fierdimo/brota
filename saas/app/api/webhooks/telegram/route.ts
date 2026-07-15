import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { runAgent } from "@/lib/runtime";
import {
  verifyTelegramWebhook,
  parseTelegramMessage,
  sendTelegramMessage,
  type TelegramIncomingMessage,
} from "@/lib/channels/telegram";

// POST: Mensaje entrante de Telegram
export async function POST(req: Request) {
  try {
    const body = await req.json();

    const msg = parseTelegramMessage(body);
    if (!msg) {
      return NextResponse.json({ ok: true });
    }

    // Ignorar mensajes de grupo (por ahora solo DMs)
    if (msg.chatId.startsWith("-")) {
      return NextResponse.json({ ok: true });
    }

    // Buscar el agente de soporte activo para este chat de Telegram
    const agent = await findAgentForTelegram(msg.chatId);
    if (!agent) {
      return NextResponse.json({ ok: true });
    }

    // Obtener bot token del usuario
    const botToken = await getTelegramBotToken(agent.user_id);
    if (!botToken) {
      return NextResponse.json({ ok: true });
    }

    // Obtener o crear conversación
    const conversation = await getOrCreateConversation(
      agent.user_id,
      agent.id,
      "telegram",
      msg.chatId
    );
    if (!conversation) return NextResponse.json({ ok: true });

    // Guardar mensaje del usuario
    await saveMessage(conversation.id, "user", msg.text || `[${msg.type}]`);

    // Ejecutar agente de soporte
    const result = await runAgent(
      agent.id,
      agent.user_id,
      "support",
      {
        business_name: String(agent.config?.business_name || ""),
        business_type: String(agent.config?.business_type || ""),
        city: String(agent.config?.city || ""),
        tone: String(agent.config?.tone || "profesional"),
        business_hours: String(agent.config?.business_hours || ""),
        welcome_message: String(agent.config?.welcome_message || ""),
      },
      msg.text
    );

    // Guardar respuesta del asistente
    await saveMessage(conversation.id, "assistant", result.output);

    // Enviar respuesta por Telegram
    await sendTelegramMessage(msg.chatId, result.output, botToken);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Telegram webhook error:", error);
    return NextResponse.json({ ok: true });
  }
}

// ── Helpers ──────────────────────────────────────────────────

async function findAgentForTelegram(chatId: string) {
  // Buscar si hay un agente de soporte activo vinculado a Telegram
  const { data: channels } = await getAdmin()
    .from("agent_channels")
    .select("agent_id, agents(id, user_id, type, config, status)")
    .eq("channel", "telegram")
    .eq("active", true);

  if (!channels || channels.length === 0) return null;

  // Filtrar agentes de soporte activos
  for (const ch of channels) {
    const agents = ch.agents as unknown as { id: string; user_id: string; type: string; config: Record<string, unknown>; status: string }[];
    if (!Array.isArray(agents) || agents.length === 0) continue;
    const agent = agents.find((a) => a.type === "support" && a.status === "active");
    if (agent) return agent;
  }

  return null;
}

async function getTelegramBotToken(userId: string) {
  const { data } = await getAdmin()
    .from("user_integrations")
    .select("credentials")
    .eq("user_id", userId)
    .eq("provider", "telegram")
    .eq("status", "active")
    .single();

  return (data?.credentials as { bot_token: string })?.bot_token || null;
}

async function getOrCreateConversation(
  userId: string,
  agentId: string,
  channel: string,
  channelId: string
) {
  const { data: existing } = await getAdmin()
    .from("conversations")
    .select("id")
    .eq("agent_id", agentId)
    .eq("channel", channel)
    .eq("channel_id", channelId)
    .single();

  if (existing) return existing;

  const { data: created } = await getAdmin()
    .from("conversations")
    .insert({
      user_id: userId,
      agent_id: agentId,
      channel,
      channel_id: channelId,
    })
    .select("id")
    .single();

  return created;
}

async function saveMessage(conversationId: string, role: string, content: string) {
  await getAdmin()
    .from("messages")
    .insert({
      conversation_id: conversationId,
      role,
      content,
    });

  await getAdmin()
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId);
}
