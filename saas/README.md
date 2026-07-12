# Brota SaaS — Demo self-serve (Fase 1)

App Next.js del embudo automatizado ([../7-flujo-automatizado.md](../7-flujo-automatizado.md)):
el usuario entra con un enlace mágico, prueba el sistema (demo limitado) y —en la
Fase 3— paga su plan con Stripe.

**Fase 1:** auth (magic link) + cuentas + demo con límites de trial.
**Fase 3 (nueva):** Stripe — página `/planes`, checkout de suscripción, webhook
que activa la cuenta y portal de cliente.

## Stack

Next.js (App Router) · Supabase (auth + Postgres) · Kimi (Moonshot AI) · Google Places.
Reutiliza la lógica del `leadgen-agent` (`lib/anthropic.ts`, `lib/places.ts`).

## Setup

**1. Crea un proyecto en [supabase.com](https://supabase.com)** (gratis).

**2. Corre el esquema:** Supabase → SQL Editor → pega y ejecuta
[supabase/schema.sql](supabase/schema.sql).

**3. Configura Auth en Supabase:**
- Authentication → URL Configuration:
  - **Site URL:** `http://localhost:3000`
  - **Redirect URLs:** agrega `http://localhost:3000/auth/callback`
- Authentication → Providers → Email: habilitado (magic link).
- (Producción: configura tu SMTP; el correo por defecto de Supabase tiene límites.)

**4. Variables de entorno:**
```bash
cp .env.example .env.local
```
Rellena con: las llaves de Supabase (Settings → API), tu `MOONSHOT_API_KEY` y tu
`GOOGLE_PLACES_API_KEY`.

**5. Corre:**
```bash
npm install
npm run dev
# http://localhost:3000 → te manda a /login → enlace mágico → /demo
```

## Cómo probar el flujo

1. En `/login` pon tu correo → recibes el enlace → entras a `/demo`.
2. Escribe un giro y ciudad → "Generar prospectos" → ves negocios reales
   calificados (usa 1 de tus búsquedas de trial).
3. Al agotar el trial (por uso o por los 7 días), aparece el bloqueo con el CTA de
   activar plan (checkout llega en Fase 3).

## Límites del trial

Se controlan en la tabla `accounts` (`usage_limit` = 10, `trial_ends_at` = 7 días).
El backend (`lib/account.ts`) verifica acceso y cuenta el uso con el service role.

## Setup de Stripe (Fase 3)

**1. Crea los 3 productos** en Stripe → Products, cada uno con un **precio
recurrente mensual** (USD): Starter $499 (1,000 mensajes), Growth $1,499 (5,000 mensajes), Enterprise $3,999 (ilimitado).
Copia el **Price ID** (`price_...`) de cada uno.

**2. Variables de entorno** (en `.env.local`):
```
STRIPE_SECRET_KEY=sk_test_...
STRIPE_PRICE_STARTER=price_...
STRIPE_PRICE_GROWTH=price_...
STRIPE_PRICE_ENTERPRISE=price_...
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

**3. Webhook local** (para probar): con la [Stripe CLI](https://stripe.com/docs/stripe-cli):
```bash
stripe login
stripe listen --forward-to localhost:3000/api/webhooks/stripe
# copia el whsec_... que imprime → STRIPE_WEBHOOK_SECRET en .env.local
```
En producción: Stripe → Developers → Webhooks → endpoint
`https://TU-DOMINIO/api/webhooks/stripe`, eventos: `checkout.session.completed`,
`customer.subscription.created|updated|deleted`.

**4. Portal de cliente:** actívalo en Stripe → Settings → Billing → Customer portal.

## Cómo funciona el pago

1. En el demo, "Activar sistema completo" → `/planes`.
2. Eliges plan → `/api/checkout` crea la sesión → Stripe Checkout.
3. Al pagar, el webhook marca la cuenta `plan` + `status: active` → se levantan los
   límites del trial.
4. "Gestionar suscripción" → portal de Stripe (cambiar/cancelar).
