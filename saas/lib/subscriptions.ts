import { getAdmin } from "@/lib/admin";
import { creditsFor } from "@/lib/plans";

/**
 * Suscripción y créditos.
 *
 * UNA suscripción por usuario, UN pool de créditos para todos sus agentes.
 * Antes había una suscripción por tipo de agente, cada una con su propia bolsa;
 * si te sobraban créditos en Contenido no los podías usar en Soporte, y crear
 * un agente exigía contratar ese tipo. Eso desapareció: ahora la suscripción es
 * el permiso para todo, los agentes son ilimitados, y lo que se diferencia por
 * actividad es el COSTO (CREDIT_COSTS), no el acceso.
 */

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

// past_due dentro del grace period = Stripe sigue intentando cobrar y el
// período pago todavía no venció.
export function isInGracePeriod(sub: Subscription): boolean {
  if (sub.status !== "past_due") return false;
  if (!sub.current_period_end) return false;
  return new Date(sub.current_period_end) > new Date();
}

const isDev = process.env.NODE_ENV !== "production";

export function isEffectivelyActive(sub: Subscription): boolean {
  if (sub.status === "active") return true;
  if (sub.status === "trialing") return true;
  if (isDev && sub.status === "past_due") return true;
  if (isInGracePeriod(sub)) return true;
  // Cancelada pero vigente hasta fin de período: conserva el acceso.
  return (
    sub.status === "canceled" &&
    sub.cancel_at_period_end &&
    !!sub.current_period_end &&
    new Date(sub.current_period_end) > new Date()
  );
}

// ── Costos en créditos por operación ─────────────────────────
// Esto es el "gasto diferenciado por actividad": el pool es uno solo, pero no
// todo cuesta lo mismo.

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

// ── Lectura ──────────────────────────────────────────────────

/** LA suscripción del usuario. `subscriptions` tiene unique(user_id). */
export async function getSubscription(userId: string): Promise<Subscription | null> {
  const { data } = await getAdmin()
    .from("subscriptions")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as Subscription) ?? null;
}

export async function getSubscriptionByStripeId(
  stripeSubscriptionId: string
): Promise<Subscription | null> {
  const { data } = await getAdmin()
    .from("subscriptions")
    .select("*")
    .eq("stripe_subscription_id", stripeSubscriptionId)
    .maybeSingle();
  return (data as Subscription) ?? null;
}

/** ¿La cuenta puede operar? Es el único gate: no hay permisos por tipo. */
export async function hasActiveSubscription(userId: string): Promise<boolean> {
  const sub = await getSubscription(userId);
  return !!sub && isEffectivelyActive(sub);
}

export function getPlanCreditsLimit(plan: string): number {
  return creditsFor(plan);
}

// ── Escritura ────────────────────────────────────────────────

export async function upsertSubscription(params: {
  userId: string;
  stripeSubscriptionId: string;
  stripePriceId: string;
  status: SubscriptionStatus;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd?: boolean;
  /** Preservar el consumo en updates; sin esto un webhook lo resetearía a 0. */
  existingCreditsUsed?: number;
}): Promise<Subscription> {
  const { data, error } = await getAdmin()
    .from("subscriptions")
    .upsert(
      {
        user_id: params.userId,
        stripe_subscription_id: params.stripeSubscriptionId,
        stripe_price_id: params.stripePriceId,
        plan: "brota",
        status: params.status,
        current_period_start: params.currentPeriodStart,
        current_period_end: params.currentPeriodEnd,
        cancel_at_period_end: params.cancelAtPeriodEnd ?? false,
        credits_limit: getPlanCreditsLimit("brota"),
        ...(params.existingCreditsUsed !== undefined
          ? { credits_used: params.existingCreditsUsed }
          : {}),
        updated_at: new Date().toISOString(),
      },
      // Por user_id, no por stripe_subscription_id: la tabla tiene
      // unique(user_id) y es ese invariante el que hay que respetar.
      { onConflict: "user_id" }
    )
    .select()
    .single();

  if (error) throw error;
  return data as Subscription;
}

export async function cancelSubscription(userId: string): Promise<void> {
  await getAdmin()
    .from("subscriptions")
    .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
}

/** Refleja en `accounts` el estado de la suscripción, para lecturas rápidas. */
export async function recalculateAccount(userId: string): Promise<void> {
  const sub = await getSubscription(userId);
  const status = !sub
    ? "inactive"
    : isEffectivelyActive(sub)
      ? (sub.status === "past_due" ? "past_due" : "active")
      : sub.status === "canceled" ? "canceled" : "inactive";

  await getAdmin().from("accounts").update({ status }).eq("id", userId);
}

// ── Créditos: un pool ────────────────────────────────────────

export type CreditBalance = {
  used: number;
  limit: number;          // cupo del plan + recargas
  remaining: number;
  percentage: number;
  subscriptionId: string | null;
  baseCredits: number;      // del plan
  purchasedCredits: number; // de packs de tokens
};

const EMPTY_BALANCE: CreditBalance = {
  used: 0, limit: 0, remaining: 0, percentage: 0,
  subscriptionId: null, baseCredits: 0, purchasedCredits: 0,
};

/** Saldo del pool del usuario. Ya no lleva `agentType`: la bolsa es una sola. */
export async function getCreditBalance(userId: string): Promise<CreditBalance> {
  const sub = await getSubscription(userId);
  if (!sub || !isEffectivelyActive(sub)) return EMPTY_BALANCE;

  const { data: purchases } = await getAdmin()
    .from("credit_purchases")
    .select("credits_added")
    .eq("user_id", userId)
    .eq("status", "completed");

  const purchasedCredits = purchases?.reduce((s, p) => s + (p.credits_added || 0), 0) || 0;
  const base = sub.credits_limit || 0;
  const total = base + purchasedCredits;
  const used = sub.credits_used || 0;

  return {
    used,
    limit: total,
    remaining: Math.max(0, total - used),
    percentage: total > 0 ? Math.round((used / total) * 100) : 0,
    subscriptionId: sub.id,
    baseCredits: base,
    purchasedCredits,
  };
}

