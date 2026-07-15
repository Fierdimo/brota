-- Tabla de tickets de escalación a humano
-- Cuando el agente no puede resolver, crea un ticket y notifica al dueño

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_name text,
  customer_contact text,  -- email o teléfono del cliente
  customer_message text NOT NULL,  -- mensaje original del cliente
  agent_summary text,  -- resumen que genera el agente del problema
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'contacted', 'closed')),
  notified_at timestamptz,
  contacted_at timestamptz,
  closed_at timestamptz,
  notes text,  -- notas del dueño sobre el follow-up
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

-- Políticas RLS
DROP POLICY IF EXISTS "own support tickets" ON public.support_tickets;
CREATE POLICY "own support tickets" ON public.support_tickets
  FOR ALL USING (
    user_id = auth.uid()
  );

DROP POLICY IF EXISTS "service_role all support tickets" ON public.support_tickets;
CREATE POLICY "service_role all support tickets" ON public.support_tickets
  FOR ALL USING (true) WITH CHECK (true);

-- Permisos para service_role
GRANT SELECT, INSERT, UPDATE ON public.support_tickets TO service_role;

-- Índices
CREATE INDEX IF NOT EXISTS idx_support_tickets_user_status
  ON public.support_tickets (user_id, status);

CREATE INDEX IF NOT EXISTS idx_support_tickets_agent
  ON public.support_tickets (agent_id);
