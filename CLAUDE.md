# Growth Plan — Fullstack + AI Agents

## Core Idea
Vender agentes IA verticales (especializados por nicho) + servicios fullstack. Target: negocios locales primero, luego escalar a SaaS.

## Stack del creador
- Fullstack: React Native, Expo, Next.js, Node.js, Fastify
- IA: Agentes personalizados con LLMs, automatización de procesos

## Productos Clave
| Producto | Precio |
|----------|--------|
| Support Agent | Básico $1,000/mes (5k chats) · Pro $2,000/mes (15k chats) |
| Content Agent | Básico $800/mes (30 posts) · Pro $1,500/mes (90 posts) |
| Research Agent | Básico $2,000/entrega · Pro $5,000/3 entregas |
| Invoice/Pay Agent | Básico $1,200/mes (500 facturas) · Pro $2,400/mes (2k facturas) |
| Paquete nicho | Básico $1,800/mes (2 agentes) · Pro $3,500/mes (4 agentes) |

## Pricing
- Starter: $499/mes (1 agente, 1,000 mensajes outreach)
- Growth: $1,499/mes (2 agentes, 5,000 mensajes + dashboard)
- Enterprise: $3,999/mes (ilimitado)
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

### Archivos del sistema de agentes
- `saas/lib/prompts.ts` — CRUD de prompts + templates base por tipo
- `saas/lib/runtime.ts` — Ejecutor de agentes (llamadas LLM + knowledge injection)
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
- `saas/app/agents/[id]/page.tsx` — Detail con tabs: Config, Prompt, Docs, Conversaciones
- `9-plan-agentes.md` — Documentación completa del sistema
