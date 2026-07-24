# Growth Plan — Fullstack + AI Agents

## Core Idea
Vender agentes IA verticales (especializados por nicho) + servicios fullstack. Target: negocios locales primero, luego escalar a SaaS.

## Stack del creador
- Fullstack: React Native, Expo, Next.js, Node.js, Fastify
- IA: Agentes personalizados con LLMs, automatización de procesos

## Productos Clave

**Un plan, un pool de créditos, agentes ilimitados.**

| | Precio | Créditos/mes |
|---|---|---|
| Brota | $199/mes *(provisorio)* | 200.000 |

Recargas: 10k créditos $10 · 50k $40 · 100k $70.

La suscripción habilita los **tres tipos** de agente (LeadGen, Soporte,
Contenido) y no hay tope de cuántos crear. Lo único que limita es el consumo,
que sale de una sola bolsa compartida por todos. Lo que se diferencia por
actividad es el **costo** (`CREDIT_COSTS`), no el permiso.

Hubo dos modelos antes: planes base + addons, y después una suscripción por tipo
de agente con su propia bolsa. Los dos partían la misma bolsa en compartimentos
que el cliente no pedía — si te sobraban créditos en Contenido no los podías usar
en Soporte, y crear un agente exigía contratar ese tipo.

**Research e Invoice se eliminaron** (no "Próximamente"): nunca tuvieron
entregable. Research prometía citar fuentes sin tener búsqueda web, e Invoice
decía registrar pagos sin una tabla donde registrarlos.

La fuente de verdad de precios y cupos es `PLAN` en `saas/lib/plans.ts`; los
price IDs de Stripe se verifican con `saas/scripts/check-stripe.mjs`.

> El precio mensual es un **placeholder** hasta que se defina el definitivo.
> Cambiarlo es tocar `PLAN` y el price ID en env, nada más.

## Pricing
- Proyectos one-time: $5k-$20k
- Consultoría: $150-$300/h

## Estrategia de Clientes (30 días)
1. Semana 1: Definir nicho, construir MVP, grabar 3 videos demo, publicar en TikTok
2. Semana 2: Outreach local llevando prospectos a probar el demo gratis (self-serve)
3. Semana 3: Contenido (YouTube, dev.to, LinkedIn), escalar outreach con caso de éxito
4. Semana 4: Optimizar conversión trial→pago, pedir referidos, automatizar

## Canales (priorizados)
1. TikTok / Reels — contenido educativo (1 video/día)
2. LinkedIn — autoridad B2B (3x/semana)
3. YouTube — SEO long tail (1x/semana)
4. Build in public — Twitter/X, dev.to
5. Product Hunt / HN — lanzamientos
6. FB/IG Ads — solo retargeting después de validar

## Metas
- 30 días: 2 clientes de pago, $1,000 MRR
- 90 días: 10 clientes, $8,000 MRR

## Archivos
- `1-productos.md` — catálogo detallado de servicios
- `2-canales.md` — estrategia de promoción
- `3-clientes.md` — sales playbook
- `4-pricing.md` — tabla de precios
- `5-roadmap-30-dias.md` — plan día a día
- `7-flujo-automatizado.md` — embudo SaaS self-serve
- `8-estados-suscripcion.md` — gestión de estados, grace period, restricciones UI/API
- `9-plan-agentes.md` — sistema de agentes IA (prompts, docs, canales, runtime)
- `10-reestructuracion.md` — el modelo actual: un negocio, agentes ilimitados, pool único
- `11-publicacion-redes.md` — publicar en Meta: estado, trámites y checklist
- `templates/` — cold email, proposal, discovery call

## SaaS — Stack y estructura
- **App**: `saas/` (Next.js App Router)
- **DB**: Supabase (PostgreSQL + RLS)
- **Pagos**: Stripe (Checkout + Billing Portal + webhooks)
- **Auth**: Supabase Auth (magic link)

### Migraciones
El esquema vive en un baseline único: `saas/supabase/migrations/000_baseline.sql`
(partido en cuatro dentro de `000_baseline_partes/` porque el SQL Editor se cae con
archivos de ~50 KB). Las 36 migraciones del modelo viejo se borraron; están en git.

Toda migración nueva va en `saas/supabase/migrations/` **y se documenta en el índice de
`saas/supabase/migrations/README.md`, en el mismo commit**. Ahí están las convenciones
y cómo se aplican: a mano en el SQL Editor de Supabase, no hay CLI.

**Los GRANTs y RLS son dos capas y hacen falta las dos.** RLS decide qué filas ve un
rol; el GRANT, si puede tocar la tabla. Una policy perfecta sin GRANT da
`42501: permission denied`. Toda tabla nueva necesita RLS + policy + grant a
`authenticated` (el baseline deja `alter default privileges` puesto para que se herede).

