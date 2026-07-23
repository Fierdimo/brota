import { getAdmin } from "@/lib/admin";
import { getBusiness } from "@/lib/business";

export type AgentType = "leadgen" | "support" | "content" | "research" | "invoice";
export type AgentStatus = "inactive" | "active" | "paused";

export type Agent = {
  id: string;
  user_id: string;
  business_id: string;
  type: AgentType;
  name: string;
  /** El encargo específico de esta campaña, en texto libre. */
  brief: string;
  config: Record<string, unknown>;
  status: AgentStatus;
  /** null = sin tope propio; solo lo limita el pool del negocio. */
  monthly_credit_cap: number | null;
  usage_count: number;
  created_at: string;
  updated_at: string;
};

export type AgentInput = {
  type: AgentType;
  name: string;
  brief?: string;
  config?: Record<string, unknown>;
};

export type AgentStats = {
  total_agents: number;
  active_agents: number;
  total_usage: number;
  by_type: Record<AgentType, number>;
};

// Límites de agentes por plan
// Agentes incluidos por plan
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

/**
 * Crea un agente, que en el modelo nuevo es una campaña del negocio.
 *
 * Exige que el negocio exista: `agents.business_id` es NOT NULL a propósito, y
 * un agente sin negocio no tendría de dónde sacar ni la identidad ni el
 * conocimiento — respondería en genérico, que es justamente lo que este modelo
 * viene a resolver.
 */
export async function createAgent(userId: string, input: AgentInput): Promise<Agent> {
  const business = await getBusiness(userId);
  if (!business) {
    throw new Error("Configurá tu negocio antes de crear agentes.");
  }

  const { data, error } = await getAdmin()
    .from("agents")
    .insert({
      user_id: userId,
      business_id: business.id,
      type: input.type,
      name: input.name,
      brief: input.brief || "",
      config: input.config || {},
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
  fields: Partial<Pick<Agent, "name" | "brief" | "config" | "monthly_credit_cap">>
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

// Mapeo plan de suscripción → tipo de agente. Cada tipo es su propia
// suscripción (ver lib/plans.ts), así que hoy es 1:1 — queda como mapa, no
// como identidad directa, porque `plan` es un string suelto (viene de Stripe)
// y esto es lo que valida que sea un AgentType real.
const SUBSCRIPTION_PLAN_TO_AGENT_TYPE: Record<string, AgentType> = {
  leadgen: "leadgen",
  support: "support",
  content: "content",
  research: "research",
  invoice: "invoice",
};

// Desactivar los agentes de un tipo cuando su suscripción se cancela
// (efectivamente). Solo desactiva agentes que estén active.
export async function deactivateAgentsForSubscription(
  userId: string,
  subPlan: string
): Promise<number> {
  const agentType = SUBSCRIPTION_PLAN_TO_AGENT_TYPE[subPlan];
  if (!agentType) return 0;

  // Solo desactivar agentes activos de ese tipo
  const { data } = await getAdmin()
    .from("agents")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "active")
    .eq("type", agentType);

  if (!data || data.length === 0) return 0;

  const ids = data.map((a) => a.id);

  await getAdmin()
    .from("agents")
    .update({ status: "inactive", updated_at: new Date().toISOString() })
    .in("id", ids);

  console.log(`[agents] Deactivated ${ids.length} agents for user=${userId} plan=${subPlan}`);
  return ids.length;
}

// Reactivar los agentes de un tipo cuando su suscripción se activa (renueva o
// se crea nueva). Reactiva solo los que estaban inactive (no los pausados).
export async function reactivateAgentsForSubscription(
  userId: string,
  subPlan: string
): Promise<number> {
  const agentType = SUBSCRIPTION_PLAN_TO_AGENT_TYPE[subPlan];
  if (!agentType) return 0;

  const { data } = await getAdmin()
    .from("agents")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "inactive")
    .eq("type", agentType);

  if (!data || data.length === 0) return 0;

  const ids = data.map((a) => a.id);

  await getAdmin()
    .from("agents")
    .update({ status: "active", updated_at: new Date().toISOString() })
    .in("id", ids);

  console.log(`[agents] Reactivated ${ids.length} agents for user=${userId} plan=${subPlan}`);
  return ids.length;
}
