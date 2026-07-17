-- Slot-filling para tickets y calendario.
-- Antes: el ticket se decidía juzgando el texto de salida del agente, sin estado.
-- Ahora: el estado se deriva de la conversación completa y la creación es determinista.
-- Estas columnas son las que permiten saber si un caso YA tiene ticket/evento y no duplicarlo.

-- ── support_tickets: vínculo con la conversación + marca de prueba ──

ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL;

ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;

-- Un ticket abierto por conversación: la búsqueda de "¿ya existe?" corre en cada turno
CREATE INDEX IF NOT EXISTS idx_support_tickets_conversation
  ON public.support_tickets (conversation_id)
  WHERE conversation_id IS NOT NULL;

-- La lista del dueño filtra las pruebas por defecto
CREATE INDEX IF NOT EXISTS idx_support_tickets_user_test
  ON public.support_tickets (user_id, is_test, status);

-- ── agent_calendar_events: eventos creados por agentes, por conversación ──

CREATE TABLE IF NOT EXISTS public.agent_calendar_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE CASCADE,
  agent_id        uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  google_event_id text,
  event_url       text,
  summary         text NOT NULL,
  starts_at       timestamptz NOT NULL,
  ends_at         timestamptz,
  is_test         boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.agent_calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own agent_calendar_events" ON public.agent_calendar_events;
CREATE POLICY "own agent_calendar_events" ON public.agent_calendar_events
  FOR ALL USING (user_id = auth.uid());

DROP POLICY IF EXISTS "service_role all agent_calendar_events" ON public.agent_calendar_events;
CREATE POLICY "service_role all agent_calendar_events" ON public.agent_calendar_events
  FOR ALL USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_agent_calendar_events_conversation
  ON public.agent_calendar_events (conversation_id);

CREATE INDEX IF NOT EXISTS idx_agent_calendar_events_user
  ON public.agent_calendar_events (user_id, starts_at DESC);

-- ── Grants ──
-- conversations tenía solo SELECT/DELETE y messages no tenía ninguno: sin esto el
-- runtime no puede persistir el historial que ahora necesita para responder.

GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_tickets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_calendar_events TO service_role;
