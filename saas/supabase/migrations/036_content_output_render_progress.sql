-- Progreso del render de template_video (0-100). El render corre en el worker
-- (pollVideoGenerations) y tarda ~1-2 min; HyperFrames reporta avance frame a frame, así
-- que el worker lo guarda acá (throttled) para que la UI muestre una barra en vez de un
-- "Generando..." indefinido. NULL mientras la fila está en cola (todavía no la agarró el worker).

ALTER TABLE public.content_outputs ADD COLUMN IF NOT EXISTS render_progress smallint;

ALTER TABLE public.content_outputs DROP CONSTRAINT IF EXISTS content_outputs_render_progress_check;
ALTER TABLE public.content_outputs ADD CONSTRAINT content_outputs_render_progress_check
  CHECK (render_progress IS NULL OR (render_progress >= 0 AND render_progress <= 100));
  