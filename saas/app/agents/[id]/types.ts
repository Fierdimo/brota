/**
 * Tipos compartidos por las secciones del detalle de agente.
 *
 * Vivían todos en el page.tsx de 3.146 líneas junto a los once componentes de
 * tab. Separarlos deja que cada sección importe solo lo suyo.
 */

export type { AgentType, AgentStatus } from "@/lib/agent-meta";

import type { AgentType } from "@/lib/agent-meta";

export type Agent = {
  id: string;
  type: AgentType;
  name: string;
  config: Record<string, unknown>;
  status: "inactive" | "active" | "paused";
  usage_count: number;
  usage_limit: number;
  created_at: string;
};

export type AgentPrompt = {
  system_prompt: string;
  sub_prompt: string;
  base_prompt: string;
  user_prompt_template: string | null;
  temperature: number;
  max_tokens: number;
  model: string;
};

export type KnowledgeDoc = {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  ocr_status: string;
  agent_id: string | null;
  created_at: string;
};

export type Conversation = {
  id: string;
  channel: string;
  channel_id: string;
  memory: Record<string, unknown>;
  created_at: string;
  messages: { id: string; role: string; content: string; created_at: string }[];
};

export type UsageStats = {
  total_jobs: number;
  total_tokens: number;
  total_cost_cents: number;
  month_tokens: number;
  month_cost_cents: number;
  month_jobs: number;
};

export type CreditBalance = {
  used: number;
  limit: number;
  remaining: number;
  percentage: number;
};

export type TestUsage = {
  thisMonth: number;
  creditsSpent: number;
  estimatedCost: number;
  creditsRemaining: number;
};

/** Agentes que no muestran conversaciones: no conversan con nadie. */
export const HIDE_CONVERSATIONS: AgentType[] = ["leadgen", "research"];

/**
 * Los inputs ya toman su estilo de globals.css. Se mantiene el objeto vacío
 * porque las secciones lo esparcen en decenas de lugares (`{...INPUT_STYLE}`)
 * y sacarlo de todas ellas es un diff mucho más grande que el valor que suma.
 */
export const INPUT_STYLE: React.CSSProperties = {};
