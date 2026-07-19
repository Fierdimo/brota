import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccount } from "@/lib/account";
import { getStripe } from "@/lib/stripe";
import { isAgentPlan, priceIdFor } from "@/lib/plans";
import { isAgentTypeAvailable, agentMeta } from "@/lib/agent-meta";
import { getSubscriptions } from "@/lib/subscriptions";

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { plan } = await req.json();

  // Addons de tipos marcados como "Próximamente": no se venden. Va antes de
  // tocar Stripe — el punto es que no exista la sesión de pago, no cancelarla
  // después. Quien ya tenga una suscripción activa la conserva.
  if (isAgentPlan(plan) && !isAgentTypeAvailable(plan)) {
    return NextResponse.json(
      { error: `${agentMeta(plan).name} todavía no está disponible.` },
      { status: 400 },
    );
  }

  if (!isAgentPlan(plan))
    return NextResponse.json({ error: "Plan inválido" }, { status: 400 });

  const price = priceIdFor(plan);
  if (!price)
    return NextResponse.json(
      { error: `Falta configurar el price ID de ${plan} en las variables de entorno.` },
      { status: 500 },
    );

  const account = await getAccount(user.id);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  // Verificar si ya tiene este plan/addon activo
  const subs = await getSubscriptions(user.id);
  const alreadyActive = subs.some(
    (s) => s.plan === plan && s.status === "active" && !s.cancel_at_period_end
  );
  if (alreadyActive) {
    return NextResponse.json(
      { error: `Ya tenés ${plan} activo.` },
      { status: 400 },
    );
  }

  // Ya no hay plan base que cancelar al contratar otro: las suscripciones de
  // agentes son independientes entre sí y conviven.

  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    ...(account?.stripe_customer_id
      ? { customer: account.stripe_customer_id }
      : { customer_email: user.email ?? undefined }),
    client_reference_id: user.id,
    metadata: { user_id: user.id, plan },
    subscription_data: { metadata: { user_id: user.id, plan } },
    allow_promotion_codes: true,
    success_url: `${appUrl}/dashboard?checkout=success`,
    cancel_url: `${appUrl}/planes?checkout=cancel`,
  });

  return NextResponse.json({ url: session.url });
}
