import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import { runAgent, getAgentUsageStats, TEST_CREDIT_ESTIMATE } from "@/lib/runtime";
import { getAgentPrompt } from "@/lib/prompts";
import { getCreditBalance } from "@/lib/subscriptions";
import { getOrCreateConversation, saveMessage, TEST_CHANNEL } from "@/lib/conversations";

type Params = { params: Promise<{ id: string }> };

// POST: ejecutar un agente
export async function POST(req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  if (agent.status !== "active") {
    return NextResponse.json(
      { error: "El agente debe estar activo para ejecutar" },
      { status: 403 }
    );
  }

  // Verificar que tenga prompt (auto-crear si no existe)
  let prompt = await getAgentPrompt(id);
  if (!prompt) {
    const { initAgentPrompt } = await import("@/lib/prompts");
    prompt = await initAgentPrompt(id, agent.type);
  }

  const body = await req.json();
  const { message, vars, isTest } = body as {
    message?: string;
    vars?: Record<string, string>;
    isTest?: boolean;
  };

  // Construir variables por defecto desde agent config + area
  const defaultVars: Record<string, string> = {
    business_name: String(agent.config?.business_name || ""),
    business_type: String(agent.config?.business_type || ""),
    city: String(agent.config?.city || ""),
    ...(vars || {}),
  };

  // Agregar variables del agent config
  if (agent.config) {
    for (const [key, value] of Object.entries(agent.config)) {
      if (typeof value === "string" && !defaultVars[key]) {
        defaultVars[key] = value;
      }
    }
  }

  try {
    // El chat de prueba persiste igual que WhatsApp/Telegram: sin conversación no hay
    // historial, y sin historial el agente no puede sostener un flujo de varios turnos.
    const conversation = message
      ? await getOrCreateConversation(user.id, id, TEST_CHANNEL, user.id)
      : null;

    if (message && conversation) {
      await saveMessage(conversation.id, "user", message);
    }

    const result = await runAgent(id, user.id, agent.type, defaultVars, message, {
      isTest,
      conversationId: conversation?.id,
      conversation,
    });

    if (conversation) {
      await saveMessage(conversation.id, "assistant", result.output);
    }

    return NextResponse.json({
      output: result.output,
      tokens: result.tokens,
      cost: result.cost,
      credits_used: result.creditsUsed,
      credits_remaining: result.creditsRemaining,
      is_test: isTest ?? false,
      ticket_created: result.ticketCreated ?? false,
      ticket_type: result.ticketType ?? null,
      ticket_ref: result.ticketRef ?? null,
      event_created: result.eventCreated ?? false,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error ejecutando agente" },
      { status: 500 }
    );
  }
}

// GET: obtener stats de uso del agente
export async function GET(_req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const [stats, creditBalance] = await Promise.all([
    getAgentUsageStats(id),
    getCreditBalance(user.id, agent.type),
  ]);

  // Pruebas de este mes: ya no hay tope, se informan para dar contexto de gasto
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const { data: testJobs } = await (await import("@/lib/admin")).getAdmin()
    .from("agent_jobs")
    .select("credit_cost")
    .eq("agent_id", id)
    .eq("type", "test")
    .gte("created_at", monthStart);

  const testCount = testJobs?.length ?? 0;
  const testCreditsSpent = (testJobs ?? []).reduce(
    (sum: number, j: { credit_cost: number | null }) => sum + (j.credit_cost ?? 0),
    0
  );

  return NextResponse.json({
    stats,
    creditBalance,
    testUsage: {
      thisMonth: testCount,
      creditsSpent: testCreditsSpent,
      estimatedCost: TEST_CREDIT_ESTIMATE,
      creditsRemaining: creditBalance.remaining,
    },
  });
}
