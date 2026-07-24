/**
 * Catálogo de productos.
 *
 * Hay UN plan. Antes había una suscripción por tipo de agente, cada una con su
 * propio cupo de créditos, y antes de eso planes base + addons. Las dos formas
 * partían la misma bolsa en compartimentos que el usuario no pedía: si tenías
 * LeadGen y Contenido y te sobraban créditos en uno, no podías usarlos en el
 * otro.
 *
 * Ahora hay una sola suscripción y un solo pool. Los agentes son ilimitados y
 * de cualquier tipo; lo único que limita es el consumo. Lo que se diferencia
 * por actividad es el COSTO (ver CREDIT_COSTS en lib/subscriptions.ts), no el
 * permiso.
 */

export type TokenPackKey = "tokens_10k" | "tokens_50k" | "tokens_100k";

/**
 * El plan.
 *
 * ⚠️ Precio y cupo son PROVISORIOS — están para que el producto exista y el
 * flujo de checkout funcione. Cuando se definan los definitivos se cambian acá
 * y en el price ID de Stripe (STRIPE_PRICE_BROTA); no hay nada más que tocar.
 */
export const PLAN = {
  key: "brota",
  name: "Brota",
  price: "$199",
  period: "/mes",
  priceCents: 19900,
  credits: 200_000,
  features: [
    "Agentes ilimitados",
    "LeadGen, Soporte y Contenido, todos incluidos",
    "Una sola bolsa de créditos para todo",
    "Base de conocimiento compartida por tus agentes",
    "Recargas de tokens cuando se te acaba",
  ],
} as const;

export type PlanKey = typeof PLAN.key;

export function isPlan(x: unknown): x is PlanKey {
  return x === PLAN.key;
}

/** Cupo mensual del plan. `plan` se acepta por compatibilidad con las filas. */
export function creditsFor(_plan?: string): number {
  return PLAN.credits;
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

export function planPriceId(): string | null {
  return process.env.STRIPE_PRICE_BROTA ?? null;
}

/**
 * Price ID de Stripe → qué se compró.
 *
 * Ya no mapea precio → tipo de agente: con un plan único solo hay que
 * distinguir la suscripción de una recarga de tokens.
 */
export function productFromPriceId(
  priceId: string
): { kind: "plan" } | { kind: "tokens"; pack: TokenPackKey } | null {
  if (!priceId) return null;
  if (priceId === planPriceId()) return { kind: "plan" };
  for (const pack of TOKEN_PACKS) {
    if (priceId === tokenPackPriceId(pack.key)) return { kind: "tokens", pack: pack.key };
  }
  return null;
}

// ── Servicios a medida (venta con conversación, no self-serve) ─────

/**
 * Lo que NO se compra con un botón.
 *
 * El plan cubre a quien quiere resolverlo solo; esto es para el que llega con
 * un problema que no entra en un agente — integrar con su sistema, migrar un
 * proceso, o simplemente entender por dónde empezar. Es otro tipo de cliente y
 * otro ticket promedio, y hasta ahora no había dónde ofrecérselo.
 *
 * Van con contacto y no con checkout a propósito: cotizar un proyecto sin
 * hablarlo antes es la forma más rápida de cotizarlo mal.
 */
export type CustomService = {
  key: string;
  name: string;
  price: string;
  description: string;
  bullets: string[];
};

export const CUSTOM_SERVICES: CustomService[] = [
  {
    key: "consultoria",
    name: "Consultoría",
    price: "$150–$300/h",
    description: "Una sesión para decidir qué automatizar y qué no.",
    bullets: [
      "Diagnóstico de procesos",
      "Qué conviene automatizar primero",
      "Arquitectura y elección de stack",
      "Revisión de agentes ya andando",
    ],
  },
  {
    key: "integracion",
    name: "API de automatización",
    price: "$2.000–$8.000",
    description: "Conectamos tus sistemas con lo que ya usás.",
    bullets: [
      "Integración con tu CRM o ERP",
      "Webhooks y sincronización",
      "Migración de procesos manuales",
    ],
  },
  {
    key: "proyecto",
    name: "Proyecto a medida",
    price: "$5.000–$20.000",
    description: "Una app completa con agentes adentro.",
    bullets: [
      "Web app o dashboard propio",
      "Agentes integrados a tu flujo",
      "Diseño e implementación end-to-end",
    ],
  },
];

/**
 * A dónde van las consultas de servicios a medida.
 *
 * WhatsApp primero, y no por comodidad: del otro lado puede haber un agente de
 * Soporte de Brota atendiendo, que califica al prospecto (qué negocio tiene,
 * qué necesita, qué presupuesto maneja) y escala a un humano recién cuando hay
 * algo concreto. Es el mismo flujo de tickets que ya corre para los clientes
 * — no hay que construir el filtro, hay que configurarlo.
 *
 * El email queda como alternativa para quien no usa WhatsApp. Si no hay
 * ninguno seteado, la sección no se muestra: ofrecer un contacto que no llega
 * a ningún lado es peor que no ofrecerlo.
 *
 * Son `NEXT_PUBLIC_` porque los links los arma el browser.
 */
export type ContactChannel =
  | { kind: "whatsapp"; phone: string }
  | { kind: "email"; email: string };

export function contactChannel(): ContactChannel | null {
  const phone = process.env.NEXT_PUBLIC_CONTACT_WHATSAPP?.replace(/[^0-9]/g, "");
  if (phone) return { kind: "whatsapp", phone };

  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  if (email) return { kind: "email", email };

  return null;
}

/** Link de contacto para un servicio, con el asunto/mensaje ya puesto. */
export function contactLinkFor(channel: ContactChannel, serviceName: string): string {
  const intro = `Hola, me interesa ${serviceName.toLowerCase()}.`;

  if (channel.kind === "whatsapp") {
    // wa.me abre el chat con el texto cargado; el agente del otro lado arranca
    // sabiendo por qué servicio vino y no tiene que preguntarlo.
    return `https://wa.me/${channel.phone}?text=${encodeURIComponent(intro)}`;
  }

  const body = `${intro}\n\nContame de tu negocio y qué necesitás resolver:\n`;
  return `mailto:${channel.email}?subject=${encodeURIComponent(`Consulta: ${serviceName}`)}&body=${encodeURIComponent(body)}`;
}
