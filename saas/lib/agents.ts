import { getAdmin } from "@/lib/admin";

export type AgentType = "leadgen" | "support" | "content" | "research" | "invoice";
export type AgentStatus = "inactive" | "active" | "paused";

export type Agent = {
  id: string;
  user_id: string;
  area_id: string | null;
  type: AgentType;
  name: string;
  config: Record<string, unknown>;
  status: AgentStatus;
  usage_count: number;
  usage_limit: number;
  created_at: string;
  updated_at: string;
};

export type AgentInput = {
  type: AgentType;
  name: string;
  area_id?: string;
  config?: Record<string, unknown>;
  usage_limit?: number;
};

export type AgentStats = {
  total_agents: number;
  active_agents: number;
  total_usage: number;
  by_type: Record<AgentType, number>;
};

// Límites de agentes por plan
const PLAN_AGENTS_LIMIT: Record<string, number> = {
  none: 0,
  starter: 1,
  growth: 2,
  enterprise: 999,
};

export function getPlanAgentsLimit(plan: string): number {
  return PLAN_AGENTS_LIMIT[plan] || 0;
}

// Agentes incluidos por plan
export const PLAN_AGENTS: Record<string, AgentType[]> = {
  starter: ["leadgen"],
  growth: ["leadgen", "support"],
  enterprise: ["leadgen", "support", "content", "research", "invoice"],
};

// Información de display por tipo
export const AGENT_TYPE_INFO: Record<AgentType, { name: string; icon: string; description: string }> = {
  leadgen: {
    name: "LeadGen",
    icon: "🎯",
    description: "Captación automatizada de clientes potenciales",
  },
  support: {
    name: "Soporte",
    icon: "💬",
    description: "Atención al cliente por WhatsApp y web",
  },
  content: {
    name: "Contenido",
    icon: "📝",
    description: "Generación y publicación de contenido para redes",
  },
  research: {
    name: "Research",
    icon: "📊",
    description: "Análisis de mercado y reportes competitivos",
  },
  invoice: {
    name: "Invoice & Pay",
    icon: "💰",
    description: "Facturación y cobros automatizados",
  },
};

export async function getAgents(userId: string): Promise<Agent[]> {
  const { data } = await getAdmin()
    .from("agents")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  return (data as Agent[]) || [];
}

export async function getAgent(userId: string, agentId: string): Promise<Agent | null> {
  const { data } = await getAdmin()
    .from("agents")
    .select("*")
    .eq("id", agentId)
    .eq("user_id", userId)
    .single();
  return (data as Agent) ?? null;
}

export async function createAgent(userId: string, input: AgentInput): Promise<Agent> {
  const { data, error } = await getAdmin()
    .from("agents")
    .insert({
      user_id: userId,
      type: input.type,
      name: input.name,
      area_id: input.area_id || null,
      config: input.config || {},
      usage_limit: input.usage_limit || 0,
      status: "inactive",
    })
    .select()
    .single();

  if (error) throw error;
  return data as Agent;
}

export async function updateAgent(
  userId: string,
  agentId: string,
  fields: Partial<Pick<Agent, "name" | "config" | "area_id" | "usage_limit">>
): Promise<void> {
  await getAdmin()
    .from("agents")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", agentId)
    .eq("user_id", userId);
}

export async function toggleAgent(
  userId: string,
  agentId: string
): Promise<AgentStatus> {
  const agent = await getAgent(userId, agentId);
  if (!agent) throw new Error("Agent not found");

  const newStatus: AgentStatus = agent.status === "active" ? "inactive" : "active";

  await getAdmin()
    .from("agents")
    .update({ status: newStatus, updated_at: new Date().toISOString() })
    .eq("id", agentId)
    .eq("user_id", userId);

  return newStatus;
}

export async function deleteAgent(userId: string, agentId: string): Promise<void> {
  await getAdmin()
    .from("agents")
    .update({ status: "inactive", updated_at: new Date().toISOString() })
    .eq("id", agentId)
    .eq("user_id", userId);
}

export async function getAgentStats(userId: string): Promise<AgentStats> {
  const agents = await getAgents(userId);

  const byType: Record<AgentType, number> = {
    leadgen: 0,
    support: 0,
    content: 0,
    research: 0,
    invoice: 0,
  };

  let totalUsage = 0;
  let activeCount = 0;

  for (const agent of agents) {
    byType[agent.type]++;
    totalUsage += agent.usage_count;
    if (agent.status === "active") activeCount++;
  }

  return {
    total_agents: agents.length,
    active_agents: activeCount,
    total_usage: totalUsage,
    by_type: byType,
  };
}

export async function incrementAgentUsage(agentId: string): Promise<void> {
  const { data } = await getAdmin()
    .from("agents")
    .select("usage_count")
    .eq("id", agentId)
    .single();

  await getAdmin()
    .from("agents")
    .update({
      usage_count: (data?.usage_count || 0) + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", agentId);
}

// ── Desactivación / reactivación por suscripción ────────────────

// Mapeo addon plan → tipo de agente
const ADDON_TO_AGENT_TYPE: Record<string, AgentType> = {
  support: "support",
  content: "content",
  research: "research",
  invoice: "invoice",
};

// Desactivar agentes cuando una suscripción se cancela (efectivamente).
// Si se cancela el plan base → desactivar leadgen.
// Si se cancela un addon → desactivar agentes de ese tipo.
// Solo desactiva agentes que estén active.
export async function deactivateAgentsForSubscription(
  userId: string,
  subType: "base" | "addon",
  subPlan: string
): Promise<number> {
  let targetTypes: AgentType[];

  if (subType === "base") {
    // Plan base controla leadgen
    targetTypes = ["leadgen"];
  } else {
    // addon controla su tipo de agente
    const agentType = ADDON_TO_AGENT_TYPE[subPlan];
    targetTypes = agentType ? [agentType] : [];
  }

  if (targetTypes.length === 0) return 0;

  // Solo desactivar agentes activos de esos tipos
  const { data } = await getAdmin()
    .from("agents")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "active")
    .in("type", targetTypes);

  if (!data || data.length === 0) return 0;

  const ids = data.map((a) => a.id);

  await getAdmin()
    .from("agents")
    .update({ status: "inactive", updated_at: new Date().toISOString() })
    .in("id", ids);

  console.log(`[agents] Deactivated ${ids.length} agents for user=${userId} sub=${subType}:${subPlan}`);
  return ids.length;
}

// Reactivar agentes cuando una suscripción se activa (renueva o se crea nueva).
// Si se activa un plan base → reactivar leadgen (los que estaban inactivos).
// Si se activa un addon → reactivar agentes de ese tipo.
export async function reactivateAgentsForSubscription(
  userId: string,
  subType: "base" | "addon",
  subPlan: string
): Promise<number> {
  let targetTypes: AgentType[];

  if (subType === "base") {
    targetTypes = ["leadgen"];
  } else {
    const agentType = ADDON_TO_AGENT_TYPE[subPlan];
    targetTypes = agentType ? [agentType] : [];
  }

  if (targetTypes.length === 0) return 0;

  // Reactivar agentes inactivos de esos tipos (no los pausados)
  const { data } = await getAdmin()
    .from("agents")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "inactive")
    .in("type", targetTypes);

  if (!data || data.length === 0) return 0;

  const ids = data.map((a) => a.id);

  await getAdmin()
    .from("agents")
    .update({ status: "active", updated_at: new Date().toISOString() })
    .in("id", ids);

  console.log(`[agents] Reactivated ${ids.length} agents for user=${userId} sub=${subType}:${subPlan}`);
  return ids.length;
}
