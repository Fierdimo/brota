# Migraciones

Historial de cambios de esquema de la base. **Toda migración nueva se documenta acá**, en el índice de abajo, en el mismo commit que la agrega.

## Cómo se aplican

No hay CLI de Supabase ni `psql` en este proyecto: se corren **a mano en Supabase → SQL Editor**, en orden numérico.

1. `../schema.sql` primero, una sola vez, en una base nueva. Es la base del esquema (por eso las migraciones arrancan en `002`, no hay `001`).
2. Después cada `NNN_*.sql` en orden, pegando el contenido en el SQL Editor.

Nada verifica que una migración esté aplicada. Si el código nuevo tira `column ... does not exist` o `permission denied`, el primer sospechoso es una migración sin correr.

## Convenciones para una migración nueva

- **Numerar en secuencia**: `022_lo_que_hace.sql`. Nombre en snake_case, descriptivo.
- **Idempotente siempre**: `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`,
  `DROP POLICY IF EXISTS` antes de `CREATE POLICY`. Se corren a mano, así que se corren dos veces.
- **No editar migraciones ya aplicadas.** Corregir con una nueva.
- **GRANTs para `service_role` en toda tabla nueva.** Ver el gotcha de abajo; es el error más repetido de este repo.
- **RLS**: `ENABLE ROW LEVEL SECURITY` + política de dueño (`user_id = auth.uid()`) + política de `service_role`.
- **Encabezado**: un comentario arriba que diga qué hace y, si aplica, por qué (qué estaba roto).
- **Índices** para las columnas por las que el código filtra en cada request.
- Sumar la fila al índice de abajo.

## Gotcha: GRANTs de `service_role`

Las políticas RLS **no** reemplazan a los GRANTs a nivel tabla. Una tabla puede tener su política
`service_role all ...` con `using (true)` y aun así devolver `permission denied` si nunca se le
hizo `GRANT`. Como casi todo el runtime corre con `service_role` (`getAdmin()`), una tabla sin
GRANT es invisible para la app aunque las políticas se vean bien.

Esto ya pasó tres veces: `007`, `011` y `019` son parches de GRANTs olvidados. `021` tuvo que
arreglar `conversations` (solo tenía SELECT) y `messages` (no tenía **ningún** GRANT).

## Índice

