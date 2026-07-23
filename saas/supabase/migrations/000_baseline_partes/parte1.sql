-- ############################################################################
-- BASELINE — PARTE 1 DE 4: drops y borrado de datos
--
-- Correr las 4 partes EN ORDEN, cada una en su propia pestaña del SQL Editor.
-- El baseline entero son ~50 KB y el editor falla con "Load failed" (la
-- petición a api.supabase.com se cae antes de ejecutar nada).
--
-- DERIVADO de ../000_baseline.sql, que es la fuente de verdad. Si editás el
-- baseline, regenerá estas partes — si no, quedan mintiendo.
-- ############################################################################

-- ============================================================================
-- BASELINE — modelo "un negocio, agentes ilimitados, pool único"
-- ============================================================================
--
-- Reemplaza por completo el esquema anterior (schema.sql + 36 migraciones), que
-- se borraron en el mismo commit. El historial viejo vive en git si hace falta
-- consultarlo: `git show <commit>^:saas/supabase/schema.sql`.
--
-- ⚠️  ESTO BORRA TODO. Reset completo, deliberado — el proyecto está en
--     desarrollo y no hay nada que preservar. La sección 0 destruye:
--       · las 27 tablas del modelo anterior, con su data
--       · los archivos de los buckets `documents` y `content-videos`
--       · TODOS los usuarios registrados (delete from auth.users)
--
--     Como consecuencia no queda ningún admin: para recuperar el acceso a
--     /admin hay que registrarse de nuevo y correr el bootstrap de la
--     sección 15.
--
-- ⚠️  Después de aplicar esto la app NO funciona hasta que aterricen las fases
--     2-6 de 10-reestructuracion.md. El baseline define el destino; el código
--     todavía habla el modelo viejo (areas, créditos por tipo de agente).
--
-- Cómo se aplica: a mano, en el SQL Editor de Supabase. No hay CLI.
--
-- Qué cambia respecto del modelo anterior:
--   · `businesses` — NUEVA. El negocio del usuario, uno solo (unique user_id).
--   · `areas` — ELIMINADA. Su identidad se fue a businesses; su config
--     operativa de LeadGen, a agents.config.
--   · `agents` — gana business_id y `brief` (el encargo de esa campaña),
--     pierde area_id y usage_limit. Ilimitados, y solo 3 tipos.
--   · `subscriptions` — una sola por usuario (unique), plan único 'brota'.
--   · `knowledge_docs` — agent_id NULL = conocimiento del negocio (lo ven
--     todos los agentes); agent_id seteado = conocimiento de esa campaña.
--   · `leads` — area_id pasa a agent_id: un lead lo consigue una campaña.
--   · `social_accounts`, `admin_audit_log` — NUEVAS.
--   · `deduct_credits()` — descuento atómico, arregla la carrera del CAS viejo.
--
-- ============================================================================


-- ============================================================================
-- 0. DROP DEL MODELO ANTERIOR
-- ============================================================================
-- Drops explícitos en vez de `drop schema public cascade`: en Supabase eso
-- obliga a restaurar los grants de anon/authenticated/service_role y la
-- membresía de la publicación de realtime. Esto es quirúrgico y no toca nada
-- que administre Supabase.

-- El trigger vive en auth.users, no en public: cae aparte.
drop trigger if exists on_auth_user_created on auth.users;

drop function if exists public.handle_new_user() cascade;
drop function if exists public.increment_usage(uuid) cascade;
drop function if exists public.append_delivered(uuid, text) cascade;
drop function if exists public.claim_turn_job(text) cascade;
drop function if exists public.reap_stale_turn_jobs(int) cascade;

drop table if exists public.admin_audit_log      cascade;
drop table if exists public.admins               cascade;
drop table if exists public.whatsapp_line_requests cascade;
drop table if exists public.crm_sync_logs        cascade;
drop table if exists public.crm_integrations     cascade;
drop table if exists public.google_calendar_integrations cascade;
drop table if exists public.agent_calendar_events cascade;
drop table if exists public.content_outputs      cascade;
drop table if exists public.content_drafts       cascade;
drop table if exists public.social_accounts      cascade;
drop table if exists public.support_tickets      cascade;
drop table if exists public.turn_jobs            cascade;
drop table if exists public.messages             cascade;
drop table if exists public.conversations        cascade;
drop table if exists public.knowledge_docs       cascade;
drop table if exists public.agent_api_keys       cascade;
drop table if exists public.agent_channels       cascade;
drop table if exists public.user_integrations    cascade;
drop table if exists public.agent_memory         cascade;
drop table if exists public.agent_jobs           cascade;
drop table if exists public.agent_prompts        cascade;
drop table if exists public.niche_memory         cascade;
drop table if exists public.leads                cascade;
drop table if exists public.agents               cascade;
drop table if exists public.areas                cascade;  -- eliminada del modelo
drop table if exists public.credit_history       cascade;
drop table if exists public.credit_purchases     cascade;
drop table if exists public.subscriptions        cascade;
drop table if exists public.businesses           cascade;
drop table if exists public.accounts             cascade;


-- ── Archivos subidos ───────────────────────────────────────────────────────
-- Los buckets viven en el esquema `storage`, así que los DROP de arriba no los
-- tocan: sin esto quedan los documentos y videos del modelo viejo colgando de
-- filas que ya no existen.
--
-- NO se pueden borrar desde acá. Supabase protege las tablas de storage con un
-- trigger (`storage.protect_delete()`) que rechaza el DELETE directo:
--
--   ERROR: Direct deletion from storage tables is not allowed.
--          Use the Storage API instead.
--
-- Y tiene razón: borrar la fila deja el blob huérfano en el almacenamiento,
-- ocupando espacio que ya nadie puede ver ni liberar.
--
-- Vaciá los buckets ANTES de correr esta parte, con cualquiera de las dos:
--
--   · Dashboard → Storage → bucket → seleccionar todo → Delete
--   · desde saas/:  node --env-file=.env.local scripts/reset-storage.mjs


-- ── Usuarios ───────────────────────────────────────────────────────────────
-- Reset total: se borran todas las cuentas registradas. Como las tablas de
-- arriba ya no existen, no hay cascada que hacer; esto limpia auth.users junto
-- con sus identities y sesiones.
--
-- ⚠️  Después de esto NO QUEDA NINGÚN ADMIN y /admin es inaccesible hasta que
--     te registres de nuevo y corras el bootstrap de la sección 15.
--
-- Si el SQL Editor rechaza esta línea por permisos sobre el esquema `auth`,
-- borralos desde el Dashboard (Authentication → Users → seleccionar todo →
-- Delete) y seguí con el resto del archivo.
delete from auth.users;


