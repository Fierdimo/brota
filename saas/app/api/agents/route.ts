import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getAgents,
  createAgent,
  getAgentStats,
  type AgentType,
} from "@/lib/agents";
import { getAccount } from "@/lib/account";
import { getUncustomizedAgentIds } from "@/lib/prompts";
import { isAgentTypeAvailable, agentMeta } from "@/lib/agent-meta";
import { hasActiveSubscription } from "@/lib/subscriptions";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const [agents, stats] = await Promise.all([
    getAgents(user.id),
    getAgentStats(user.id),
  ]);

  const uncustomized = await getUncustomizedAgentIds(agents);

  return NextResponse.json({
    agents: agents.map((a) => ({ ...a, prompt_customized: !uncustomized.has(a.id) })),
    stats,
  });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json();
  const { type, name, brief, config } = body as {
    type: AgentType;
    name: string;
    brief?: string;
    config?: Record<string, unknown>;
  };

  if (!type || !name) {
    return NextResponse.json({ error: "type y name son requeridos" }, { status: 400 });
  }

  const validTypes: AgentType[] = ["leadgen", "support", "content", "research", "invoice"];
  if (!validTypes.includes(type)) {
    return NextResponse.json({ error: "Tipo de agente inválido" }, { status: 400 });
  }

  // Tipos marcados como "Próximamente": no se crean nuevos. Los que ya existan
  // siguen funcionando — despublicar un producto no es motivo para romperle la
  // cuenta a quien ya lo tenía.
  if (!isAgentTypeAvailable(type)) {
    return NextResponse.json(
      { error: `El agente ${agentMeta(type).name} todavía no está disponible.`, required: "coming_soon" },
      { status: 400 },
    );
  }

  // ── Único gate: la suscripción ─────────────────────────────────
  // Ya no se verifica acceso POR TIPO. La suscripción es una sola y habilita
  // los tres tipos; antes había que contratar "Contenido" para crear un agente
  // de contenido, y eso desapareció junto con las suscripciones por tipo.
  if (!(await hasActiveSubscription(user.id))) {
    return NextResponse.json(
      { error: "Necesitás una suscripción activa para crear agentes.", required: "subscription" },
      { status: 403 }
    );
  }

  // Agentes ILIMITADOS: ya no hay un tope de uno por tipo. Cada agente es una
  // campaña, así que tener dos LeadGen (uno para el 2x1, otro para descuentos
  // del finde) o dos de Contenido (TikTok y Facebook) es el caso normal, no un
  // error. Lo único que limita es el consumo del pool compartido.

  try {
    const agent = await createAgent(user.id, {
      type,
      name,
      brief,
      config,
    });
    return NextResponse.json({ agent }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "Error creando agente" }, { status: 500 });
  }
}
