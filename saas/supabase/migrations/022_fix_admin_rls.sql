-- Fix: políticas "service_role all X" sin `TO service_role` se aplican a TODOS los
-- roles (Postgres: una policy sin cláusula TO es PUBLIC), no solo al service role.
-- Combinadas por OR con las políticas de "own row", el resultado neto era USING(true)
-- también para `authenticated` en toda tabla que además tuviera GRANT hacia ese rol.
--
-- Efecto real antes de este fix:
--   - admins: cualquier usuario autenticado podía leer la tabla completa (email, rol,
--     quién es superadmin) via GRANT SELECT ... TO authenticated.
--   - whatsapp_line_requests: cualquier usuario autenticado podía leer las solicitudes
--     de todos los usuarios e insertar filas con user_id ajeno (GRANT SELECT, INSERT).
--   - credit_purchases: cualquier usuario autenticado podía leer las compras de
--     créditos de todos los usuarios (GRANT SELECT ... TO authenticated).
--
-- Fix: agregar `TO service_role` para que la policy amplia solo aplique a ese rol.
-- Las políticas de "own row" ya existentes siguen cubriendo a `authenticated`.

DROP POLICY IF EXISTS "Service role all admins" ON public.admins;
CREATE POLICY "Service role all admins"
  ON public.admins FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Service role all whatsapp_line_requests" ON public.whatsapp_line_requests;
CREATE POLICY "Service role all whatsapp_line_requests"
  ON public.whatsapp_line_requests FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Service role all credit_purchases" ON public.credit_purchases;
CREATE POLICY "Service role all credit_purchases"
  ON public.credit_purchases FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
