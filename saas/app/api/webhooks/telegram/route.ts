import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { getOrCreateConversation, saveMessage } from "@/lib/conversations";
import { enqueueTurnJob } from "@/lib/queue/turnJobs";
import { agentConfigToVars } from "@/lib/prompts";
import { parseTelegramMessage } from "@/lib/channels/telegram";

// POST: Mensaje entrante de Telegram
export async function POST(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get("agent_id");

    if (!agentId) {
      return NextResponse.json({ ok: true });
    }

    const body = await req.json();

    const msg = parseTelegramMessage(body);
    if (!msg) {
      return NextResponse.json({ ok: true });
    }

    if (msg.chatId.startsWith("-")) {
      return NextResponse.json({ ok: true });
    }

    const agent = await getAgentById(agentId);
    if (!agent) {
      return NextResponse.json({ ok: true });
    }

    const hasChannel = await agentHasChannel(agent.id, "telegram");
    if (!hasChannel) {
      return NextResponse.json({ ok: true });
    }

    const botToken = await getTelegramBotToken(agent.user_id, agent.id);
    if (!botToken) {
      return NextResponse.json({ ok: true });
    }

    const conversation = await getOrCreateConversation(
      agent.user_id,
      agent.id,
      "telegram",
      msg.chatId
    );
    if (!conversation) {
      return NextResponse.json({ ok: true });
    }

    const { duplicate } = await saveMessage(
      conversation.id,
      "user",
      msg.text || `[${msg.type}]`,
      String(msg.messageId)
    );
    if (duplicate) return NextResponse.json({ ok: true });

    // Encolar el turno: el worker (proceso separado) es quien llama a runAgent y
    // responde. Ver el comentario equivalente en el webhook de WhatsApp.
    await enqueueTurnJob({
      conversationId: conversation.id,
      agentId: agent.id,
      userId: agent.user_id,
      channel: "telegram",
      payload: {
        type: agent.type,
        // Todo agent.config (incluidos arrays como topics/platforms/focus_areas, no solo
        // los 6 campos genéricos) llega como vars — ver el comentario equivalente en el
        // webhook de WhatsApp.
        vars: { tone: "profesional", ...agentConfigToVars(agent.config) },
        userMessage: msg.text,
        conversation,
        delivery: { channel: "telegram", to: msg.chatId, botToken },
      },
    });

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

// Mismo criterio de fallback que getWhatsAppData (webhook de whatsapp).
async function getTelegramBotToken(userId: string, agentId: string) {
  const { data: scoped } = await getAdmin()
    .from("user_integrations")
    .select("credentials")
    .eq("user_id", userId)
    .eq("provider", "telegram")
    .eq("agent_id", agentId)
    .eq("status", "active")
    .maybeSingle();

  const data = scoped ?? (await getAdmin()
    .from("user_integrations")
    .select("credentials")
    .eq("user_id", userId)
    .eq("provider", "telegram")
    .is("agent_id", null)
    .eq("status", "active")
    .maybeSingle()).data;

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


