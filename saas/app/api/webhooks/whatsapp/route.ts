import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { runAgent } from "@/lib/runtime";
import { getAgentPrompt } from "@/lib/prompts";
import {
  verifyWhatsAppWebhook,
  parseWhatsAppMessage,
  sendWhatsAppMessage,
  type WhatsAppIncomingMessage,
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
    const body = await req.json();

    // WhatsApp envía un ack inmediato
    if (body.object !== "whatsapp_business_account") {
      return NextResponse.json({ ok: true });
    }

    const msg = parseWhatsAppMessage(body);
    if (!msg) {
      return NextResponse.json({ ok: true });
    }

    // Buscar el agente de soporte activo para este número de WhatsApp
    const agent = await findAgentForWhatsApp(msg.from);
    if (!agent) {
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

    // Obtener credenciales de WhatsApp del usuario
    const credentials = await getWhatsAppCredentials(agent.user_id);
    if (!credentials) {
      await sendWhatsAppMessage(
        msg.from,
        "Lo siento, hay un problema con la configuración. Por favor contactá al administrador.",
        { phone_number_id: "", access_token: "" }
      );
      return NextResponse.json({ ok: true });
    }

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

    // Enviar respuesta por WhatsApp
    await sendWhatsAppMessage(msg.from, result.output, credentials);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("WhatsApp webhook error:", error);
    return NextResponse.json({ ok: true }); // Siempre responder 200 para que WhatsApp no reintente
  }
}

// ── Helpers ──────────────────────────────────────────────────

async function findAgentForWhatsApp(phoneNumber: string) {
  // Buscar si hay un agente de soporte activo vinculado a este canal
  const { data: channels } = await getAdmin()
    .from("agent_channels")
    .select("agent_id, agents(id, user_id, type, config, status)")
    .eq("channel", "whatsapp")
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

async function getOrCreateConversation(
  userId: string,
  agentId: string,
  channel: string,
  channelId: string
) {
  // Buscar conversación existente
  const { data: existing } = await getAdmin()
    .from("conversations")
    .select("id")
    .eq("agent_id", agentId)
    .eq("channel", channel)
    .eq("channel_id", channelId)
    .single();

  if (existing) return existing;

  // Crear nueva conversación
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

  // Actualizar updated_at de la conversación
  await getAdmin()
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId);
}

async function getWhatsAppCredentials(userId: string) {
  const { data } = await getAdmin()
    .from("user_integrations")
    .select("credentials")
    .eq("user_id", userId)
    .eq("provider", "whatsapp")
    .eq("status", "active")
    .single();

  return data?.credentials as { phone_number_id: string; access_token: string } | null;
}
