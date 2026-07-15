import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccount } from "@/lib/account";
import { getStripe } from "@/lib/stripe";
import { getTokenPack, tokenPackPriceId, type TokenPackKey } from "@/lib/plans";
import { getSubscriptions } from "@/lib/subscriptions";
import { getAdmin } from "@/lib/admin";

// Valid token pack keys
const VALID_PACKS: TokenPackKey[] = ["tokens_10k", "tokens_50k", "tokens_100k"];

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { pack: packKey, subscription_id } = await req.json() as {
    pack?: string;
    subscription_id?: string;
  };

  if (!packKey || !VALID_PACKS.includes(packKey as TokenPackKey)) {
    return NextResponse.json({ error: "Pack inválido" }, { status: 400 });
  }

  const pack = getTokenPack(packKey as TokenPackKey);
  if (!pack) {
    return NextResponse.json({ error: "Pack no encontrado" }, { status: 400 });
  }

  const priceId = tokenPackPriceId(packKey as TokenPackKey);
  if (!priceId) {
    return NextResponse.json(
      { error: `Falta configurar el price ID de ${packKey} en las variables de entorno.` },
      { status: 500 },
    );
  }

  // Find the subscription to link this purchase to
  let targetSubId = subscription_id;
  if (!targetSubId) {
    // Find the first active subscription for this user
    const subs = await getSubscriptions(user.id);
    const activeSub = subs.find((s) => s.status === "active" || s.status === "trialing");
    if (activeSub) {
      targetSubId = activeSub.id;
    }
  }

  if (!targetSubId) {
    return NextResponse.json(
      { error: "Necesitás tener una suscripción activa para comprar créditos adicionales." },
      { status: 400 },
    );
  }

  // Verify the subscription belongs to this user
  const { data: sub } = await getAdmin()
    .from("subscriptions")
    .select("id, user_id")
    .eq("id", targetSubId)
    .eq("user_id", user.id)
    .single();

  if (!sub) {
    return NextResponse.json({ error: "Suscripción no encontrada" }, { status: 404 });
  }

  const account = await getAccount(user.id);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  // Create Stripe Checkout session for one-time payment
  const session = await getStripe().checkout.sessions.create({
    mode: "payment",
    line_items: [{ price: priceId, quantity: 1 }],
    ...(account?.stripe_customer_id
      ? { customer: account.stripe_customer_id }
      : { customer_email: user.email ?? undefined }),
    client_reference_id: user.id,
    metadata: {
      user_id: user.id,
      subscription_id: targetSubId,
      token_pack: packKey,
      credits_added: String(pack.credits),
    },
    success_url: `${appUrl}/dashboard?tokens=success`,
    cancel_url: `${appUrl}/dashboard?tokens=cancel`,
  });

  return NextResponse.json({ url: session.url });
}
