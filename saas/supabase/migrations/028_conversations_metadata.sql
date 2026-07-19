-- `metadata` en conversations.
--
-- `POST /api/v1/agent` acepta un `metadata` del integrador y lo guarda al crear
-- la conversación, pero la columna nunca existió: el insert fallaba siempre y la
-- API pública de chat devolvía 500 "Failed to create conversation" en cada
-- llamada que no traía un `conversation_id` ya creado. O sea, nunca funcionó
-- para el primer mensaje, que es el caso normal.
--
-- Es distinta de `memory`: ahí vive el estado que el agente deriva de la
-- conversación; acá, contexto que manda quien integra (id de pedido, origen del
-- widget, etc.) y que el runtime no toca.

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.conversations.metadata IS
  'Contexto arbitrario provisto por quien integra vía /api/v1/agent. No lo interpreta el runtime (para el estado derivado del agente, ver memory).';