export async function hasEnoughCredits(userId: string, cost: number): Promise<boolean> {
  const balance = await getCreditBalance(userId);
  return balance.remaining >= cost;
}

/**
 * Descuenta del pool, atómicamente.
 *
 * Delega en la función SQL `deduct_credits`, que hace el chequeo y la escritura
 * en la MISMA sentencia. La versión anterior leía el saldo, comparaba en JS y
 * después hacía un UPDATE condicional sin mirar cuántas filas había afectado —
 * y Supabase no devuelve error cuando un UPDATE no matchea nada. Con dos turnos
 * en paralelo, el segundo descuento se perdía en silencio y la función igual
 * devolvía éxito. Con un pool compartido y agentes ilimitados corriendo a la
 * vez, eso era consumo gratis.
 *
 * `agentId` y `operation` no eligen de qué bolsa se descuenta (hay una sola):
 * sirven para atribuir el gasto.
 */
export async function deductCredits(
  userId: string,
  cost: number,
  // `operation` es más amplio que OperationType a propósito: el ledger también
  // etiqueta gastos que no tienen precio de lista, como los formatos de video,
  // que se cotizan por duración y no salen de CREDIT_COSTS.
  meta?: { agentId?: string; operation?: OperationType | string }
): Promise<{ success: boolean; remaining: number; error?: string }> {
  const { data, error } = await getAdmin().rpc("deduct_credits", {
    p_user_id: userId,
    p_amount: cost,
  });

  if (error) {
    return { success: false, remaining: 0, error: `Error deduciendo créditos: ${error.message}` };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.ok) {
    return {
      success: false,
      remaining: row?.remaining ?? 0,
      error:
        `Créditos insuficientes: necesitás ${cost} y te quedan ${row?.remaining ?? 0}. ` +
        `Recargá tokens o ampliá tu plan.`,
    };
  }

  // Registrar en el ledger. Se hace acá y no en cada llamador porque éste es el
  // único camino por el que se descuenta: cualquier vía nueva de consumo queda
  // registrada sin que nadie tenga que acordarse.
  //
  // Fire-and-forget a propósito: el crédito YA se descontó de forma atómica, y
  // hacer fallar la operación porque no se pudo escribir una fila de auditoría
  // sería cobrarle al usuario y además negarle el servicio.
  void recordLedgerEntry(userId, cost, meta).catch((e) =>
    console.error("[credits] No se pudo registrar el consumo en el ledger:", e)
  );

  return { success: true, remaining: row.remaining };
}

/** Fila del ledger. Resuelve el nombre del agente para que la línea siga
 *  diciendo algo cuando el agente se borre. */
async function recordLedgerEntry(
  userId: string,
  credits: number,
  meta?: { agentId?: string; operation?: OperationType | string }
): Promise<void> {
  let agentName: string | null = null;
  if (meta?.agentId) {
    const { data } = await getAdmin()
      .from("agents")
      .select("name")
      .eq("id", meta.agentId)
      .maybeSingle();
    agentName = (data?.name as string) ?? null;
  }

  await getAdmin().from("credit_ledger").insert({
    user_id: userId,
    agent_id: meta?.agentId ?? null,
    agent_name: agentName,
    operation: meta?.operation ?? null,
    credits,
  });
}

// ── Reset mensual ────────────────────────────────────────────

/**
 * Cierra el mes: archiva el consumo en credit_history y pone el contador en 0.
 * Las recargas NO se borran — son compradas, no parte del cupo mensual.
 *
 * El breakdown sale del ledger y no de `agent_jobs`: agent_jobs solo tiene los
 * turnos del runtime, así que se comía el gasto de video, de envíos y de
 * extracción de leads — justamente los más caros.
 */
export async function resetMonthlyCredits(userId: string): Promise<void> {
  const sub = await getSubscription(userId);
  if (!sub) return;

  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const monthKey = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;

  const start = prev.toISOString();
  const end = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const { data: entries } = await getAdmin()
    .from("credit_ledger")
    .select("agent_name, operation, credits")
    .eq("user_id", userId)
    .gte("created_at", start)
    .lt("created_at", end);

  const breakdown: Record<string, number> = {};
  for (const e of entries || []) {
    const key = (e.agent_name as string) || (e.operation as string) || "sin_agente";
    breakdown[key] = (breakdown[key] || 0) + ((e.credits as number) || 0);
  }

  await getAdmin().from("credit_history").upsert(
    {
      user_id: userId,
      month: monthKey,
      credits_used: sub.credits_used || 0,
      credits_limit: sub.credits_limit || 0,
      breakdown,
    },
    { onConflict: "user_id,month" }
  );

  await getAdmin()
    .from("subscriptions")
    .update({ credits_used: 0, updated_at: new Date().toISOString() })
    .eq("id", sub.id);
}

/** Reset al renovar (invoice.paid). Las recargas sobreviven. */
export async function resetSubscriptionCredits(subscriptionId: string): Promise<void> {
  await getAdmin()
    .from("subscriptions")
    .update({ credits_used: 0, updated_at: new Date().toISOString() })
    .eq("id", subscriptionId);
}

export async function getCreditHistory(userId: string, months = 6) {
  const { data } = await getAdmin()
    .from("credit_history")
    .select("*")
    .eq("user_id", userId)
    .order("month", { ascending: false })
    .limit(months);

  return data || [];
}