| # | Archivo | Qué hace |
|---|---------|----------|
| — | `../schema.sql` | Base del esquema: subscriptions, agents, leads, conversations, messages, knowledge_docs |
| 002 | `002_agent_system.sql` | Sistema de agentes v2: agent_prompts, agent_jobs, agent_channels, agent_memory, user_integrations + `agent_id` en conversations |
| 003 | `003_credits_system.sql` | Sistema de créditos: `credit_cost` en agent_jobs + tabla credit_history |
| 004 | `004_per_agent_credits.sql` | Créditos por suscripción en vez de globales: `credits_used`/`credits_limit` en subscriptions |
| 005 | `005_dedup_subscriptions.sql` | Limpia suscripciones duplicadas |
| 006 | `006_memory_per_conversation.sql` | `conversation_id` en agent_memory (NULL = memoria global del agente) |
| 007 | `007_grant_service_role_permissions.sql` | GRANTs olvidados en la migración 002 |
| 008 | `008_support_tickets.sql` | Tabla support_tickets (escalación a humano) |
| 009 | `009_update_models_to_moonshot.sql` | Migra los prompts existentes de modelos OpenAI a Moonshot |
| 010 | `010_create_documents_bucket.sql` | Bucket de storage para documentos |
| 011 | `011_add_delete_grants.sql` | GRANTs de DELETE olvidados |
| 012 | `012_add_conversation_history_to_tickets.sql` | `conversation_history` (jsonb) en support_tickets |
| 013 | `013_add_ticket_type.sql` | `ticket_type` en support_tickets |
| 014 | `014_fix_conversations_unique_constraint.sql` | Unicidad por (agent, channel, channel_id): permite que el mismo usuario hable con varios agentes |
| 015 | `015_credit_purchases.sql` | Tabla credit_purchases (compras one-time que suman al límite) |
| 016 | `016_whatsapp_line_requests.sql` | Pedidos de líneas de WhatsApp provistas por la plataforma |
| 017 | `017_admins_table.sql` | Tabla admins (control de acceso al panel) |
| 018 | `018_agent_api_keys_and_crm.sql` | agent_api_keys + crm_integrations + crm_sync_logs |
| 019 | `019_grant_api_keys_crm.sql` | GRANTs de las tablas de 018 |
| 020 | `020_google_calendar.sql` | google_calendar_integrations (conexión OAuth por usuario) |
| 021 | `021_conversation_slots.sql` | Slot-filling de tickets/calendario: `conversation_id` + `is_test` en support_tickets, tabla agent_calendar_events, GRANTs de conversations/messages |
| 022 | `022_fix_admin_rls.sql` | Fix RLS: políticas "service_role all X" sin `TO service_role` en admins, whatsapp_line_requests y credit_purchases exponían esas tablas a `authenticated` |
| 023 | `023_message_dedupe_and_guards.sql` | `channel_message_id` en messages (dedupe de reintentos de webhook) + índices únicos parciales: un ticket abierto y un evento de calendario por conversación como tope |
| 024 | `024_turn_jobs_queue.sql` | Cola `turn_jobs` para procesar turnos de agente fuera del request del webhook: `claim_turn_job()` (FOR UPDATE SKIP LOCKED + advisory lock transaccional por conversación) y `reap_stale_turn_jobs()` |
| 025 | `025_content_drafts_and_outputs.sql` | Entregables reales del Content Agent en dos etapas: `content_drafts` (libreto platform-agnóstico, aprobable) → `content_outputs` (uno o más, por plataforma, con tracking de generación de video externo HeyGen/Kling) |
| 026 | `026_content_videos_bucket.sql` | Bucket público `content-videos` para los videos generados, solo escribible por `service_role` |
| 027 | `027_content_api_permissions.sql` | Permisos de API por tipo de agente: reescribe las claves de agentes de contenido de `send_message`/`read_conversations` a `generate_content`/`read_content`, que es lo que sirve `/api/v1/content` |
| 028 | `028_conversations_metadata.sql` | Columna `metadata` en conversations: `/api/v1/agent` la insertaba desde siempre pero nunca existió, así que la API pública de chat fallaba con 500 en todo primer mensaje |
| 029 | `029_uniform_agent_subscriptions.sql` | Un modelo de cobro único: `subscriptions.plan` pasa a ser el tipo de agente, los planes base se convierten en suscripción de LeadGen, y se retira el gate legacy (`increment_usage` + columnas de uso en `accounts`) |
| 030 | `030_template_content_formats.sql` | Formatos self-hosted sin proveedor pago: `template_image`/`template_video` (Playwright, sin HeyGen/Kling) + columna `image_url` en content_outputs |
| 031 | `031_content_output_audio_mood.sql` | Columna `audio_mood` en content_outputs: estilo de audio de fondo de `template_video` (ambient/upbeat/playful/minimal), elegido al crear la fila y leído después por el worker al renderizar |
| 032 | `032_agent_scoped_leadgen_area.sql` | Backfill de `agents.area_id` para agentes LeadGen existentes (la columna ya existía, no se usaba) — linkea la Área más reciente de cada usuario para que LeadGen se configure inline en su propia página, como los demás tipos |
| 033 | `033_agent_scoped_integrations.sql` | `agent_id` en `user_integrations` (antes único por `user_id, provider` para todos los agentes) — cada agente puede tener su propio WhatsApp/Telegram en vez de compartir credenciales y pisar al de otro agente en silencio |
| 034 | `034_leadgen_lead_outreach.sql` | Contacto saliente de LeadGen: `contact_status`/`contact_link`/`first_message`/`conversation_id` en `leads`, `whatsapp_template_name`/`_lang` en `areas` (plantilla aprobada por Meta para poder escribirle primero al prospecto) |
| 035 | `035_content_output_composition_html.sql` | Columna `composition_html` en content_outputs: el modelo escribe `template_video`/`template_image` como composición HTML+GSAP que renderiza HyperFrames (reemplaza el slideshow derivado de `script_scenes`); para video el worker la lee después al renderizar |
| 036 | `036_content_output_render_progress.sql` | Columna `render_progress` (0-100) en content_outputs: el worker guarda el avance del render de `template_video` (throttled) para que la UI muestre una barra de progreso en vez de un "Generando…" indefinido |
| 037 | `037_content_output_background.sql` | Columnas `background_url`/`background_kind` en content_outputs: foto de fondo (Pexels) del `template_video`, resuelta al crear la fila y bajada por el worker a ./bg.jpg antes de renderizar (`background_kind` deja lugar a videos de stock en fase 2) |
