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
import { checkAddonAccess } from "@/lib/subscriptions";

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
  const { type, name, area_id, config, usage_limit } = body as {
    type: AgentType;
    name: string;
    area_id?: string;
    config?: Record<string, unknown>;
    usage_limit?: number;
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

  // ── Verificar acceso al tipo de agente ─────────────────────────
  // Cada agente es su propia suscripción: no hay plan base que desbloquee unos
  // y addons que desbloqueen otros.
  const access = await checkAddonAccess(user.id, type);
  if (!access.hasAccess) {
    return NextResponse.json(
      {
        error: `Necesitás contratar el agente ${agentMeta(type).name} para crearlo.`,
        required: "subscription",
        agent: type,
      },
      { status: 403 }
    );
  }

  // Un agente por suscripción: no hace falta un límite aparte. Antes el plan
  // base traía un cupo de agentes; ahora tener la suscripción ES el permiso, y
  // el chequeo de arriba ya lo cubre.
  const agents = await getAgents(user.id);
  if (agents.some((a) => a.type === type)) {
    return NextResponse.json(
      { error: `Ya tenés un agente ${agentMeta(type).name}.` },
      { status: 409 }
    );
  }

  try {
    const agent = await createAgent(user.id, {
      type,
      name,
      area_id,
      config,
      usage_limit,
    });
    return NextResponse.json({ agent }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "Error creando agente" }, { status: 500 });
  }
}
