import { getAdmin } from "@/lib/admin";

export type SubscriptionType = "base" | "addon";
export type SubscriptionStatus =
  | "active"
  | "canceled"
  | "past_due"
  | "unpaid"
  | "incomplete"
  | "incomplete_expired"
  | "trialing";

export type Subscription = {
  id: string;
  user_id: string;
  stripe_subscription_id: string;
  stripe_price_id: string;
  type: SubscriptionType;
  plan: string;
  status: SubscriptionStatus;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  credits_used: number;
  credits_limit: number;
  created_at: string;
  updated_at: string;
};

// Determinar si una suscripción con estado past_due sigue dentro del grace period
// (su current_period_end es en el futuro → Stripe sigue intentando cobrar).
export function isInGracePeriod(sub: Subscription): boolean {
  if (sub.status !== "past_due") return false;
  if (!sub.current_period_end) return false;
  return new Date(sub.current_period_end) > new Date();
}

// Determinar si una suscripción está "efectivamente activa" para el usuario.
// Activa = status active, O past_due pero dentro de grace period.
// En dev, tratar past_due como active siempre para poder testear.
const isDev = process.env.NODE_ENV !== "production";

export function isEffectivelyActive(sub: Subscription): boolean {
  if (sub.status === "active") return true;
  if (sub.status === "trialing") return true;
  if (isDev && sub.status === "past_due") return true;
  return isInGracePeriod(sub);
}

// Tier de planes base (para ordenar)
const BASE_PLAN_TIER: Record<string, number> = {
  starter: 1,
  growth: 2,
  enterprise: 3,
};

export function getBasePlanTier(plan: string): number {
  return BASE_PLAN_TIER[plan] || 0;
}

// Límites por plan base
const PLAN_LIMITS: Record<string, { usage: number; agents: number; credits: number }> = {
  starter: { usage: 1000, agents: 1, credits: 100_000 },
  growth: { usage: 5000, agents: 2, credits: 500_000 },
  enterprise: { usage: 999999, agents: 999, credits: 5_000_000 },
};

export function getPlanLimits(plan: string) {
  return PLAN_LIMITS[plan] || { usage: 0, agents: 0, credits: 0 };
}

// ── Costos en créditos por operación ─────────────────────────

export type OperationType =
  | "llm_simple"       // RAG, respuesta corta (~1k tokens)
  | "llm_complex"      // Análisis, reporte (~5k tokens)
  | "search_web"       // Búsqueda web + LLM
  | "whatsapp_send"    // Envío WhatsApp API
  | "telegram_send"    // Envío Telegram API
  | "content_publish"; // Publicación en redes

export const CREDIT_COSTS: Record<OperationType, number> = {
  llm_simple: 100,
  llm_complex: 500,
  search_web: 200,
  whatsapp_send: 50,
  telegram_send: 10,
  content_publish: 25,
};

export function getCreditCost(operation: OperationType): number {
  return CREDIT_COSTS[operation] || 0;
}

// ── Límites de addons standalone (sin plan base) ─────────────
export async function getSubscriptions(userId: string): Promise<Subscription[]> {
  const { data } = await getAdmin()
    .from("subscriptions")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  return (data as Subscription[]) || [];
}

// Obtener subscripción por Stripe subscription ID
export async function getSubscriptionByStripeId(
  stripeSubscriptionId: string
): Promise<Subscription | null> {
  const { data } = await getAdmin()
    .from("subscriptions")
    .select("*")
    .eq("stripe_subscription_id", stripeSubscriptionId)
    .single();
  return (data as Subscription) ?? null;
}

// Obtener subscripción activa de tipo base
export async function getActiveBaseSubscription(
  userId: string
): Promise<Subscription | null> {
  const { data } = await getAdmin()
    .from("subscriptions")
    .select("*")
    .eq("user_id", userId)
    .eq("type", "base")
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  return (data as Subscription) ?? null;
}

// Obtener subscripciones activas de tipo addon
export async function getActiveAddons(userId: string): Promise<Subscription[]> {
  const { data } = await getAdmin()
    .from("subscriptions")
    .select("*")
    .eq("user_id", userId)
    .eq("type", "addon")
    .eq("status", "active")
    .order("created_at", { ascending: false });
  return (data as Subscription[]) || [];
}

