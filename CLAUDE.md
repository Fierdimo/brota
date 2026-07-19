# Growth Plan — Fullstack + AI Agents

## Core Idea
Vender agentes IA verticales (especializados por nicho) + servicios fullstack. Target: negocios locales primero, luego escalar a SaaS.

## Stack del creador
- Fullstack: React Native, Expo, Next.js, Node.js, Fastify
- IA: Agentes personalizados con LLMs, automatización de procesos

## Productos Clave
Una suscripción por tipo de agente. Cada una trae su cupo mensual de créditos;
si no alcanza, se recarga con packs de tokens. **No hay planes base ni addons**:
esa división existía cuando LeadGen venía dentro de un plan, y desapareció al
unificar el cobro por consumo de créditos.

| Agente | Precio | Créditos/mes | Estado |
|--------|--------|--------------|--------|
| LeadGen | $499/mes | 100.000 (~1.000 leads) | Disponible |
| Support | $500/mes | 200.000 | Disponible |
| Content | $400/mes | 50.000 | Disponible |
| Research | $1,000/mes | 30.000 | **Próximamente** |
| Invoice & Pay | $600/mes | 100.000 | **Próximamente** |

Research e Invoice están retirados de la venta hasta que tengan entregable real
(ver `AVAILABILITY_NOTES` en `saas/lib/agent-meta.ts`).

Recargas: 10k créditos $10 · 50k $40 · 100k $70.

La fuente de verdad de precios y cupos es `AGENT_PLANS` en `saas/lib/plans.ts`.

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
- `9-plan-agentes.md` — sistema de agentes IA v2 (prompts, docs, canales, runtime)
- `templates/` — cold email, proposal, discovery call

## SaaS — Stack y estructura
- **App**: `saas/` (Next.js App Router)
- **DB**: Supabase (PostgreSQL + RLS)

### Migraciones
Toda migración nueva va en `saas/supabase/migrations/` **y se documenta en el índice de
`saas/supabase/migrations/README.md`, en el mismo commit**. Ahí están las convenciones
(numeración, idempotencia, GRANTs de `service_role`) y cómo se aplican: a mano en el SQL
Editor de Supabase, no hay CLI.
- **Pagos**: Stripe (Checkout + Billing Portal + webhooks)
- **Auth**: Supabase Auth (magic link)

### Estados de suscripción
- `active`, `trialing`, `past_due` (grace 3 días), `canceled`, `unpaid`, `incomplete_expired`
- Grace period: `past_due` con `current_period_end` futuro → sigue teniendo acceso
- Dev bypass: en `NODE_ENV !== "production"`, `past_due` se trata como activo

### Control de acceso
- **API**: `POST /api/agents` y `POST /api/agents/[id]/toggle` verifican suscripción
- **UI**: botones deshabilitados, badges, banners según estado
- **Automático**: webhooks desactivan/reactivan agentes al cambiar estado

### Archivos clave del sistema de suscripción
- `saas/lib/subscriptions.ts` — `isEffectivelyActive()`, `checkAddonAccess()`, `checkBasePlanAccess()`, `CREDIT_COSTS`, `getCreditBalance()`, `deductCredits()`, `getAllCreditBalances()`
- `saas/lib/agents.ts` — `deactivateAgentsForSubscription()`, `reactivateAgentsForSubscription()`
- `saas/app/api/webhooks/stripe/route.ts` — handlers de lifecycle + reset de créditos por subscription en invoice.paid
- `saas/app/api/agents/route.ts` — creación con validación
- `saas/app/agents/new/page.tsx` — form con tipos bloqueados por addon
- `saas/app/api/cron/reset-credits/route.ts` — Cron job para reset mensual de créditos
- `saas/app/api/credit-history/route.ts` — API de historial de créditos
- `saas/app/api/credit-balances/route.ts` — API de balances de créditos por agente
- `saas/supabase/migrations/003_credits_system.sql` — credit_cost en agent_jobs + credit_history
- `saas/supabase/migrations/004_per_agent_credits.sql` — credits_used/credits_limit en subscriptions (por suscripción, no global)

## Sistema de Agentes IA (v2)
- Cada usuario: 1 instancia por tipo de agente
- 5 tipos: leadgen, support, content, research, invoice
- Cada agente: prompt personalizable, documentos, memoria, canales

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
- `saas/supabase/migrations/021_conversation_slots.sql` — conversation_id/is_test en tickets, agent_calendar_events, GRANTs de conversations/messages
- `saas/lib/channels/whatsapp.ts` — Conector WhatsApp Business API (envío + parseo)
- `saas/lib/channels/telegram.ts` — Conector Telegram Bot API (envío + parseo)
- `saas/lib/knowledge/index.ts` — CRUD de documentos con soporte agent_id
- `saas/lib/knowledge/inject.ts` — Inyección de knowledge context por agente
- `saas/supabase/migrations/002_agent_system.sql` — Nuevas tablas (agent_prompts, agent_jobs, agent_channels, agent_memory, user_integrations)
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
sobrefacturaría (un research agent en 128k pagaría sus extracciones 4x de más).

Al agregar una llamada nueva al LLM dentro de un turno, pasale `usage` — si no, su gasto
queda sin registrar y sin cobrar, que es lo que pasaba con la detección de intención.

### Qué se guarda en un ticket
El ticket se crea en el turno en que el cliente confirma, así que su último mensaje es
"sí, por favor": inútil para el dueño. Por eso `customer_message` guarda `problemQuote` —
la frase del cliente donde contó el problema, verbatim — y no el último mensaje.
`problemQuote` se **verifica contra la conversación** (`verifiedQuote`): un LLM parafrasea
sin querer, y esto lo lee el dueño; si la cita no aparece textual en lo que dijo el cliente,
se descarta y cae al mensaje más largo. `agent_summary` es el problema en una frase.
