import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { getOrCreateConversation, saveMessage } from "@/lib/conversations";
import { enqueueTurnJob } from "@/lib/queue/turnJobs";
import {
  verifyWhatsAppWebhook,
  parseWhatsAppMessage,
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
    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get("agent_id");

    if (!agentId) {
      return NextResponse.json({ ok: true });
    }

    const body = await req.json();

    if (body.object !== "whatsapp_business_account") {
      return NextResponse.json({ ok: true });
    }

    const msg = parseWhatsAppMessage(body);
    if (!msg) {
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

    // Obtener credenciales de WhatsApp del usuario
    const whatsappData = await getWhatsAppData(agent.user_id);
    if (!whatsappData) {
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

    // Guardar mensaje del usuario (con el id del canal para no procesar reintentos dos veces)
    const { duplicate } = await saveMessage(
      conversation.id,
      "user",
      msg.text || `[${msg.type}]`,
      msg.messageId
    );
    if (duplicate) return NextResponse.json({ ok: true });

    // Encolar el turno: el worker (proceso separado) es quien llama a runAgent y
    // responde. Esto evita bloquear el webhook con las llamadas al LLM (pueden tardar
    // de segundos a decenas de segundos) y, vía el claim de la cola, garantiza que dos
    // mensajes de la misma conversación nunca se procesen en paralelo.
    await enqueueTurnJob({
      conversationId: conversation.id,
      agentId: agent.id,
      userId: agent.user_id,
      channel: "whatsapp",
      payload: {
        type: agent.type,
        vars: {
          business_name: String(agent.config?.business_name || ""),
          business_type: String(agent.config?.business_type || ""),
          city: String(agent.config?.city || ""),
          tone: String(agent.config?.tone || "profesional"),
          business_hours: String(agent.config?.business_hours || ""),
          welcome_message: String(agent.config?.welcome_message || ""),
        },
        userMessage: msg.text,
        conversation,
        delivery: {
          channel: "whatsapp",
          to: msg.from,
          credentials: whatsappData.credentials,
          platformProvided: whatsappData.platformProvided,
        },
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[whatsapp] Webhook error:", error);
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

async function getWhatsAppData(userId: string) {
  const { data } = await getAdmin()
    .from("user_integrations")
    .select("credentials, platform_provided")
    .eq("user_id", userId)
    .eq("provider", "whatsapp")
    .eq("status", "active")
    .single();

  if (!data?.credentials) return null;

  const creds = data.credentials as { phone_number_id: string; access_token: string };
  if (!creds.phone_number_id || !creds.access_token) return null;

  return {
    credentials: creds,
    platformProvided: data.platform_provided || false,
  };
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