// Obtener el credits_limit para un plan específico
export function getPlanCreditsLimit(type: SubscriptionType, plan: string): number {
  if (type === "base") {
    return PLAN_LIMITS[plan]?.credits || 0;
  }
  // addon
  const addonMap: Record<string, number> = {
    support: 200_000,
    content: 50_000,
    research: 30_000,
    invoice: 100_000,
  };
  return addonMap[plan] || 0;
}

// Crear o actualizar subscripción (llamado por webhook)
export async function upsertSubscription(
  userId: string,
  stripeSubscriptionId: string,
  stripePriceId: string,
  type: SubscriptionType,
  plan: string,
  status: SubscriptionStatus,
  currentPeriodStart: string | null,
  currentPeriodEnd: string | null,
  cancelAtPeriodEnd: boolean = false,
  existingCreditsUsed?: number // preservar credits_used en updates
): Promise<Subscription> {
  const creditsLimit = getPlanCreditsLimit(type, plan);

  const { data, error } = await getAdmin()
    .from("subscriptions")
    .upsert(
      {
        user_id: userId,
        stripe_subscription_id: stripeSubscriptionId,
        stripe_price_id: stripePriceId,
        type,
        plan,
        status,
        current_period_start: currentPeriodStart,
        current_period_end: currentPeriodEnd,
        cancel_at_period_end: cancelAtPeriodEnd,
        credits_limit: creditsLimit,
        // preservar credits_used si se prove, si no dejar el default 0
        ...(existingCreditsUsed !== undefined ? { credits_used: existingCreditsUsed } : {}),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "stripe_subscription_id" }
    )
    .select()
    .single();

  if (error) throw error;
  return data as Subscription;
}

// Cancelar subscripción (efectivo al siguiente periodo)
export async function cancelSubscription(
  userId: string,
  subscriptionId: string
): Promise<void> {
  await getAdmin()
    .from("subscriptions")
    .update({
      cancel_at_period_end: true,
      updated_at: new Date().toISOString(),
    })
    .eq("id", subscriptionId)
    .eq("user_id", userId);
}

// Límites por addon standalone (cuando no hay plan base)
const ADDON_LIMITS: Record<string, { usage: number; agents: number; credits: number }> = {
  support: { usage: 500, agents: 1, credits: 200_000 },
  content: { usage: 300, agents: 1, credits: 50_000 },
  research: { usage: 100, agents: 1, credits: 30_000 },
  invoice: { usage: 500, agents: 1, credits: 100_000 },
};

// Derivar plan efectivo desde subscripciones activas (o en grace period)
export function deriveAccountFromSubscriptions(
  subscriptions: Subscription[]
): { plan: string; status: string; usageLimit: number; agentsLimit: number } {
  const active = subscriptions.filter(isEffectivelyActive);

  // Detectar si hay alguna en past_due (para el campo payment_failed)
  const hasPastDue = subscriptions.some(
    (s) => s.status === "past_due" && isInGracePeriod(s)
  );

  // Plan base más alto
  const activeBases = active
    .filter((s) => s.type === "base")
    .sort((a, b) => getBasePlanTier(b.plan) - getBasePlanTier(a.plan));

  const basePlan = activeBases[0]?.plan || "none";
  const limits = getPlanLimits(basePlan);

  // Contar addons activos
  const activeAddons = active.filter((s) => s.type === "addon");

  // Si hay plan base, usar sus límites
  if (basePlan !== "none") {
    return {
      plan: basePlan,
      status: hasPastDue ? "past_due" : "active",
      usageLimit: limits.usage,
      agentsLimit: activeAddons.length,
    };
  }

  // Si solo hay addons (sin plan base), derivar status y límites desde addons
  if (activeAddons.length > 0) {
    const addonUsage = activeAddons.reduce((sum, a) => {
      const addonLimits = ADDON_LIMITS[a.plan] || { usage: 0, agents: 0, credits: 0 };
      return sum + addonLimits.usage;
    }, 0);

    return {
      plan: "none",
      status: hasPastDue ? "past_due" : "active",
      usageLimit: addonUsage,
      agentsLimit: activeAddons.length,
    };
  }

  // Verificar si hay alguna cancelada que esté vigente hasta fin de periodo
  const cancelledButCurrent = subscriptions.filter(
    (s) =>
      s.status === "canceled" &&
      s.cancel_at_period_end &&
      s.current_period_end &&
      new Date(s.current_period_end) > new Date()
  );

  if (cancelledButCurrent.length > 0) {
    const cancelledBase = cancelledButCurrent
      .filter((s) => s.type === "base")
      .sort((a, b) => getBasePlanTier(b.plan) - getBasePlanTier(a.plan))[0];

    if (cancelledBase) {
      const cancelledLimits = getPlanLimits(cancelledBase.plan);
      return {
        plan: cancelledBase.plan,
        status: "active",
        usageLimit: cancelledLimits.usage,
        agentsLimit: 0,
      };
    }
  }

  // Sin nada activo
  return {
    plan: "none",
    status: "inactive",
    usageLimit: 0,
    agentsLimit: 0,
  };
}

