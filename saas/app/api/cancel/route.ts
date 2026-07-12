import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSubscriptions, cancelSubscription } from "@/lib/subscriptions";
import { getStripe } from "@/lib/stripe";

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { subscription_id } = await req.json();
  if (!subscription_id)
    return NextResponse.json({ error: "subscription_id requerido" }, { status: 400 });

  // Verificar que la subscripción pertenece al usuario
  const subs = await getSubscriptions(user.id);
  const sub = subs.find((s) => s.id === subscription_id);
  if (!sub) return NextResponse.json({ error: "Subscripción no encontrada" }, { status: 404 });

  if (sub.status !== "active") {
    return NextResponse.json({ error: "La subscripción ya no está activa" }, { status: 400 });
  }

  // Cancelar en Stripe (al final del periodo)
  await getStripe().subscriptions.update(sub.stripe_subscription_id, {
    cancel_at_period_end: true,
  });

  // Actualizar en DB
  await cancelSubscription(user.id, subscription_id);

  return NextResponse.json({ ok: true });
}
