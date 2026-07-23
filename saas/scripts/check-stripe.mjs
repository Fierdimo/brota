/**
 * Verifica que los precios de Stripe existan y tengan la forma que el código
 * espera.
 *
 * Correr desde saas/:
 *   node --env-file=.env.local scripts/check-stripe.mjs
 *
 * Por qué existe: los packs de recarga se configuraron una vez como suscripción
 * mensual en vez de pago único. El código los cobra con mode="payment", así que
 * Stripe rechazaba la sesión — pero eso solo se descubría al apretar "Comprar".
 * Esto lo dice en un segundo y sin tocar la UI.
 *
 * Solo lee (prices.retrieve). No crea sesiones ni cobra nada.
 */

import Stripe from "stripe";
import { PLAN, TOKEN_PACKS } from "../lib/plans.ts";

if (!process.env.STRIPE_SECRET_KEY) {
  console.error("Falta STRIPE_SECRET_KEY. Corré con: node --env-file=.env.local scripts/check-stripe.mjs");
  process.exit(1);
}

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const esperado = [
  {
    env: "STRIPE_PRICE_BROTA",
    tipo: "recurring",
    cents: PLAN.priceCents,
    desc: `plan ${PLAN.name} (mensual)`,
  },
  ...TOKEN_PACKS.map((p) => ({
    env: `STRIPE_PRICE_${p.key.replace("tokens_", "TOKENS_").toUpperCase()}`,
    tipo: "one_time",
    cents: p.price,
    desc: `recarga de ${p.credits.toLocaleString("es")} créditos`,
  })),
];

let fallas = 0;

for (const e of esperado) {
  const id = process.env[e.env];
  if (!id) {
    console.log(`✗ ${e.env}: no está en el env  (${e.desc})`);
    fallas++;
    continue;
  }

  let price;
  try {
    price = await stripe.prices.retrieve(id);
  } catch (err) {
    console.log(`✗ ${e.env}: ${err.message}`);
    fallas++;
    continue;
  }

  const tipo = price.recurring ? "recurring" : "one_time";
  const problemas = [];
  if (tipo !== e.tipo) {
    problemas.push(
      e.tipo === "one_time"
        ? `es recurrente y tiene que ser de PAGO ÚNICO (Stripe rechaza mode="payment"); creá un precio nuevo "One time"`
        : `es de pago único y tiene que ser RECURRENTE mensual`
    );
  }
  if (price.unit_amount !== e.cents) {
    problemas.push(`cobra $${(price.unit_amount / 100).toFixed(2)} pero el código dice $${(e.cents / 100).toFixed(2)}`);
  }
  if (!price.active) problemas.push("está archivado en Stripe");

  const intervalo = price.recurring ? `/${price.recurring.interval}` : "";
  if (problemas.length === 0) {
    console.log(`✓ ${e.env}  $${(price.unit_amount / 100).toFixed(2)} ${price.currency.toUpperCase()}${intervalo} · ${tipo}`);
  } else {
    fallas++;
    console.log(`✗ ${e.env}  $${(price.unit_amount / 100).toFixed(2)} ${price.currency.toUpperCase()}${intervalo} · ${tipo}  (${e.desc})`);
    for (const p of problemas) console.log(`      → ${p}`);
  }
}

console.log(
  fallas === 0
    ? "\nTodos los precios están bien configurados."
    : `\n${fallas} precio(s) con problemas: el checkout va a fallar hasta arreglarlos.`
);
process.exit(fallas === 0 ? 0 : 1);
