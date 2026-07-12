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

  return NextResponse.json({ agents, stats });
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

  // Verificar límites del plan
  const account = await getAccount(user.id);
  if (!account || account.plan === "none") {
    return NextResponse.json({ error: "Necesitas un plan activo" }, { status: 403 });
  }

  const agents = await getAgents(user.id);
  const limit = getPlanAgentsLimit(account.plan);

  if (agents.length >= limit) {
    return NextResponse.json(
      { error: `Tu plan ${account.plan} permite máximo ${limit} agentes. Actualiza tu plan para agregar más.` },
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
