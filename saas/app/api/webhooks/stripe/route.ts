import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { getAdmin } from "@/lib/admin";
import { updateAccount } from "@/lib/account";
import { productTypeFromPriceId } from "@/lib/plans";
import {
  upsertSubscription,
  getSubscriptions,
  deriveAccountFromSubscriptions,
  isEffectivelyActive,
  resetSubscriptionCredits,
} from "@/lib/subscriptions";
import {
  deactivateAgentsForSubscription,
  reactivateAgentsForSubscription,
} from "@/lib/agents";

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

        // Handle token pack purchase
        const tokenPack = s.metadata?.token_pack;
        const subscriptionId = s.metadata?.subscription_id;
        const creditsAdded = s.metadata?.credits_added;

        if (tokenPack && subscriptionId && creditsAdded && userId) {
          // Record the credit purchase
          await getAdmin()
            .from("credit_purchases")
            .insert({
              user_id: userId,
              subscription_id: subscriptionId,
              credits_added: parseInt(creditsAdded, 10),
              amount_paid_cents: s.amount_total || 0,
              stripe_session_id: s.id,
              stripe_payment_intent_id: s.payment_intent as string || null,
              status: "completed",
            });

          console.log(`[webhook] Token purchase completed: ${tokenPack} (${creditsAdded} credits) for user ${userId}`);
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

        // Buscar user_id: primero del metadata, fallback por stripe_customer_id
        let userId = sub.metadata?.user_id;
        if (!userId) {
          const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
          if (customerId) {
            const { data: accountByCustomer } = await getAdmin()
              .from("accounts")
              .select("id")
              .eq("stripe_customer_id", customerId)
              .maybeSingle();
            userId = accountByCustomer?.id;
          }
        }
        if (!userId) {
          console.log(`[webhook] ${event.type}: sin user_id para sub=${sub.id}`);
          break;
        }

        // Obtener suscripción actual antes de upsert para detectar cambios de estado
        const { data: previousSub } = await getAdmin()
          .from("subscriptions")
          .select("status")
          .eq("stripe_subscription_id", sub.id)
          .single();

        const previousStatus = previousSub?.status as string | undefined;

        // Mapear estados de Stripe → nuestros estados internos
        let mappedStatus: "active" | "canceled" | "past_due" | "unpaid" | "incomplete" | "incomplete_expired" | "trialing";
        if (sub.status === "active" || sub.status === "trialing") {
          mappedStatus = sub.status === "trialing" ? "trialing" : "active";
        } else if (sub.status === "canceled") {
          mappedStatus = "canceled";
        } else if (sub.status === "unpaid") {
          mappedStatus = "unpaid";
        } else if (sub.status === "past_due") {
          mappedStatus = "past_due";
        } else if (sub.status === "incomplete_expired") {
          mappedStatus = "incomplete_expired";
        } else {
          mappedStatus = "incomplete";
        }

        const periodStart = sub.current_period_start
          ? new Date(sub.current_period_start * 1000).toISOString()
          : null;
        const periodEnd = sub.current_period_end
          ? new Date(sub.current_period_end * 1000).toISOString()
          : null;

        // Preservar credits_used si la suscripción ya existe
        const { data: existingSub } = await getAdmin()
          .from("subscriptions")
          .select("credits_used")
          .eq("stripe_subscription_id", sub.id)
          .maybeSingle();

        await upsertSubscription(
          userId,
          sub.id,
          priceId,
          product.type,
          product.plan,
          mappedStatus,
          periodStart,
          periodEnd,
          sub.cancel_at_period_end ?? false,
          existingSub?.credits_used
        );

        const subs = await getSubscriptions(userId);
        const derived = deriveAccountFromSubscriptions(subs);
        await updateAccount(userId, {
          plan: derived.plan as "none" | "starter" | "growth" | "enterprise",
          status: derived.status as "inactive" | "active" | "canceled" | "past_due",
          usage_limit: derived.usageLimit,
          agents_limit: derived.agentsLimit,
        });

        // ── Desactivar / reactivar agentes según cambio de estado ──
        const wasActive = previousStatus === "active" || previousStatus === "trialing";
        const isActive = mappedStatus === "active" || mappedStatus === "trialing";
        const wasEffective = previousStatus === "past_due" ? true : wasActive; // simplificación
        const isEffective = isEffectivelyActive({ status: mappedStatus } as any);

        // Transición de activo → no activo: desactivar agentes
        if (wasEffective && !isEffective) {
          await deactivateAgentsForSubscription(userId, product.type, product.plan);
        }

        // Transición de no activo → activo: reactivar agentes
        if (!wasEffective && isEffective) {
          await reactivateAgentsForSubscription(userId, product.type, product.plan);
        }

        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        let userId = sub.metadata?.user_id;
        if (!userId) {
          const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
          if (customerId) {
            const { data: accountByCustomer } = await getAdmin()
              .from("accounts")
              .select("id")
              .eq("stripe_customer_id", customerId)
              .maybeSingle();
            userId = accountByCustomer?.id;
          }
        }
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
          status: derived.status as "inactive" | "active" | "canceled" | "past_due",
          usage_limit: derived.usageLimit,
          agents_limit: derived.agentsLimit,
        });

        // Desactivar agentes de la suscripción eliminada
        if (product) {
          await deactivateAgentsForSubscription(userId, product.type, product.plan);
        }

        break;
      }

      // ── Pago fallido ─────────────────────────────────────────────
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const subId =
          typeof invoice.subscription === "string"
            ? invoice.subscription
            : invoice.subscription?.id;
        if (!subId) break;

        console.log(`[webhook] invoice.payment_failed: sub=${subId} attempt=${invoice.attempt_count}`);

        // Buscar la suscripción en DB
        const { data: existingSub } = await getAdmin()
          .from("subscriptions")
          .select("*")
          .eq("stripe_subscription_id", subId)
          .single();

        if (!existingSub) break;

        const userId = existingSub.user_id;

        // Marcar como past_due si no lo está ya
        if (existingSub.status !== "past_due") {
          await upsertSubscription(
            userId,
            subId,
            existingSub.stripe_price_id,
            existingSub.type,
            existingSub.plan,
            "past_due",
            existingSub.current_period_start,
            existingSub.current_period_end,
            existingSub.cancel_at_period_end
          );

          // Recalcular cuenta
        const subs = await getSubscriptions(userId);
        const derived = deriveAccountFromSubscriptions(subs);
        await updateAccount(userId, {
          plan: derived.plan as "none" | "starter" | "growth" | "enterprise",
          status: derived.status as "inactive" | "active" | "canceled" | "past_due",
          usage_limit: derived.usageLimit,
          agents_limit: derived.agentsLimit,
        });
        }
        break;
      }

      // ── Trial por terminar ──────────────────────────────────────
      case "customer.subscription.trial_will_end": {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.user_id;
        console.log(
          `[webhook] trial_will_end: sub=${sub.id} user=${userId} trial_end=${sub.trial_end}`
        );
        // TODO (futuro): enviar email de notificación o in-app banner
        break;
      }

      // ── Renovación exitosa (invoice.paid) ───────────────────────
      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        const subId =
          typeof invoice.subscription === "string"
            ? invoice.subscription
            : invoice.subscription?.id;
        if (!subId) break;

        console.log(`[webhook] invoice.paid: sub=${subId}`);

        // Resetear créditos de esta suscripción específica al renovar
        const { data: renewedSub } = await getAdmin()
          .from("subscriptions")
          .select("id, user_id, plan")
          .eq("stripe_subscription_id", subId)
          .maybeSingle();

        if (renewedSub) {
          await resetSubscriptionCredits(renewedSub.id);
          console.log(`[webhook] Créditos reseteados para sub=${renewedSub.id} plan=${renewedSub.plan}`);
        }

        // Si la suscripción estaba en past_due y ahora se pagó, Stripe
        // disparará un customer.subscription.updated con status=active
        // automáticamente. No necesitamos hacer nada extra aquí.
        break;
      }

      // ── Primer pago exitoso (checkout) ──────────────────────
      case "invoice.payment_succeeded": {
        const invoice = event.data.object as Stripe.Invoice;
        const subId =
          typeof invoice.subscription === "string"
            ? invoice.subscription
            : invoice.subscription?.id;
        if (!subId) break;

        console.log(`[webhook] invoice.payment_succeeded: sub=${subId}`);

        // Si la suscripción en DB está como "incomplete", activarla
        const { data: subToActivate } = await getAdmin()
          .from("subscriptions")
          .select("id, status")
          .eq("stripe_subscription_id", subId)
          .maybeSingle();

        if (subToActivate && subToActivate.status === "incomplete") {
          await getAdmin()
            .from("subscriptions")
            .update({ status: "active" })
            .eq("id", subToActivate.id);
          console.log(`[webhook] Suscripción ${subId} activada desde invoice.payment_succeeded`);
        }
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
