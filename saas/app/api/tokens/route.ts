import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccount } from "@/lib/account";
import { getStripe } from "@/lib/stripe";
import { getTokenPack, tokenPackPriceId, type TokenPackKey } from "@/lib/plans";
import { getSubscription, isEffectivelyActive } from "@/lib/subscriptions";

// Valid token pack keys
const VALID_PACKS: TokenPackKey[] = ["tokens_10k", "tokens_50k", "tokens_100k"];

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // Ya no se acepta `subscription_id` del cliente. Venía de cuando un usuario
  // tenía varias suscripciones (una por tipo de agente) y había que elegir a
  // cuál atar la recarga; hoy hay una sola, así que solo podía ser la propia.
  // Peor: pasarlo salteaba el chequeo de que estuviera ACTIVA, con lo cual una
  // cuenta cancelada podía seguir comprando créditos mandando su propio id.
  const { pack: packKey } = await req.json() as { pack?: string };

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

  // La suscripción sale de la sesión y tiene que estar al día. Comprar créditos
  // para una cuenta dada de baja no tiene a dónde ir: el saldo solo se puede
  // gastar con la suscripción activa.
  const sub = await getSubscription(user.id);
  if (!sub || !isEffectivelyActive(sub)) {
    return NextResponse.json(
      { error: "Necesitás tener una suscripción activa para comprar créditos adicionales." },
      { status: 400 },
    );
  }
  const targetSubId = sub.id;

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