### Estados de suscripción
- `active`, `trialing`, `past_due` (grace 3 días), `canceled`, `unpaid`, `incomplete_expired`
- Grace period: `past_due` con `current_period_end` futuro → sigue teniendo acceso
- Dev bypass: en `NODE_ENV !== "production"`, `past_due` se trata como activo

### Control de acceso
El único gate es **tener la suscripción al día**. No hay permisos por tipo de agente.
- **API**: `POST /api/agents` y `POST /api/agents/[id]/toggle` usan `hasActiveSubscription()`
- **UI**: botones deshabilitados, badges, banners según estado
- **Automático**: los webhooks desactivan/reactivan **todos** los agentes al cambiar el
  estado — con una sola suscripción, o la cuenta está al día o no lo está

### Créditos: un pool
`deductCredits()` delega en la función SQL `deduct_credits(user_id, amount)`, que hace
el chequeo y la escritura en la **misma sentencia**. La versión anterior leía el saldo,
comparaba en JS y hacía un UPDATE condicional sin mirar cuántas filas afectó — y Supabase
no devuelve error cuando un UPDATE no matchea nada, así que bajo concurrencia el descuento
se perdía en silencio y la función devolvía éxito igual.

**Regla de oro**: cualquier consumo nuevo descuenta con `deductCredits`, nunca con un
UPDATE propio a `subscriptions.credits_used`.

El desglose "¿quién gastó?" sale de `agent_jobs` (`agent_id` + `credit_cost`), que es la
única fuente que lo sabe con una bolsa compartida.

### Archivos clave del sistema de suscripción
- `saas/lib/plans.ts` — `PLAN` (el único), `TOKEN_PACKS`, `productFromPriceId()`
- `saas/lib/subscriptions.ts` — `isEffectivelyActive()`, `hasActiveSubscription()`, `CREDIT_COSTS`, `getCreditBalance(userId)`, `deductCredits()`, `resetMonthlyCredits()`
- `saas/lib/agents.ts` — `deactivateAgentsForSubscription()`, `reactivateAgentsForSubscription()`
- `saas/app/api/webhooks/stripe/route.ts` — handlers de lifecycle + reset de créditos en invoice.paid
- `saas/app/api/credit-balances/route.ts` — el saldo del pool (singular)
- `saas/scripts/check-stripe.mjs` — verifica que los precios de Stripe tengan el tipo y monto que el código espera

## Sistema de Agentes IA (v3)
- **Un negocio por usuario** (`businesses`, unique por `user_id`): nombre, rubro,
  ciudad, descripción y tono. Todos los agentes leen de ahí.
- **Agentes ilimitados**, 3 tipos: leadgen, support, content. **Cada agente es una
  campaña**: dos LeadGen del mismo negocio pueden buscar cosas distintas.
- **`agents.brief`** — el encargo específico de esa campaña, en texto libre. Es la
  pieza central del modelo.
- **Conocimiento compartido**: `knowledge_docs.agent_id IS NULL` = del negocio, lo ven
  todos; con `agent_id` = solo esa campaña.

### Cómo se arma el prompt
De lo general a lo específico, para que lo específico pueda pisar:

1. Template del tipo de agente (`lib/prompts.ts`)
2. Perfil del negocio (`businesses`)
3. Conocimiento del negocio (docs con `agent_id` null)
4. Conocimiento de la campaña (docs de ese agente)
5. **El `brief` del agente** — va último a propósito: es lo más específico
6. Bloques de runtime (estado del caso, calendario, outreach)

### Acciones del agente: slots + gating determinista
Los tickets y los eventos de calendario NO los decide el texto del agente. En cada turno el
runtime: **extrae estado de la conversación completa → crea (o no) → recién ahí responde.**

- El estado se deriva de lo que dijo el CLIENTE, no de lo que escribió el agente.
- Se piden de a un dato por mensaje (`missing[0]`). Ticket: problema → confirmación.
  Calendario: motivo → fecha+hora → confirmación.
- **El contacto no se pide nunca**: la conversación llega por un canal que ya identifica al
  cliente, así que sale de `channelContactOf()` y se guarda solo. Pedirle el teléfono a
  alguien que te escribe por WhatsApp es la clase de fricción que hace abandonar la charla.
- El ticket/evento se crea solo con `readyToCreate` (todos los slots). Es una decisión de código.
- El agente tiene PROHIBIDO decir que registró algo salvo que el bloque "## Estado del caso"
  le pase un número de ticket real. Como la creación ocurre antes de responder, texto y
  realidad no pueden desalinearse.
