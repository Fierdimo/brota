import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { updateAccount } from "@/lib/account";
import { productTypeFromPriceId } from "@/lib/plans";
import {
  upsertSubscription,
  getSubscriptions,
  deriveAccountFromSubscriptions,
} from "@/lib/subscriptions";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");
  if (!sig)
    return NextResponse.json({ error: "sin firma" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(
      body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch (e) {
    return NextResponse.json(
      { error: `Firma inválida: ${e instanceof Error ? e.message : e}` },
      { status: 400 },
    );
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        const userId = s.client_reference_id || s.metadata?.user_id;
        const customerId =
          typeof s.customer === "string" ? s.customer : s.customer?.id;

        if (userId && customerId) {
          await updateAccount(userId, {
            stripe_customer_id: customerId,
          });
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const priceId = sub.items.data[0]?.price.id;

        console.log(`[webhook] ${event.type}: sub=${sub.id} status=${sub.status} user_id=${sub.metadata?.user_id} price=${priceId}`);

        if (!priceId) break;

        const product = productTypeFromPriceId(priceId);
        if (!product) break;

        const userId = sub.metadata?.user_id;
        if (!userId) break;

        const active = sub.status === "active" || sub.status === "trialing";
        const canceled = sub.status === "canceled" || sub.status === "unpaid";

        const periodStart = sub.current_period_start
          ? new Date(sub.current_period_start * 1000).toISOString()
          : null;
        const periodEnd = sub.current_period_end
          ? new Date(sub.current_period_end * 1000).toISOString()
          : null;

        await upsertSubscription(
          userId,
          sub.id,
          priceId,
          product.type,
          product.plan,
          canceled ? "canceled" : active ? "active" : "past_due",
          periodStart,
          periodEnd,
          sub.cancel_at_period_end ?? false
        );

        const subs = await getSubscriptions(userId);
        const derived = deriveAccountFromSubscriptions(subs);
        await updateAccount(userId, {
          plan: derived.plan as "none" | "starter" | "growth" | "enterprise",
          status: derived.status as "inactive" | "active" | "canceled",
          usage_limit: derived.usageLimit,
          agents_limit: derived.agentsLimit,
        });
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.user_id;
        if (!userId) break;

        const priceId = sub.items.data[0]?.price.id || "";
        const product = priceId ? productTypeFromPriceId(priceId) : null;

        await upsertSubscription(
          userId,
          sub.id,
          priceId,
          product?.type || "base",
          product?.plan || "none",
          "canceled",
          null,
          null,
          false
        );

        const subs = await getSubscriptions(userId);
        const derived = deriveAccountFromSubscriptions(subs);
        await updateAccount(userId, {
          plan: derived.plan as "none" | "starter" | "growth" | "enterprise",
          status: derived.status as "inactive" | "active" | "canceled",
          usage_limit: derived.usageLimit,
          agents_limit: derived.agentsLimit,
        });
        break;
      }
    }
  } catch (e) {
    console.error("Webhook error:", event.type, e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "unknown error" },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}