// Actualizar accounts basado en subscripciones
export async function recalculateAccount(userId: string): Promise<void> {
  const subscriptions = await getSubscriptions(userId);
  const derived = deriveAccountFromSubscriptions(subscriptions);

  await getAdmin()
    .from("accounts")
    .update({
      plan: derived.plan,
      status: derived.status,
      usage_limit: derived.usageLimit,
      agents_limit: derived.agentsLimit,
    })
    .eq("id", userId);
}

// ── Verificación de acceso por addon ────────────────────────────

export type AddonAccessCheck = {
  hasAccess: boolean;
  subscription: Subscription | null;
  expiresAt: string | null;
  reason?: "no_subscription" | "canceled" | "past_due_expired";
};

// Verificar si un usuario tiene acceso a un addon específico.
// El addon está disponible si:
//   1. Hay una suscripción activa de tipo addon con ese plan, O
//   2. Hay una en past_due dentro de grace period, O
//   3. Hay una cancelada pero con current_period_end en el futuro
export async function checkAddonAccess(
  userId: string,
  addonPlan: string
): Promise<AddonAccessCheck> {
  const subscriptions = await getSubscriptions(userId);

  const matching = subscriptions.filter((s) => s.type === "addon" && s.plan === addonPlan);

  if (matching.length === 0) {
    return { hasAccess: false, subscription: null, expiresAt: null, reason: "no_subscription" };
  }

  // Prioridad: active > past_due (grace) > canceled (vigente)
  const active = matching.find(isEffectivelyActive);
  if (active) {
    return {
      hasAccess: true,
      subscription: active,
      expiresAt: active.current_period_end,
    };
  }

  const cancelledButCurrent = matching.find(
    (s) =>
      s.status === "canceled" &&
      s.cancel_at_period_end &&
      s.current_period_end &&
      new Date(s.current_period_end) > new Date()
  );

  if (cancelledButCurrent) {
    return {
      hasAccess: true,
      subscription: cancelledButCurrent,
      expiresAt: cancelledButCurrent.current_period_end,
    };
  }

  return {
    hasAccess: false,
    subscription: matching[0],
    expiresAt: null,
    reason: "past_due_expired",
  };
}

// Verificar si el usuario tiene un plan base activo (o en grace period)
export async function checkBasePlanAccess(
  userId: string
): Promise<{ hasAccess: boolean; plan: string; expiresAt: string | null }> {
  const subscriptions = await getSubscriptions(userId);
  const bases = subscriptions
    .filter((s) => s.type === "base")
    .sort((a, b) => getBasePlanTier(b.plan) - getBasePlanTier(a.plan));

  // Buscar la más "activa" entre las bases
  for (const sub of bases) {
    if (isEffectivelyActive(sub)) {
      return { hasAccess: true, plan: sub.plan, expiresAt: sub.current_period_end };
    }
  }

  // Buscar canceladas vigentes
  for (const sub of bases) {
    if (
      sub.status === "canceled" &&
      sub.cancel_at_period_end &&
      sub.current_period_end &&
      new Date(sub.current_period_end) > new Date()
    ) {
      return { hasAccess: true, plan: sub.plan, expiresAt: sub.current_period_end };
    }
  }

  return { hasAccess: false, plan: "none", expiresAt: null };
}

// ── Sistema de créditos (por suscripción/agente) ─────────────

// Mapeo de tipo de agente → plan del addon que le da créditos
// leadgen se maneja aparte (viene del plan base: starter/growth/enterprise)
const AGENT_TYPE_TO_ADDON: Record<string, string> = {
  support: "support",
  content: "content",
  research: "research",
  invoice: "invoice",
};

