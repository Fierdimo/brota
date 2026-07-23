-- Foto de fondo (Pexels) para los template_video: la URL se resuelve al crear la fila
-- (generateOutput busca en Pexels según el libreto) y el worker la baja a ./bg.jpg antes de
-- renderizar, para que la composición la use como fondo. NULL = sin foto (fondo de gradiente).
--
-- background_kind deja lugar para videos de stock más adelante (fase 2, requiere validar la
-- composición de <video> en el worker Linux); por ahora sólo se escribe 'photo'.

ALTER TABLE public.content_outputs ADD COLUMN IF NOT EXISTS background_url text;
ALTER TABLE public.content_outputs ADD COLUMN IF NOT EXISTS background_kind text;

ALTER TABLE public.content_outputs DROP CONSTRAINT IF EXISTS content_outputs_background_kind_check;
ALTER TABLE public.content_outputs ADD CONSTRAINT content_outputs_background_kind_check
  CHECK (background_kind IS NULL OR background_kind IN ('photo','video'));
