-- Content Agent: dos formatos nuevos self-hosted (sin proveedor pago) — imagen estática
-- (template_image) y video con texto animado (template_video), generados con Playwright
-- (HTML → captura/grabación) en vez de HeyGen/Kling. El renderer no es un `VideoProvider`
-- más: no hay ningún servidor externo que consultar, así que `video_provider` gana el
-- valor 'template' sin sumar nada a VideoProviderKey (que sigue siendo solo para
-- proveedores HTTP reales — ver lib/video-providers/template-render.ts).
--
-- image_url es columna nueva (no se reusa video_url para imágenes: más claro tener un
-- campo propio que sobrecargar el nombre de otro).
--
-- Antes de correr: si el nombre real de los CHECK constraints difiere del auto-generado
-- por Postgres (<tabla>_<columna>_check), confirmarlo con \d content_outputs en el SQL
-- Editor antes del DROP CONSTRAINT.

ALTER TABLE public.content_outputs DROP CONSTRAINT IF EXISTS content_outputs_format_check;
ALTER TABLE public.content_outputs ADD CONSTRAINT content_outputs_format_check
  CHECK (format IN ('post','video_script','avatar_video','generative_clip','template_image','template_video'));

ALTER TABLE public.content_outputs DROP CONSTRAINT IF EXISTS content_outputs_video_provider_check;
ALTER TABLE public.content_outputs ADD CONSTRAINT content_outputs_video_provider_check
  CHECK (video_provider IN ('heygen','kling','template'));

ALTER TABLE public.content_outputs ADD COLUMN IF NOT EXISTS image_url text;
