-- ============================================================================
-- 001 — GRANTs faltantes para `authenticated`
-- ============================================================================
--
-- El baseline otorgaba privilegios solo a `service_role` y se olvidaba del rol
-- `authenticated`, con el que corre toda lectura hecha desde el cliente con
-- sesión del usuario (lib/supabase/server.ts).
--
-- Los privilegios de tabla y RLS son DOS capas y hacen falta las dos: RLS decide
-- QUÉ FILAS ve un rol, el GRANT decide si puede tocar la tabla. Con las policies
-- perfectas pero sin grant, la respuesta era:
--
--   ERROR 42501: permission denied for table leads
--
-- El síntoma visible era una lista de leads vacía, porque getLeads() descartaba
-- el error de Supabase y devolvía []. Un problema de permisos se veía idéntico
-- a "todavía no hay leads". Eso también se corrigió, en lib/leads.ts.
--
-- Esta migración ya está incorporada al baseline (sección 13): solo hace falta
-- correrla en bases creadas con la versión anterior.
--
-- Es idempotente: correrla dos veces no hace daño.
-- ============================================================================

grant usage on schema public to authenticated, anon;

-- Amplio a propósito: lo que limita al usuario a SUS filas son las policies,
-- no el grant. Las tablas con RLS activo y sin policy para él (admin_audit_log)
-- le siguen negando todo, porque RLS sin policy permisiva deniega por defecto.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Que las tablas futuras lo hereden y no haya que acordarse cada vez.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;

-- Verificación: debería devolver 29 (una fila por tabla del modelo).
--   select count(*) from information_schema.role_table_grants
--   where grantee = 'authenticated' and table_schema = 'public'
--     and privilege_type = 'SELECT';
