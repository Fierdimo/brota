-- Entregables reales del Content Agent, en dos etapas: primero el LIBRETO
-- (content_drafts) — el mensaje central, sin atarse a ninguna plataforma — y recién
-- después, una vez aprobado, uno o más OUTPUTS por plataforma (content_outputs).
--
-- Dos tablas en vez de una porque la relación es genuinamente 1→N (un mismo draft
-- aprobado puede generar varios outputs, en momentos distintos: LinkedIn hoy, TikTok la
-- semana que viene) y porque los CHECK quedan simples al no solaparse columnas — un
-- draft no puede tener `platform` porque esa columna directamente no existe en esa tabla.
--
-- Un output generado NO se resincroniza si el draft padre se edita después: el output ya
-- se materializó como su propia llamada al LLM, independiente. No hay "drift" automático
-- que manejar — es una decisión, no un descuido.

CREATE TABLE IF NOT EXISTS public.content_drafts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id        uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  job_id          uuid REFERENCES public.agent_jobs(id) ON DELETE SET NULL,

  objective       text NOT NULL,
  key_message     text,
  talking_points  text[] NOT NULL DEFAULT '{}',
  hashtags        text[] NOT NULL DEFAULT '{}',
  cta             text,

  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')),

  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.content_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own content_drafts" ON public.content_drafts;
CREATE POLICY "own content_drafts" ON public.content_drafts
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "service_role all content_drafts" ON public.content_drafts;
CREATE POLICY "service_role all content_drafts" ON public.content_drafts
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.content_drafts TO service_role;

CREATE INDEX IF NOT EXISTS idx_content_drafts_agent_created
  ON public.content_drafts (agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_content_drafts_user_status
  ON public.content_drafts (user_id, status);

-- ── content_outputs: una pieza generada para UNA plataforma, a partir de un draft
-- aprobado. `body` siempre tiene el contenido principal listo para copiar (post
-- completo, o el guion en texto plano). `script_scenes` es la versión estructurada del
-- guion (jsonb, NULL solo para format='post'). Las columnas video_* solo se completan
-- para format IN ('avatar_video','generative_clip') — generación async vía proveedor
-- externo (HeyGen/Kling), con polling del worker (saas/worker.ts) hasta que está lista;
-- la URL que se guarda es la propia (Supabase Storage, bucket content-videos, ver
-- 026_content_videos_bucket.sql), no la del proveedor, para no depender de que esa URL
-- externa siga viva más adelante.

CREATE TABLE IF NOT EXISTS public.content_outputs (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id           uuid NOT NULL REFERENCES public.content_drafts(id) ON DELETE CASCADE,
  agent_id           uuid NOT NULL REFERENCES public.agents(id) ON DELETE CASCADE,
  user_id            uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  job_id             uuid REFERENCES public.agent_jobs(id) ON DELETE SET NULL,

  platform           text NOT NULL
                       CHECK (platform IN ('linkedin','twitter','tiktok','instagram','facebook')),
  format             text NOT NULL
                       CHECK (format IN ('post','video_script','avatar_video','generative_clip')),

  body               text NOT NULL,
  script_scenes      jsonb,
  caption            text,
  hashtags           text[] NOT NULL DEFAULT '{}',

  video_provider     text CHECK (video_provider IN ('heygen','kling')),
  provider_job_id    text,
  video_url          text,
  video_duration_s   int,
  video_credits_cost int,
  video_error        text,

  scheduled_for      timestamptz,
  status             text NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft','generating','published','failed')),
  published_at       timestamptz,

  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.content_outputs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own content_outputs" ON public.content_outputs;
CREATE POLICY "own content_outputs" ON public.content_outputs
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "service_role all content_outputs" ON public.content_outputs;
CREATE POLICY "service_role all content_outputs" ON public.content_outputs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.content_outputs TO service_role;

CREATE INDEX IF NOT EXISTS idx_content_outputs_draft
  ON public.content_outputs (draft_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_content_outputs_agent_created
  ON public.content_outputs (agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_content_outputs_user_status
  ON public.content_outputs (user_id, status);

-- El worker hace polling de esto cada ~20s; un índice parcial lo mantiene barato aunque
-- la tabla crezca mucho (la mayoría de las filas no están en 'generating' en un momento dado).
CREATE INDEX IF NOT EXISTS idx_content_outputs_generating
  ON public.content_outputs (status)
  WHERE status = 'generating';
