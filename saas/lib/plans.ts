export type PlanKey = "starter" | "growth" | "enterprise";
export type AddonKey = "support" | "content" | "research" | "invoice";
export type AnyPlan = PlanKey | AddonKey;
export type TokenPackKey = "tokens_10k" | "tokens_50k" | "tokens_100k";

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
  { name: string; price: string; period: string; description: string }
> = {
  support: {
    name: "Soporte",
    price: "$500",
    period: "/mes",
    description: "Atención al cliente por WhatsApp y web con IA",
  },
  content: {
    name: "Contenido",
    price: "$400",
    period: "/mes",
    description: "Generación y publicación de contenido para redes",
  },
  research: {
    name: "Research",
    price: "$1,000",
    period: "/entrega",
    description: "Análisis de mercado y reportes competitivos",
  },
  invoice: {
    name: "Invoice & Pay",
    price: "$600",
    period: "/mes",
    description: "Facturación y cobros automatizados",
  },
};

// Agentes incluidos por plan base (solo LeadGen; addons se compran por separado)
// El icono sale de AGENT_META vía ADDON_TO_AGENT: mantenerlo acá duplicaba la
// identidad visual de cada agente en dos lugares.
export const PLAN_AGENTS: Record<PlanKey, { name: string }[]> = {
  starter: [{ name: "LeadGen" }],
  growth: [{ name: "LeadGen" }],
  enterprise: [{ name: "LeadGen" }],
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

// ── Token Packs (compra adicional de créditos) ───────────────

export type TokenPack = {
  key: TokenPackKey;
  name: string;
  credits: number;
  price: number; // cents
  priceFormatted: string;
  perCredit: number; // cents per credit
  savings?: string; // e.g. "20% off"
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

// Server-only: resolve Stripe price ID for token pack
export function tokenPackPriceId(pack: TokenPackKey): string | null {
  const map: Record<TokenPackKey, string | undefined> = {
    tokens_10k: process.env.STRIPE_PRICE_TOKENS_10K,
    tokens_50k: process.env.STRIPE_PRICE_TOKENS_50K,
    tokens_100k: process.env.STRIPE_PRICE_TOKENS_100K,
  };
  return map[pack] ?? null;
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