export type CreditBalance = {
  used: number;
  limit: number;
  remaining: number;
  percentage: number;
  subscriptionId: string | null;
  agentType: string;
  baseCredits: number;     // Credits from subscription plan
  purchasedCredits: number; // Credits from token pack purchases
};

// Obtener balance de créditos para un tipo de agente específico
export async function getCreditBalance(
  userId: string,
  agentType: string
): Promise<CreditBalance> {
  // Para leadgen, buscar cualquier suscripción base activa (starter/growth/enterprise)
  // Para otros, buscar addon específico (support/content/research/invoice)
  const isLeadgen = agentType === "leadgen";

  let query = getAdmin()
    .from("subscriptions")
    .select("id, credits_used, credits_limit")
    .eq("user_id", userId)
    .eq("type", isLeadgen ? "base" : "addon");

  if (!isLeadgen) {
    // Addons: buscar por plan específico
    const addonPlan = AGENT_TYPE_TO_ADDON[agentType];
    if (!addonPlan) {
      return { used: 0, limit: 0, remaining: 0, percentage: 0, subscriptionId: null, agentType, baseCredits: 0, purchasedCredits: 0 };
    }
    query = query.eq("plan", addonPlan);
  }

  const { data } = await query
    .in("status", ["active", "trialing"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Si no hay suscripción activa, buscar past_due en grace period
  let sub = data;
  if (!sub) {
    let pastDueQuery = getAdmin()
      .from("subscriptions")
      .select("id, credits_used, credits_limit, current_period_end")
      .eq("user_id", userId)
      .eq("type", isLeadgen ? "base" : "addon");

    if (!isLeadgen) {
      const addonPlan = AGENT_TYPE_TO_ADDON[agentType];
      if (addonPlan) pastDueQuery = pastDueQuery.eq("plan", addonPlan);
    }

    const { data: pastDueSub } = await pastDueQuery
      .eq("status", "past_due")
      .limit(1)
      .maybeSingle();

    if (pastDueSub && pastDueSub.current_period_end && new Date(pastDueSub.current_period_end) > new Date()) {
      sub = pastDueSub;
    }
    // En dev, también aceptar past_due
    if (!sub && isDev && pastDueSub) {
      sub = pastDueSub;
    }
  }

  if (!sub) {
    return { used: 0, limit: 0, remaining: 0, percentage: 0, subscriptionId: null, agentType, baseCredits: 0, purchasedCredits: 0 };
  }

  const used = (sub.credits_used as number) || 0;
  const limit = (sub.credits_limit as number) || 0;

  // Sumar créditos adicionales comprados (pendientes + completados)
  const { data: purchases } = await getAdmin()
    .from("credit_purchases")
    .select("credits_added")
    .eq("subscription_id", sub.id)
    .eq("status", "completed");

  const purchasedCredits = purchases?.reduce((sum, p) => sum + (p.credits_added || 0), 0) || 0;
  const totalLimit = limit + purchasedCredits;

  return {
    used,
    limit: totalLimit,
    remaining: Math.max(0, totalLimit - used),
    percentage: totalLimit > 0 ? Math.round((used / totalLimit) * 100) : 0,
    subscriptionId: sub.id,
    agentType,
    baseCredits: limit,
    purchasedCredits,
  };
}

// Obtener balance de todos los agentes de un usuario
export async function getAllCreditBalances(userId: string): Promise<CreditBalance[]> {
  const { data: subs } = await getAdmin()
    .from("subscriptions")
    .select("id, plan, type, credits_used, credits_limit, status, current_period_end")
    .eq("user_id", userId)
    .in("status", ["active", "trialing", "past_due"]);

  if (!subs) return [];

  const balances: CreditBalance[] = [];
  for (const sub of subs) {
    // Skip past_due fuera de grace period
    if (sub.status === "past_due") {
      if (!sub.current_period_end || new Date(sub.current_period_end) <= new Date()) {
        if (!isDev) continue;
      }
    }

    // Mapear plan → agentType
    let agentType: string | null = null;
    if (sub.type === "base" && sub.plan !== "none") {
      agentType = "leadgen";
    } else if (sub.type === "addon") {
      agentType = Object.entries(AGENT_TYPE_TO_ADDON).find(([, v]) => v === sub.plan)?.[0] || null;
    }

    if (!agentType) continue;

    const used = (sub.credits_used as number) || 0;
    let limit = (sub.credits_limit as number) || 0;

    // Fallback: si credits_limit es 0, calcular desde el plan
    // (para suscripciones creadas antes de la migración 004)
    if (limit === 0) {
      limit = getPlanCreditsLimit(sub.type, sub.plan);
      // Actualizar en DB para que no vuelva a pasar
      if (limit > 0) {
        getAdmin()
          .from("subscriptions")
          .update({ credits_limit: limit })
          .eq("id", sub.id)
          .then(() => {});
      }
    }

    balances.push({
      used,
      limit,
      remaining: Math.max(0, limit - used),
      percentage: limit > 0 ? Math.round((used / limit) * 100) : 0,
      subscriptionId: sub.id,
      agentType,
      baseCredits: limit,
      purchasedCredits: 0,
    });
  }

  return balances;
}

// Verificar si el agente tiene créditos suficientes
export async function hasEnoughCredits(
  userId: string,
  agentType: string,
  cost: number
): Promise<boolean> {
  const balance = await getCreditBalance(userId, agentType);
  return balance.remaining >= cost;
}

// Deducir créditos de la suscripción del agente específico
export async function deductCredits(
  userId: string,
  cost: number,
  agentType: string,
  _operationType?: string
): Promise<{ success: boolean; remaining: number; error?: string }> {
  const balance = await getCreditBalance(userId, agentType);

  if (!balance.subscriptionId) {
    return {
      success: false,
      remaining: 0,
      error: `No hay suscripción activa para el agente "${agentType}". Contratalo primero.`,
    };
  }

  if (balance.remaining < cost) {
    return {
      success: false,
      remaining: balance.remaining,
      error: `Créditos insuficientes para ${agentType}. Necesitás ${cost}, tenés ${balance.remaining} disponibles. Actualizá tu plan.`,
    };
  }

  // Deducción atómica: solo incrementar si credits_used no cambió (optimistic lock)
  const { error } = await getAdmin()
    .from("subscriptions")
    .update({ credits_used: balance.used + cost })
    .eq("id", balance.subscriptionId)
    .eq("credits_used", balance.used); // CAS: solo si no cambió

  if (error) {
    return {
      success: false,
      remaining: balance.remaining,
      error: `Error deduciendo créditos: ${error.message}`,
    };
  }

  return {
    success: true,
    remaining: balance.remaining - cost,
  };
}

// Resetear créditos de una suscripción específica (al renovar)
export async function resetSubscriptionCredits(subscriptionId: string): Promise<void> {
  // Reset credits_used on subscription (base plan credits)
  // NOTE: credit_purchases are NOT deleted — they persist indefinitely
  await getAdmin()
    .from("subscriptions")
    .update({ credits_used: 0 })
    .eq("id", subscriptionId);
}

// Resetear créditos de todas las suscripciones de un usuario
export async function resetMonthlyCredits(userId: string): Promise<void> {
  const { data: subs } = await getAdmin()
    .from("subscriptions")
    .select("id, plan, type, credits_used, credits_limit")
    .eq("user_id", userId)
    .in("status", ["active", "trialing"]);

  if (!subs) return;

  const now = new Date();
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const monthKey = `${prevMonth.getFullYear()}-${String(prevMonth.getMonth() + 1).padStart(2, "0")}`;

  // Construir breakdown por tipo
  const breakdown: Record<string, number> = {};
  let totalUsed = 0;
  let totalLimit = 0;

  for (const sub of subs) {
    const used = (sub.credits_used as number) || 0;
    const limit = (sub.credits_limit as number) || 0;
    breakdown[sub.plan] = used;
    totalUsed += used;
    totalLimit += limit;
  }

  // Guardar historial
  await getAdmin()
    .from("credit_history")
    .upsert({
      user_id: userId,
      month: monthKey,
      credits_used: totalUsed,
      credits_limit: totalLimit,
      breakdown,
    }, { onConflict: "user_id,month" });

  // Resetear cada suscripción
  for (const sub of subs) {
    await getAdmin()
      .from("subscriptions")
      .update({ credits_used: 0 })
      .eq("id", sub.id);
  }
}

// Obtener historial de créditos
export async function getCreditHistory(userId: string, months = 6) {
  const { data } = await getAdmin()
    .from("credit_history")
    .select("*")
    .eq("user_id", userId)
    .order("month", { ascending: false })
    .limit(months);

  return data || [];
}
