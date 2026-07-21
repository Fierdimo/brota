-- template_video ahora soporta varios estilos de audio de fondo (ambient/upbeat/playful/
-- minimal, ver MOOD_PRESETS en lib/video-providers/template-render.ts) en vez de una sola
-- cama sonora fija. generateOutput resuelve el mood (elegido a mano o sugerido según
-- business_type) en el momento de crear la fila, pero el render real de template_video
-- ocurre después, en pollVideoGenerations (el worker) — así que el mood elegido tiene que
-- quedar guardado en la fila para que el worker sepa con cuál renderizar.

ALTER TABLE public.content_outputs ADD COLUMN IF NOT EXISTS audio_mood text;

ALTER TABLE public.content_outputs DROP CONSTRAINT IF EXISTS content_outputs_audio_mood_check;
ALTER TABLE public.content_outputs ADD CONSTRAINT content_outputs_audio_mood_check
  CHECK (audio_mood IS NULL OR audio_mood IN ('ambient','upbeat','playful','minimal'));
