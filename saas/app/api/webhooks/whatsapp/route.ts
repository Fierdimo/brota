import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { runAgent } from "@/lib/runtime";
import {
  verifyWhatsAppWebhook,
  parseWhatsAppMessage,
  sendWhatsAppMessage,
} from "@/lib/channels/whatsapp";

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || "growth-plan-verify";

// GET: Verificación del webhook (WhatsApp envía un challenge)
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  const result = verifyWhatsAppWebhook(mode, token, challenge, VERIFY_TOKEN);
  if (result) {
    return new NextResponse(result, { status: 200 });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

// POST: Mensaje entrante de WhatsApp
export async function POST(req: Request) {
  try {
    // Obtener agent_id del query string
    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get("agent_id");

    if (!agentId) {
      return NextResponse.json({ ok: true });
    }

    const body = await req.json();

    // WhatsApp envía un ack inmediato
    if (body.object !== "whatsapp_business_account") {
      return NextResponse.json({ ok: true });
    }

    const msg = parseWhatsAppMessage(body);
    if (!msg) {
      return NextResponse.json({ ok: true });
    }

    // Obtener credenciales de WhatsApp del usuario (vía integraciones)
    const whatsappCreds = await getWhatsAppCredentials(agent.user_id);
    if (!whatsappCreds) {
      return NextResponse.json({ ok: true });
    }

    // Buscar el agente específico por ID
    const agent = await getAgentById(agentId);
    if (!agent) {
      return NextResponse.json({ ok: true });
    }

    // Verificar que el agente tenga WhatsApp activo
    const hasChannel = await agentHasChannel(agent.id, "whatsapp");
    if (!hasChannel) {
      return NextResponse.json({ ok: true });
    }

    // Obtener o crear conversación
    const conversation = await getOrCreateConversation(
      agent.user_id,
      agent.id,
      "whatsapp",
      msg.from
    );
    if (!conversation) return NextResponse.json({ ok: true });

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

    // Guardar respuesta del asistente
    await saveMessage(conversation.id, "assistant", result.output);

    // Enviar respuesta por WhatsApp
    await sendWhatsAppMessage(msg.from, result.output, whatsappCreds);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("WhatsApp webhook error:", error);
    return NextResponse.json({ ok: true }); // Siempre responder 200 para que WhatsApp no reintente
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

async function getWhatsAppCredentials(userId: string) {
  const { data } = await getAdmin()
    .from("user_integrations")
    .select("credentials")
    .eq("user_id", userId)
    .eq("provider", "whatsapp")
    .eq("status", "active")
    .single();

  const creds = data?.credentials as { phone_number_id: string; access_token: string } | undefined;
  if (!creds?.phone_number_id || !creds?.access_token) return null;
  return creds;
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
