---
name: verify
description: Levantar el SaaS de Brota y manejarlo con un browser para verificar cambios de UI o de flujo. Usar cuando haya que confirmar que algo funciona en la app real, no solo que compila.
---

# Verificar cambios en el SaaS

App Next.js 15 (App Router) en `saas/`, auth con Supabase, sin Tailwind
(design system propio en `app/globals.css`).

## 1. Levantar

```bash
cd saas
pnpm exec next dev -p 3737   # en background
```

**Borrá `.next` antes si corriste `pnpm run build`.** `next build` y `next dev`
comparten el directorio y se pisan: el síntoma es que una ruta sirve HTML pero
su chunk `/_next/static/chunks/app/<ruta>/page.js` da 404. La página queda sin
hidratar — skeleton eterno y el header público en vez del sidebar — y parece un
bug del código cuando no lo es.

```bash
rm -rf .next && pnpm exec next dev -p 3737
# después precalentá las rutas para que dev compile los chunks:
for p in /dashboard /agents /support-tickets /leads; do curl -s -o /dev/null localhost:3737$p; done
```

**Corolario: si corrés `pnpm run build`, dejá `.next` borrado antes de terminar.**
El síntoma para quien retome el dev server es un 500 con
`ENOENT ... .next/server/vendor-chunks/@supabase.js`. Preferí `pnpm exec tsc --noEmit`
para chequear que compila; un `build` completo solo cuando haga falta de verdad,
y con `rm -rf .next` después.

## 2. Conseguir sesión

El middleware redirige a `/login` casi todo. El magic link no sirve para
automatizar; creá un usuario con el service role y firmá con password:

```js
// correr desde saas/ con: node --env-file=.env.local <script>.mjs
import { createClient } from "@supabase/supabase-js";
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } });
await admin.auth.admin.createUser({ email, password, email_confirm: true });

const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const { data } = await anon.auth.signInWithPassword({ email, password });
```

La cookie que espera `@supabase/ssr` es `sb-<project-ref>-auth-token`, con valor
`"base64-" + base64(JSON.stringify({access_token, refresh_token, expires_at,
expires_in, token_type: "bearer", user}))`. El `project-ref` es el subdominio de
`NEXT_PUBLIC_SUPABASE_URL`.

## 3. Manejar con Playwright

`pnpm add -D playwright && pnpm exec playwright install chromium` (desinstalalo
al terminar; no es dependencia del proyecto).

El overlay de dev de Next monta un `<nextjs-portal>` a pantalla completa que se
come todos los clicks. Ocultalo con `addInitScript`:

```js
await ctx.addInitScript(() => {
  const s = document.createElement("style");
  s.textContent = "nextjs-portal{display:none!important}";
  document.head.appendChild(s);
});
```

### Esperar navegaciones

La navegación entre páginas es client-side (`next/link`), así que **no dispara
el evento `load`**. `page.waitForURL()` se cuelga hasta el timeout aunque la
navegación haya funcionado perfecto. Esperá el contenido:

```js
await p.waitForFunction(h => document.querySelector("h1")?.textContent?.includes(h), "Mis agentes");
```

Para confirmar que no hubo recarga de documento, marcá un nodo del shell antes
de navegar y revisá que sobreviva:

```js
await p.evaluate(() => { document.querySelector(".shell-sidebar").dataset.probe = "vivo"; });
// ...navegar...
await p.evaluate(() => document.querySelector(".shell-sidebar")?.dataset.probe ?? "REMONTADO");
```

## 4. Sembrar datos

Con la cuenta vacía solo se ven empty states. Columnas NOT NULL que muerden:
`subscriptions` exige `stripe_subscription_id` **y** `stripe_price_id` (poné
valores ficticios, `sub_verify_*` / `price_verify_*`).

Ojo: sembrar `subscriptions` directo **no** actualiza `accounts.status` — eso
normalmente lo hace el webhook de Stripe. El dashboard va a mostrar el banner
de "Empezá automatizando tu negocio" aunque tenga plan activo. Es artefacto de
la siembra, no un bug.

Borrá todo al final: `support_tickets`, `agents`, `subscriptions` por
`user_id`, y después `admin.auth.admin.deleteUser()`.

## Qué manejar

- **Shell**: sidebar con secciones Operación/Agentes/Cuenta, item activo, badge
  de tickets, toggle de tema (persiste en `localStorage` como `brota-theme`).
- **Mobile** (390px): sidebar colapsa a drawer con scrim; verificá que
  `scrollWidth === clientWidth` en las páginas principales.
- **Detalle de agente**: cuatro secciones — Comportamiento, Canales, Actividad,
  Probar. Los componentes viven en `app/agents/[id]/sections/`.
- **Tickets**: resolver uno de verdad ("Marcar contactado") y ver que baja el
  conteo; expandir la conversación.
