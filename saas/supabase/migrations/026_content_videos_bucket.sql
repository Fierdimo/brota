-- Bucket para los videos generados por el Content Agent (avatar_video/generative_clip
-- de content_outputs). Público a propósito: el contenido es marketing del propio cliente,
-- pensado para publicarse en redes de todos modos, así que servirlo por URL pública
-- simple evita tener que re-firmar URLs con expiración cada vez que se lista una pieza.
-- Solo el worker (service_role) escribe; nadie sube nada desde el cliente.

INSERT INTO storage.buckets (id, name, public)
VALUES ('content-videos', 'content-videos', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Service role full access content videos" ON storage.objects;
CREATE POLICY "Service role full access content videos"
ON storage.objects FOR ALL
TO service_role
USING (bucket_id = 'content-videos')
WITH CHECK (bucket_id = 'content-videos');
