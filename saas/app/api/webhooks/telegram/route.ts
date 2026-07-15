import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { runAgent } from "@/lib/runtime";
import {
  parseTelegramMessage,
  sendTelegramMessage,
} from "@/lib/channels/telegram";

// POST: Mensaje entrante de Telegram
export async function POST(req: Request) {
  try {
    // Obtener agent_id del query string
    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get("agent_id");

    if (!agentId) {
      console.log("[telegram] No agent_id in URL");
      return NextResponse.json({ ok: true });
    }

    const body = await req.json();

    const msg = parseTelegramMessage(body);
    if (!msg) {
      console.log("[telegram] No parseable message");
      return NextResponse.json({ ok: true });
    }

    // Ignorar mensajes de grupo
    if (msg.chatId.startsWith("-")) {
      console.log("[telegram] Ignoring group message");
      return NextResponse.json({ ok: true });
    }

    console.log(`[telegram] Message from ${msg.chatId}: ${msg.text || msg.type}`);

    // Buscar el agente específico por ID
    const agent = await getAgentById(agentId);
    if (!agent) {
      console.log(`[telegram] Agent ${agentId} not found or inactive`);
      return NextResponse.json({ ok: true });
    }

    console.log(`[telegram] Found agent: ${agent.id} (type: ${agent.type}, status: ${agent.status})`);

    // Verificar que el agente tenga Telegram activo
    const hasChannel = await agentHasChannel(agent.id, "telegram");
    if (!hasChannel) {
      console.log(`[telegram] Agent ${agent.id} has no active Telegram channel`);
      return NextResponse.json({ ok: true });
    }

    // Obtener bot token del usuario
    const botToken = await getTelegramBotToken(agent.user_id);
    if (!botToken) {
      console.log(`[telegram] No bot token for user ${agent.user_id}`);
      return NextResponse.json({ ok: true });
    }

    console.log(`[telegram] Got bot token, processing...`);

    // Obtener o crear conversación
    const conversation = await getOrCreateConversation(
      agent.user_id,
      agent.id,
      "telegram",
      msg.chatId
    );
    if (!conversation) {
      console.log(`[telegram] Failed to create conversation`);
      return NextResponse.json({ ok: true });
    }

    // Guardar mensaje del usuario
    await saveMessage(conversation.id, "user", msg.text || `[${msg.type}]`);

    // Ejecutar agente
    const result = await runAgent(
      agent.id,
      agent.user_id,
      agent.type,
      {
        business_name: String(agent.config?.business_name || ""),
        business_type: String(agent.config?.business_type || ""),
        city: String(agent.config?.city || ""),
        tone: String(agent.config?.tone || "profesional"),
        business_hours: String(agent.config?.business_hours || ""),
        welcome_message: String(agent.config?.welcome_message || ""),
      },
      msg.text,
      { conversationId: conversation.id }
    );

    console.log(`[telegram] Agent response: ${result.output.substring(0, 100)}...`);

    // Guardar respuesta del asistente
    await saveMessage(conversation.id, "assistant", result.output);

    // Enviar respuesta por Telegram
    const sendResult = await sendTelegramMessage(msg.chatId, result.output, botToken);
    console.log(`[telegram] Send result:`, sendResult);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[telegram] Webhook error:", error);
    return NextResponse.json({ ok: true });
  }
}

// ── Helpers ──────────────────────────────────────────────────

async function getAgentById(agentId: string) {
  const { data } = await getAdmin()
    .from("agents")
    .select("id, user_id, type, config, status")
    .eq("id", agentId)
    .single();

  if (!data || data.status !== "active") return null;
  return data;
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

async function agentHasChannel(agentId: string, channel: string) {
  const { data } = await getAdmin()
    .from("agent_channels")
    .select("id")
    .eq("agent_id", agentId)
    .eq("channel", channel)
    .eq("active", true)
    .single();

  return !!data;
}

async function getOrCreateConversation(
  userId: string,
  agentId: string,
  channel: string,
  channelId: string
) {
  const { data: existing, error: existingError } = await getAdmin()
    .from("conversations")
    .select("id")
    .eq("agent_id", agentId)
    .eq("channel", channel)
    .eq("channel_id", channelId)
    .single();

  if (existingError && existingError.code !== "PGRST116") {
    console.log(`[telegram] Error finding conversation:`, existingError);
  }

  if (existing) return existing;

  const { data: created, error: createError } = await getAdmin()
    .from("conversations")
    .insert({
      user_id: userId,
      agent_id: agentId,
      channel,
      channel_id: channelId,
    })
    .select("id")
    .single();

  if (createError) {
    console.log(`[telegram] Error creating conversation:`, createError);
    return null;
  }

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
