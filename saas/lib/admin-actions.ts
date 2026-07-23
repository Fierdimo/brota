import { getAdmin } from "@/lib/admin";
import type { AdminUser } from "@/lib/admin-auth";

/**
 * Acciones del back-office sobre datos de OTROS usuarios.
 *
 * Todas pasan por acá y todas dejan registro en `admin_audit_log`. No es
 * burocracia: es la única forma de responder "¿quién le cambió los créditos a
 * este cliente?" y de distinguir un bug del producto de una intervención
 * nuestra. Un admin escribiendo en la cuenta ajena sin rastro es indistinguible
 * de un error de la app.
 *
 * Por eso el log se escribe ANTES de devolver, y el `admin_id` tiene
 * `on delete restrict`: borrar un admin no borra la evidencia de lo que hizo.
 */

export type AdminAction =
  | "grant_credits"
  | "suspend_account"
  | "reactivate_account"
  | "approve_wa_line";

async function audit(
  admin: AdminUser,
  action: AdminAction,
  targetUser: string,
  detail: Record<string, unknown>
): Promise<void> {
  const { error } = await getAdmin().from("admin_audit_log").insert({
    admin_id: admin.id,
    target_user: targetUser,
    action,
    detail,
  });
  // Si el log falla, la acción NO sigue: preferimos no hacer el cambio antes
  // que hacerlo sin dejar rastro.
  if (error) throw new Error(`No se pudo registrar la acción en el audit log: ${error.message}`);
}

/**
 * Regala créditos a un usuario.
 *
 * Se registran como una `credit_purchase` de $0 en vez de bajar
 * `credits_used`, por dos razones: el saldo ya suma las recargas completadas
 * (así que aparece solo), y queda separado de lo que el cliente pagó de verdad
 * — un reporte de ingresos que sume compensaciones a $0 miente.
 */
export async function grantCredits(
  admin: AdminUser,
  targetUser: string,
  credits: number,
  reason: string
): Promise<{ credits: number }> {
  if (!Number.isFinite(credits) || credits <= 0) {
    throw new Error("La cantidad de créditos tiene que ser un número positivo.");
  }
  if (!reason.trim()) {
    throw new Error("Poné un motivo: sin él, el registro no sirve para nada.");
  }

  await audit(admin, "grant_credits", targetUser, { credits, reason });

  const { data: sub } = await getAdmin()
    .from("subscriptions")
    .select("id")
    .eq("user_id", targetUser)
    .maybeSingle();

  const { error } = await getAdmin().from("credit_purchases").insert({
    user_id: targetUser,
    subscription_id: sub?.id ?? null,
    credits_added: credits,
    amount_paid_cents: 0,
    status: "completed",
  });
  if (error) throw error;

  return { credits };
}

/**
 * Suspende una cuenta: apaga sus agentes y marca la cuenta como cancelada.
 *
 * No toca Stripe a propósito. Suspender por abuso y cancelar el cobro son
 * decisiones distintas, y hacer las dos de un botón deja al cliente sin
 * servicio y sin factura, que es exactamente el caso que no querés en una
 * disputa.
 */
export async function suspendAccount(
  admin: AdminUser,
  targetUser: string,
  reason: string
): Promise<{ agentsDeactivated: number }> {
  if (!reason.trim()) throw new Error("Poné un motivo para suspender la cuenta.");

  await audit(admin, "suspend_account", targetUser, { reason });

  const { data: agents } = await getAdmin()
    .from("agents")
    .select("id")
    .eq("user_id", targetUser)
    .eq("status", "active");

  const ids = (agents ?? []).map((a) => a.id);
  if (ids.length > 0) {
    await getAdmin()
      .from("agents")
      .update({ status: "inactive", updated_at: new Date().toISOString() })
      .in("id", ids);
  }

  await getAdmin().from("accounts").update({ status: "canceled" }).eq("id", targetUser);

  return { agentsDeactivated: ids.length };
}

/**
 * Reactiva una cuenta suspendida.
 *
 * NO vuelve a prender los agentes: se apagaron por una intervención, y
 * decidir cuáles vuelven a correr es del dueño. Prenderlos todos podría
 * reanudar campañas que ya no quiere.
 */
export async function reactivateAccount(
  admin: AdminUser,
  targetUser: string,
  reason: string
): Promise<void> {
  await audit(admin, "reactivate_account", targetUser, { reason });

  const { data: sub } = await getAdmin()
    .from("subscriptions")
    .select("status")
    .eq("user_id", targetUser)
    .maybeSingle();

  const status = sub?.status === "active" || sub?.status === "trialing" ? "active" : "inactive";
  await getAdmin().from("accounts").update({ status }).eq("id", targetUser);
}

/** Deja rastro de la aprobación/rechazo de una línea de WhatsApp. */
export async function auditWhatsAppLine(
  admin: AdminUser,
  targetUser: string,
  detail: Record<string, unknown>
): Promise<void> {
  await audit(admin, "approve_wa_line", targetUser, detail);
}

/** Historial de intervenciones sobre un usuario, lo más reciente primero. */
export async function getAuditLog(targetUser?: string, limit = 50) {
  let q = getAdmin()
    .from("admin_audit_log")
    .select("*, admins(email)")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (targetUser) q = q.eq("target_user", targetUser);

  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}
