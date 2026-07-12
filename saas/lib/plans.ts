export type PlanKey = "starter" | "growth" | "enterprise";
export type AddonKey = "support" | "content" | "research" | "invoice";
export type AnyPlan = PlanKey | AddonKey;

// Todos los productos
export type ProductType = "base" | "addon";

// Info de display (segura para el cliente; no expone price IDs).
export const PLAN_INFO: Record<
  PlanKey,
  { name: string; price: string; period: string; features: string[]; popular?: boolean }
> = {
  starter: {
    name: "Starter",
    price: "$499",
    period: "/mes",
    features: ["1,000 mensajes de outreach/mes", "Soporte por WhatsApp"],
  },
  growth: {
    name: "Growth",
    price: "$1,499",
    period: "/mes",
    popular: true,
    features: ["5,000 mensajes de outreach/mes", "Dashboard completo", "Integración WhatsApp + CRM"],
  },
  enterprise: {
    name: "Enterprise",
    price: "$3,999",
    period: "/mes",
    features: ["Mensajes ilimitados", "Integraciones a la medida", "Soporte prioritario"],
  },
};

export const ADDON_INFO: Record<
  AddonKey,
  { name: string; price: string; period: string; icon: string; description: string }
> = {
  support: {
    name: "Soporte",
    price: "$1,000",
    period: "/mes",
    icon: "💬",
    description: "Atención al cliente por WhatsApp y web con IA",
  },
  content: {
    name: "Contenido",
    price: "$800",
    period: "/mes",
    icon: "📝",
    description: "Generación y publicación de contenido para redes",
  },
  research: {
    name: "Research",
    price: "$2,000",
    period: "/entrega",
    icon: "📊",
    description: "Análisis de mercado y reportes competitivos",
  },
  invoice: {
    name: "Invoice & Pay",
    price: "$1,200",
    period: "/mes",
    icon: "💰",
    description: "Facturación y cobros automatizados",
  },
};

// Agentes incluidos por plan base (solo LeadGen; addons se compran por separado)
export const PLAN_AGENTS: Record<PlanKey, { icon: string; name: string }[]> = {
  starter: [{ icon: "🎯", name: "LeadGen" }],
  growth: [{ icon: "🎯", name: "LeadGen" }],
  enterprise: [{ icon: "🎯", name: "LeadGen" }],
};

// Límite de agentes incluidos en plan base (addons son independientes)
export const PLAN_AGENTS_LIMIT: Record<PlanKey, number> = {
  starter: 0,
  growth: 0,
  enterprise: 0,
};

// Mapeo addon → agente type
export const ADDON_TO_AGENT: Record<AddonKey, string> = {
  support: "support",
  content: "content",
  research: "research",
  invoice: "invoice",
};

export function isPlan(x: unknown): x is PlanKey {
  return x === "starter" || x === "growth" || x === "enterprise";
}

export function isAddon(x: unknown): x is AddonKey {
  return x === "support" || x === "content" || x === "research" || x === "invoice";
}

export function isAnyPlan(x: unknown): x is AnyPlan {
  return isPlan(x) || isAddon(x);
}

// Solo servidor: resuelve el price ID desde env.
export function priceIdFor(plan: AnyPlan): string | null {
  const map: Record<AnyPlan, string | undefined> = {
    starter: process.env.STRIPE_PRICE_STARTER,
    growth: process.env.STRIPE_PRICE_GROWTH,
    enterprise: process.env.STRIPE_PRICE_ENTERPRISE,
    support: process.env.STRIPE_PRICE_SUPPORT,
    content: process.env.STRIPE_PRICE_CONTENT,
    research: process.env.STRIPE_PRICE_RESEARCH,
    invoice: process.env.STRIPE_PRICE_INVOICE,
  };
  return map[plan] ?? null;
}

// Determinar tipo (base o addon) desde price ID
export function productTypeFromPriceId(priceId: string): { type: ProductType; plan: string } | null {
  if (priceId === process.env.STRIPE_PRICE_STARTER) return { type: "base", plan: "starter" };
  if (priceId === process.env.STRIPE_PRICE_GROWTH) return { type: "base", plan: "growth" };
  if (priceId === process.env.STRIPE_PRICE_ENTERPRISE) return { type: "base", plan: "enterprise" };
  if (priceId === process.env.STRIPE_PRICE_SUPPORT) return { type: "addon", plan: "support" };
  if (priceId === process.env.STRIPE_PRICE_CONTENT) return { type: "addon", plan: "content" };
  if (priceId === process.env.STRIPE_PRICE_RESEARCH) return { type: "addon", plan: "research" };
  if (priceId === process.env.STRIPE_PRICE_INVOICE) return { type: "addon", plan: "invoice" };
  return null;
}

export function planFromPriceId(priceId?: string | null): PlanKey | null {
  if (!priceId) return null;
  if (priceId === process.env.STRIPE_PRICE_STARTER) return "starter";
  if (priceId === process.env.STRIPE_PRICE_GROWTH) return "growth";
  if (priceId === process.env.STRIPE_PRICE_ENTERPRISE) return "enterprise";
  return null;
}
