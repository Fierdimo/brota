import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getAgents,
  createAgent,
  getAgentStats,
  getPlanAgentsLimit,
  type AgentType,
} from "@/lib/agents";
import { getAccount } from "@/lib/account";
import { getUncustomizedAgentIds } from "@/lib/prompts";
import { isAgentTypeAvailable, agentMeta } from "@/lib/agent-meta";
import { checkBasePlanAccess, checkAddonAccess } from "@/lib/subscriptions";

// Mapeo agente → addon requerido (null = requiere plan base)
const AGENT_ADDON_MAP: Record<AgentType, string | null> = {
  leadgen: null,     // Requiere plan base
  support: "support",
  content: "content",
  research: "research",
  invoice: "invoice",
};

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
  const requiredAddon = AGENT_ADDON_MAP[type];

  if (requiredAddon === null) {
    // Agente base: requiere plan base activo
    const baseAccess = await checkBasePlanAccess(user.id);
    if (!baseAccess.hasAccess) {
      return NextResponse.json(
        {
          error: "Necesitas un plan base activo (Starter, Growth o Enterprise) para crear un agente LeadGen.",
          required: "base_plan",
        },
        { status: 403 }
      );
    }
  } else {
    // Agente addon: requiere addon específico
    const addonAccess = await checkAddonAccess(user.id, requiredAddon);
    if (!addonAccess.hasAccess) {
      const addonNames: Record<string, string> = {
        support: "Soporte",
        content: "Contenido",
        research: "Research",
        invoice: "Invoice & Pay",
      };
      return NextResponse.json(
        {
          error: `Necesitas contratar el addon de ${addonNames[requiredAddon]} para crear este agente.`,
          required: "addon",
          addon: requiredAddon,
        },
        { status: 403 }
      );
    }
  }

  // ── Verificar límite de agentes ────────────────────────────────
  const account = await getAccount(user.id);
  const agents = await getAgents(user.id);
  const limit = account ? getPlanAgentsLimit(account.plan) : 0;

  if (limit > 0 && agents.length >= limit) {
    return NextResponse.json(
      { error: `Tu plan permite máximo ${limit} agentes. Actualiza tu plan para agregar más.` },
      { status: 403 }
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
