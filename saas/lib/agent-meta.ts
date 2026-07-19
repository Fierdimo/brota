import type { IconName } from "@/components/ui/Icon";

/**
 * Metadata de presentación de los tipos de agente.
 *
 * Estaba duplicada (con variantes distintas) en dashboard, agents, agents/[id]
 * y planes: cada copia tenía su propio emoji y su propio hex. Una sola fuente
 * evita que "Soporte" sea verde en una página y azul en la siguiente.
 *
 * `accent` apunta a una CSS var, no a un hex, para que el color se adapte solo
 * en dark mode.
 */

export type AgentType = "leadgen" | "support" | "content" | "research" | "invoice";
export type AgentStatus = "inactive" | "active" | "paused";

export type AgentMeta = {
  name: string;
  icon: IconName;
  accent: string;
  tint: string;
  description: string;
};

export const AGENT_META: Record<AgentType, AgentMeta> = {
  leadgen: {
    name: "LeadGen",
    icon: "leadgen",
    accent: "var(--agent-leadgen)",
    tint: "var(--agent-leadgen-tint)",
    description: "Captación automatizada de clientes",
  },
  support: {
    name: "Soporte",
    icon: "support",
    accent: "var(--agent-support)",
    tint: "var(--agent-support-tint)",
    description: "Atención al cliente por WhatsApp y web",
  },
  content: {
    name: "Contenido",
    icon: "content",
    accent: "var(--agent-content)",
    tint: "var(--agent-content-tint)",
    description: "Generación de contenido para redes",
  },
  research: {
    name: "Research",
    icon: "research",
    accent: "var(--agent-research)",
    tint: "var(--agent-research-tint)",
    description: "Análisis de mercado y reportes",
  },
  invoice: {
    name: "Invoice & Pay",
    icon: "invoice",
    accent: "var(--agent-invoice)",
    tint: "var(--agent-invoice-tint)",
    description: "Facturación y cobros automatizados",
  },
};

export const AGENT_TYPES = Object.keys(AGENT_META) as AgentType[];

export function agentMeta(type: string): AgentMeta {
  return AGENT_META[type as AgentType] ?? {
    name: type,
    icon: "agents",
    accent: "var(--muted)",
    tint: "var(--surface-3)",
    description: "",
  };
}

export const STATUS_META: Record<AgentStatus, { label: string; dot: string; badge: string }> = {
  active: { label: "Activo", dot: "dot-active", badge: "badge-success" },
  paused: { label: "Pausado", dot: "dot-paused", badge: "badge-warn" },
  inactive: { label: "Inactivo", dot: "dot-inactive", badge: "badge" },
};

export const PLAN_DISPLAY: Record<string, string> = {
  none: "Sin plan",
  starter: "Starter",
  growth: "Growth",
  enterprise: "Enterprise",
};

/** Umbrales de consumo: por encima de 90% es rojo, de 75% ámbar. */
export function usageTone(percentage: number): "" | "is-warn" | "is-danger" {
  if (percentage >= 90) return "is-danger";
  if (percentage >= 75) return "is-warn";
  return "";
}

/** "hace 5 min" / "hace 3 h" / "hace 2 d" — más legible que un timestamp crudo. */
export function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "recién";
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `hace ${days} d`;
  return new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short" });
}
