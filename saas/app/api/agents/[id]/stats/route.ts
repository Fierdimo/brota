import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAgent, getAgents } from "@/lib/agents";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Stats básicas del agente
  return NextResponse.json({
    agent_id: agent.id,
    type: agent.type,
    status: agent.status,
    usage_count: agent.usage_count,
    // El cupo dejó de ser del agente: ahora todos los agentes consumen del pool
    // compartido del negocio, y el único límite propio es monthly_credit_cap
    // (null = sin tope). Ver el saldo real en /api/credit-balances.
    monthly_credit_cap: agent.monthly_credit_cap,
    created_at: agent.created_at,
    last_active: agent.updated_at,
  });
}
