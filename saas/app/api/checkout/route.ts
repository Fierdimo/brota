import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccount } from "@/lib/account";
import { getStripe } from "@/lib/stripe";
import { PLAN, planPriceId } from "@/lib/plans";
import { getSubscription, isEffectivelyActive } from "@/lib/subscriptions";

/**
 * Checkout de LA suscripción. No lleva `plan` en el body: hay uno solo.
 *
 * Antes recibía qué tipo de agente contratar y validaba que ese tipo estuviera
 * a la venta. Con un plan único que da acceso a todo, esa validación no tiene
 * a qué aplicarse: contratás Brota, no "Contenido".
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const price = planPriceId();
  if (!price) {
    return NextResponse.json(
      { error: "Falta configurar STRIPE_PRICE_BROTA en las variables de entorno." },
      { status: 500 },
    );
  }

  const existing = await getSubscription(user.id);
  if (existing && isEffectivelyActive(existing) && !existing.cancel_at_period_end) {
    return NextResponse.json({ error: "Ya tenés una suscripción activa." }, { status: 400 });
  }

  const account = await getAccount(user.id);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    ...(account?.stripe_customer_id
      ? { customer: account.stripe_customer_id }
      : { customer_email: user.email ?? undefined }),
    client_reference_id: user.id,
    metadata: { user_id: user.id, plan: PLAN.key },
    subscription_data: { metadata: { user_id: user.id, plan: PLAN.key } },
    allow_promotion_codes: true,
    success_url: `${appUrl}/dashboard?checkout=success`,
    cancel_url: `${appUrl}/planes?checkout=cancel`,
  });

  return NextResponse.json({ url: session.url });
}