- Regla de oro al tocar esto: **nunca hagas que el agente anuncie una acción que el código
  todavía no ejecutó.** Ese fue el bug original (prometía tickets que no existían).

El historial se pasa al LLM como mensajes reales (`callLLM({ history })`). Sin eso el modelo
ve cada mensaje como el primero y colapsa cualquier flujo multi-turno en una sola respuesta.

### Archivos del sistema de agentes
- `saas/lib/ai/llm.ts` — Caller único a Moonshot (historial, retries, parseo JSON)
- `saas/lib/conversations.ts` — Conversaciones/historial compartido por todos los canales
- `saas/lib/prompts.ts` — CRUD de prompts + templates base por tipo
- `saas/lib/runtime.ts` — Ejecutor: historial + slots + creación + llamada LLM
- `saas/lib/calendar/intent.ts` — Slots de calendario + registro de eventos por conversación
- `saas/lib/channels/whatsapp.ts` — Conector WhatsApp Business API (envío + parseo)
- `saas/lib/channels/telegram.ts` — Conector Telegram Bot API (envío + parseo)
- `saas/lib/business.ts` — El negocio del usuario: CRUD, variables de plantilla y bloque de perfil
- `saas/lib/leadgen.ts` — Config operativa de una campaña LeadGen (vive en `agents.config`)
- `saas/lib/knowledge/index.ts` — CRUD de documentos, con scope negocio/campaña
- `saas/lib/knowledge/inject.ts` — Conocimiento del negocio + de la campaña, y el brief
- `saas/app/api/agents/[id]/prompt/route.ts` — API de prompts
- `saas/app/api/agents/[id]/documents/route.ts` — API de docs por agente
- `saas/app/api/agents/[id]/conversations/route.ts` — API de conversaciones
- `saas/app/api/agents/[id]/run/route.ts` — API de ejecución + stats
- `saas/app/api/webhooks/whatsapp/route.ts` — Webhook entrante WhatsApp
- `saas/app/api/webhooks/telegram/route.ts` — Webhook entrante Telegram
- `saas/app/api/agents/[id]/test-chat/route.ts` — GET historial / DELETE limpiar chat de prueba
- `saas/app/agents/[id]/page.tsx` — Detail con tabs: Config, Prompt, Docs, Conversaciones
- `9-plan-agentes.md` — Documentación completa del sistema

### Chat de prueba
Persiste como cualquier canal (`conversations.channel = 'test'`), así lo que probás es el
mismo camino de código que corre en producción. Los tickets que genera van con `is_test = true`
y no aparecen en la bandeja del dueño; los eventos de calendario se simulan (no se toca el
Google Calendar real). "Limpiar historial" borra mensajes + tickets + eventos de prueba.

Los tickets de prueba **se ven** en `/support-tickets` con badge "Prueba" y un toggle
"Mostrar pruebas" (default ON): ocultarlos por defecto los volvía invisibles justo para quien
está probando el agente, que es el único que los genera. El contador del dashboard sí los
excluye — ahí van los casos reales que piden atención.

**Cobro a costo**: no hay tope de pruebas; el saldo de créditos es el límite. Cada prueba
cobra el costo real del LLM sin margen (`testCreditsForCost`): ~3-4 créditos por turno contra
los 100 de `llm_simple`. Medido en julio 2026: un turno son ~2.000-2.900 tokens entre
extracción de estado y respuesta ≈ 0,25¢. Con el plan starter (10k créditos) da ~2.500 pruebas.

### Contabilidad de tokens
Un turno hace **varias** llamadas al LLM (extracción de intención/estado + respuesta).
`runAgent` las acumula en un `UsageAccumulator` (`lib/ai/llm.ts`) y costea sobre el total,
cobrando **cada llamada al precio de su propio modelo**: las extracciones corren siempre en
`moonshot-v1-8k` aunque el agente use uno caro, así que costear todo al modelo del agente
sobrefacturaría (un agente en 128k pagaría sus extracciones 4x de más).

Al agregar una llamada nueva al LLM dentro de un turno, pasale `usage` — si no, su gasto
queda sin registrar y sin cobrar, que es lo que pasaba con la detección de intención.

### Qué se guarda en un ticket
El ticket se crea en el turno en que el cliente confirma, así que su último mensaje es
"sí, por favor": inútil para el dueño. Por eso `customer_message` guarda `problemQuote` —
la frase del cliente donde contó el problema, verbatim — y no el último mensaje.
`problemQuote` se **verifica contra la conversación** (`verifiedQuote`): un LLM parafrasea
sin querer, y esto lo lee el dueño; si la cita no aparece textual en lo que dijo el cliente,
se descarta y cae al mensaje más largo. `agent_summary` es el problema en una frase.
