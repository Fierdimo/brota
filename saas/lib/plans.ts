/**
 * Catálogo de productos.
 *
 * Un producto = un agente. Antes había dos clases: "planes base"
 * (Starter/Growth/Enterprise, que desbloqueaban LeadGen) y "addons" (un agente
 * cada uno). Esa división dejó de tener sentido cuando todos los agentes
 * pasaron a cobrarse igual, por consumo de créditos: lo único que los
 * diferenciaba era cuánto consumen, no a qué categoría pertenecen.
 *
 * Ahora hay una sola forma: una suscripción por tipo de agente, con su cupo
 * mensual de créditos, más recargas de tokens cuando el cupo no alcanza.
 *
 * `type` en la tabla `subscriptions` queda siempre en "addon" por compatibilidad
 * con las filas y funciones existentes; ya no distingue nada.
 */

import { AGENT_TYPES, AGENT_META, type AgentType } from "@/lib/agent-meta";

export type AgentPlanKey = AgentType;
export type TokenPackKey = "tokens_10k" | "tokens_50k" | "tokens_100k";

/** Se conserva por las filas ya escritas; hoy todas las suscripciones son "addon". */
export type ProductType = "base" | "addon";

/**
 * Precio y cupo de cada agente. El cupo se expresa en créditos, que es lo que
 * el runtime descuenta: ~100 por operación simple del LLM.
 *
 * LeadGen hereda precio y cupo del viejo plan Starter — con el cobro por
 * análisis son ~1.000 leads al mes, que es lo que ese plan ya prometía.
 */
export const AGENT_PLANS: Record<
  AgentPlanKey,
  { price: string; period: string; priceCents: number; credits: number; features: string[] }
> = {
  leadgen: {
    price: "$499",
    period: "/mes",
    priceCents: 49900,
    credits: 100_000,
    features: ["~1.000 leads analizados/mes", "Fit score y pain points con IA", "Pipeline de ventas", "Entrega por WhatsApp, Telegram o webhook"],
  },
  support: {
    price: "$500",
    period: "/mes",
    priceCents: 50000,
    credits: 200_000,
    features: ["Atención por WhatsApp y web", "Tickets con escalación a humano", "Agendado en Google Calendar", "Base de conocimiento propia"],
  },
  content: {
    price: "$400",
    period: "/mes",
    priceCents: 40000,
    credits: 50_000,
    features: ["Libretos generados con IA", "Adaptación por plataforma", "Video con avatar o generativo", "Calendario de contenido"],
  },
  research: {
    price: "$1,000",
    period: "/mes",
    priceCents: 100000,
    credits: 30_000,
    features: ["Análisis de competencia", "Reportes de mercado", "Oportunidades de negocio"],
  },
  invoice: {
    price: "$600",
    period: "/mes",
    priceCents: 60000,
    credits: 100_000,
    features: ["Generación de facturas", "Recordatorios de pago", "Conciliación bancaria"],
  },
};

/** Info de display, derivada de AGENT_META para no duplicar nombre ni descripción. */
export function agentPlanInfo(key: AgentPlanKey) {
  const meta = AGENT_META[key];
  const plan = AGENT_PLANS[key];
  return {
    name: meta.name,
    description: meta.description,
    available: meta.available,
    ...plan,
  };
}

export const AGENT_PLAN_KEYS = AGENT_TYPES;

export function isAgentPlan(x: unknown): x is AgentPlanKey {
  return typeof x === "string" && (AGENT_TYPES as string[]).includes(x);
}

export function creditsFor(plan: string): number {
  return AGENT_PLANS[plan as AgentPlanKey]?.credits ?? 0;
}

// ── Token Packs (recarga de créditos) ────────────────────────

export type TokenPack = {
  key: TokenPackKey;
  name: string;
  credits: number;
  price: number; // cents
  priceFormatted: string;
  perCredit: number; // cents per credit
  savings?: string;
};

export const TOKEN_PACKS: TokenPack[] = [
  {
    key: "tokens_10k",
    name: "10,000 créditos",
    credits: 10_000,
    price: 1000, // $10
    priceFormatted: "$10",
    perCredit: 0.1,
  },
  {
    key: "tokens_50k",
    name: "50,000 créditos",
    credits: 50_000,
    price: 4000, // $40
    priceFormatted: "$40",
    perCredit: 0.08,
    savings: "20% off",
  },
  {
    key: "tokens_100k",
    name: "100,000 créditos",
    credits: 100_000,
    price: 7000, // $70
    priceFormatted: "$70",
    perCredit: 0.07,
    savings: "30% off",
  },
];

export function getTokenPack(key: TokenPackKey): TokenPack | undefined {
  return TOKEN_PACKS.find((p) => p.key === key);
}

// Solo servidor: resuelve price IDs desde env.

export function tokenPackPriceId(pack: TokenPackKey): string | null {
  const map: Record<TokenPackKey, string | undefined> = {
    tokens_10k: process.env.STRIPE_PRICE_TOKENS_10K,
    tokens_50k: process.env.STRIPE_PRICE_TOKENS_50K,
    tokens_100k: process.env.STRIPE_PRICE_TOKENS_100K,
  };
  return map[pack] ?? null;
}

function priceEnv(plan: AgentPlanKey): string | undefined {
  const map: Record<AgentPlanKey, string | undefined> = {
    leadgen: process.env.STRIPE_PRICE_LEADGEN,
    support: process.env.STRIPE_PRICE_SUPPORT,
    content: process.env.STRIPE_PRICE_CONTENT,
    research: process.env.STRIPE_PRICE_RESEARCH,
    invoice: process.env.STRIPE_PRICE_INVOICE,
  };
  return map[plan];
}

export function priceIdFor(plan: AgentPlanKey): string | null {
  return priceEnv(plan) ?? null;
}

/** Price ID de Stripe → qué agente es. */
export function productFromPriceId(priceId: string): { type: ProductType; plan: AgentPlanKey } | null {
  for (const key of AGENT_TYPES) {
    if (priceId && priceId === priceEnv(key)) return { type: "addon", plan: key };
  }
  return null;
}
