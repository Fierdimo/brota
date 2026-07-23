import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSubscription, cancelSubscription, isEffectivelyActive } from "@/lib/subscriptions";
import { getStripe } from "@/lib/stripe";

/**
 * Cancela LA suscripción del usuario, efectivo a fin de período.
 *
 * Ya no recibe `subscription_id`: hay una sola por usuario, así que salía de la
 * sesión de todos modos y aceptarla del cliente solo agregaba una validación de
 * pertenencia que podía olvidarse.
 */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const sub = await getSubscription(user.id);
  if (!sub) return NextResponse.json({ error: "No tenés una suscripción" }, { status: 404 });

  if (!isEffectivelyActive(sub)) {
    return NextResponse.json({ error: "La suscripción ya no está activa" }, { status: 400 });
  }
  if (sub.cancel_at_period_end) {
    return NextResponse.json({ error: "Ya está programada para cancelarse" }, { status: 400 });
  }

  await getStripe().subscriptions.update(sub.stripe_subscription_id, {
    cancel_at_period_end: true,
  });

  await cancelSubscription(user.id);

  return NextResponse.json({ ok: true, endsAt: sub.current_period_end });
}
