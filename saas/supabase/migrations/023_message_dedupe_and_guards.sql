-- Dedupe de reintentos de webhook (WhatsApp reenvía si el ACK tarda; Telegram puede
-- reenviar tras timeouts) + defensa en profundidad contra tickets/eventos duplicados,
-- como segunda capa además de la exclusión mutua por conversación del worker de turnos
-- (ver 024_turn_jobs_queue.sql). Esto NO reemplaza esa exclusión, es la red de
-- seguridad si algo se cuela por otro camino.
--
-- ANTES DE CORRER: verificar que no haya datos que violen los índices únicos nuevos.
-- Si alguna de estas dos queries devuelve filas, hay que cerrar/cancelar los
-- duplicados existentes a mano antes de este script, o el CREATE UNIQUE INDEX falla.
--
--   SELECT conversation_id, count(*) FROM support_tickets
--   WHERE conversation_id IS NOT NULL AND status <> 'closed'
--   GROUP BY conversation_id HAVING count(*) > 1;
--
--   SELECT conversation_id, count(*) FROM agent_calendar_events
--   WHERE conversation_id IS NOT NULL GROUP BY conversation_id HAVING count(*) > 1;

-- ── messages: id del mensaje del canal, para no procesar el mismo evento dos veces ──

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS channel_message_id text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_conv_channel_message_id
  ON public.messages (conversation_id, channel_message_id)
  WHERE channel_message_id IS NOT NULL;

-- ── support_tickets: a lo sumo un ticket ABIERTO (no cerrado) por conversación ──

CREATE UNIQUE INDEX IF NOT EXISTS idx_support_tickets_one_open_per_conversation
  ON public.support_tickets (conversation_id)
  WHERE conversation_id IS NOT NULL AND status <> 'closed';

-- ── agent_calendar_events: a lo sumo un evento por conversación ──
-- (el runtime ya asume esto hoy: findUpcomingEventForConversation reutiliza el primero
-- que encuentra en vez de crear uno nuevo; esto lo hace explícito a nivel de esquema.)

CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_calendar_events_one_per_conversation
  ON public.agent_calendar_events (conversation_id)
  WHERE conversation_id IS NOT NULL;

-- No hace falta GRANT nuevo: messages/support_tickets/agent_calendar_events ya tienen
-- SELECT/INSERT/UPDATE/DELETE para service_role desde la migración 021.
