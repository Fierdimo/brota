import { getAdmin } from "@/lib/admin";

export type SubscriptionType = "base" | "addon";
export type SubscriptionStatus = "active" | "canceled" | "past_due" | "unpaid";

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
  created_at: string;
  updated_at: string;
};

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
const PLAN_LIMITS: Record<string, { usage: number; agents: number }> = {
  starter: { usage: 1000, agents: 1 },
  growth: { usage: 5000, agents: 2 },
  enterprise: { usage: 999999, agents: 999 },
};

export function getPlanLimits(plan: string) {
  return PLAN_LIMITS[plan] || { usage: 0, agents: 0 };
}

// Obtener todas las subscripciones de un usuario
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
  cancelAtPeriodEnd: boolean = false
): Promise<Subscription> {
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
const ADDON_LIMITS: Record<string, { usage: number; agents: number }> = {
  support: { usage: 500, agents: 1 },
  content: { usage: 300, agents: 1 },
  research: { usage: 100, agents: 1 },
  invoice: { usage: 500, agents: 1 },
};

// En dev, tratar past_due como active para poder testear sin esperar confirmación de Stripe
const isDev = process.env.NODE_ENV !== "production";

// Derivar plan efectivo desde subscripciones activas
export function deriveAccountFromSubscriptions(
  subscriptions: Subscription[]
): { plan: string; status: string; usageLimit: number; agentsLimit: number } {
  const active = subscriptions.filter(
    (s) => s.status === "active" || (isDev && s.status === "past_due")
  );

  // Plan base más alto
  const activeBases = active
    .filter((s) => s.type === "base")
    .sort((a, b) => getBasePlanTier(b.plan) - getBasePlanTier(a.plan));

  const basePlan = activeBases[0]?.plan || "none";
  const limits = getPlanLimits(basePlan);

  // Contar addons activos
  const activeAddons = active.filter((s) => s.type === "addon");

  // Si hay plan base, usar sus límites de usage (addons son independientes)
  if (basePlan !== "none") {
    return {
      plan: basePlan,
      status: "active",
      usageLimit: limits.usage,
      agentsLimit: activeAddons.length,
    };
  }

  // Si solo hay addons (sin plan base), derivar status y límites desde addons
  if (activeAddons.length > 0) {
    // Sumar usage de todos los addons standalone
    const addonUsage = activeAddons.reduce((sum, a) => {
      const addonLimits = ADDON_LIMITS[a.plan] || { usage: 0, agents: 0 };
      return sum + addonLimits.usage;
    }, 0);

    return {
      plan: "none",
      status: "active",
      usageLimit: addonUsage,
      agentsLimit: activeAddons.length,
    };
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
