-- Cola de turnos: reemplaza el procesamiento síncrono de runAgent dentro del webhook.
-- Antes: el webhook validaba, llamaba a runAgent (hasta 3 llamadas al LLM, de segundos
-- a decenas de segundos) y enviaba la respuesta, todo dentro del mismo request HTTP.
-- Muchos eventos simultáneos significaban muchas invocaciones concurrentes reteniendo
-- conexiones a Moonshot y Supabase a la vez, sin ningún desacople entre "recibir" y
-- "procesar". Ahora: el webhook solo encola y responde de inmediato; un proceso worker
-- separado (saas/worker.ts) reclama jobs a un ritmo controlado (WORKER_CONCURRENCY).
--
-- Sin dependencias nuevas de infraestructura: se opera 100% con el service_role de
-- siempre, vía RPC (getAdmin().rpc(...)), igual que el resto del runtime.
--
-- Distinta de `agent_jobs` (que sigue auditando el turno LLM en sí: créditos, tokens,
-- éxito/error del runAgent, sin cambios): `turn_jobs` es la cola de entrega/reintento,
-- un nivel por debajo, y cubre fallos que agent_jobs ni ve (ej. cola atascada antes de
-- llegar a runAgent, o falla el envío del mensaje después de que el LLM ya respondió).
--
-- El claim usa FOR UPDATE SKIP LOCKED + un advisory lock TRANSACCIONAL
-- (pg_try_advisory_xact_lock, se autolibera al terminar la llamada — no es de sesión,
-- no hay riesgo de fuga de conexión) para que el chequeo "¿hay otra fila processing de
-- esta conversación?" + el marcado sean atómicos entre workers concurrentes. El lock
-- solo se sostiene los milisegundos del claim; mientras dura runAgent (segundos), la
-- exclusión la sostiene el estado durable de la fila (status='processing'), no un lock
-- abierto.

CREATE TABLE IF NOT EXISTS public.turn_jobs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  agent_id        uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel         text NOT NULL,
  payload         jsonb NOT NULL,
  result          jsonb,
  status          text NOT NULL DEFAULT 'queued'
                    CHECK (status IN ('queued','processing','done','failed')),
  attempts        int NOT NULL DEFAULT 0,
  max_attempts    int NOT NULL DEFAULT 5,
  run_after       timestamptz NOT NULL DEFAULT now(),
  locked_at       timestamptz,
  locked_by       text,
  last_error      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.turn_jobs ENABLE ROW LEVEL SECURITY;

-- Solo el backend toca esta tabla; no hay UI de dueño sobre turn_jobs, así que
-- (a diferencia de otras tablas del README) no lleva política de "own row". A
-- diferencia del patrón viejo de schema.sql/008/021, esta policy SÍ lleva `TO
-- service_role` explícito (ver 022_fix_admin_rls.sql: sin esa cláusula, una policy
-- USING(true) aplica a TODOS los roles, no solo al service role).
DROP POLICY IF EXISTS "service_role all turn_jobs" ON public.turn_jobs;
CREATE POLICY "service_role all turn_jobs" ON public.turn_jobs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.turn_jobs TO service_role;

CREATE INDEX IF NOT EXISTS idx_turn_jobs_claim
  ON public.turn_jobs (status, run_after, created_at);

CREATE INDEX IF NOT EXISTS idx_turn_jobs_conversation_status
  ON public.turn_jobs (conversation_id, status);

-- ── Claim atómico ──

CREATE OR REPLACE FUNCTION public.claim_turn_job(p_worker text)
RETURNS public.turn_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job public.turn_jobs;
BEGIN
  FOR v_job IN
    SELECT * FROM public.turn_jobs
    WHERE status = 'queued' AND run_after <= now()
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
  LOOP
    IF pg_try_advisory_xact_lock(hashtext(v_job.conversation_id::text)) THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.turn_jobs busy
        WHERE busy.conversation_id = v_job.conversation_id
          AND busy.status = 'processing'
      ) THEN
        UPDATE public.turn_jobs
        SET status = 'processing', attempts = attempts + 1,
            locked_at = now(), locked_by = p_worker, updated_at = now()
        WHERE id = v_job.id
        RETURNING * INTO v_job;
        RETURN v_job;
      END IF;
    END IF;
    -- esta conversación está ocupada (o el lock lo tiene otro claim ahora mismo):
    -- probar la siguiente fila candidata en vez de bloquear el worker
  END LOOP;

  RETURN NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_turn_job(text) TO service_role;

-- ── Reaper: recupera jobs huérfanos si el worker murió con uno en 'processing' ──

CREATE OR REPLACE FUNCTION public.reap_stale_turn_jobs(p_older_than_minutes int DEFAULT 10)
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH reaped AS (
    UPDATE public.turn_jobs
    SET status = 'queued', locked_at = NULL, locked_by = NULL, updated_at = now()
    WHERE status = 'processing'
      AND locked_at < now() - (p_older_than_minutes || ' minutes')::interval
    RETURNING 1
  )
  SELECT count(*)::int FROM reaped;
$$;

GRANT EXECUTE ON FUNCTION public.reap_stale_turn_jobs(int) TO service_role;
