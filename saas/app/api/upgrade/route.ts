import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";
import { getSubscriptions } from "@/lib/subscriptions";
import { isPlan, priceIdFor } from "@/lib/plans";

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { plan: newPlan } = await req.json();
  if (!isPlan(newPlan))
    return NextResponse.json({ error: "Plan inválido" }, { status: 400 });

  const newPriceId = priceIdFor(newPlan);
  if (!newPriceId)
    return NextResponse.json(
      { error: `Price ID no configurado para ${newPlan}` },
      { status: 500 }
    );

  // Buscar subscripción base activa
  const subs = await getSubscriptions(user.id);
  const currentBase = subs.find(
    (s) => s.type === "base" && s.status === "active" && !s.cancel_at_period_end
  );

  if (!currentBase) {
    return NextResponse.json(
      { error: "No tenés un plan base activo para cambiar" },
      { status: 400 }
    );
  }

  if (currentBase.plan === newPlan) {
    return NextResponse.json(
      { error: "Ya tenés este plan" },
      { status: 400 }
    );
  }

  // Obtener la subscripción de Stripe para obtener el item ID
  const stripeSub = await getStripe().subscriptions.retrieve(
    currentBase.stripe_subscription_id
  );

  if (!stripeSub.items.data[0]) {
    return NextResponse.json(
      { error: "No se encontró el item de la subscripción" },
      { status: 500 }
    );
  }

  // Actualizar el price en Stripe (prorrateo automático)
  await getStripe().subscriptionItems.update(stripeSub.items.data[0].id, {
    price: newPriceId,
    proration_behavior: "create_prorations",
  });

  return NextResponse.json({ ok: true, message: `Cambio a ${newPlan} programado para el siguiente periodo` });
}
