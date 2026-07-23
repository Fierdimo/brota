-- ############################################################################
-- BASELINE — PARTE 4 DE 4: funciones, RLS, grants, storage y bootstrap
--
-- Correr las 4 partes EN ORDEN, cada una en su propia pestaña del SQL Editor.
-- El baseline entero son ~50 KB y el editor falla con "Load failed" (la
-- petición a api.supabase.com se cae antes de ejecutar nada).
--
-- DERIVADO de ../000_baseline.sql, que es la fuente de verdad. Si editás el
-- baseline, regenerá estas partes — si no, quedan mintiendo.
-- ############################################################################

-- ============================================================================
-- 11. FUNCIONES
-- ============================================================================

-- Crear la cuenta al registrarse. Sin trial: inactive hasta que pague.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.accounts (id, email, status)
  values (new.id, new.email, 'inactive')
  on conflict (id) do nothing;
  return new;
end; $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Descuento atómico de créditos ──────────────────────────────────────────
--
-- Reemplaza el compare-and-swap que hacía lib/subscriptions.ts, que tenía una
-- carrera real: hacía `update ... .eq("credits_used", leído)` pero NUNCA
-- comprobaba cuántas filas afectó, y Supabase no devuelve error cuando un
-- UPDATE no matchea nada. Con dos turnos en paralelo el segundo descuento se
-- perdía en silencio y la función igual devolvía éxito. Con un pool compartido
-- y agentes ilimitados corriendo a la vez, eso era consumo gratis.
--
-- Acá el chequeo y la escritura son la misma sentencia, así que no hay ventana.
-- El cupo disponible = credits_limit (plan) + recargas completadas.
create or replace function public.deduct_credits(p_user_id uuid, p_amount bigint)
returns table (ok boolean, remaining bigint)
language plpgsql security definer set search_path = public as $$
declare
  v_purchased bigint;
  v_used      bigint;
  v_limit     bigint;
begin
  select coalesce(sum(credits_added), 0) into v_purchased
  from public.credit_purchases
  where user_id = p_user_id and status = 'completed';

  update public.subscriptions s
  set credits_used = s.credits_used + p_amount,
      updated_at   = now()
  where s.user_id = p_user_id
    and s.credits_used + p_amount <= s.credits_limit + v_purchased
  returning s.credits_used, s.credits_limit into v_used, v_limit;

  if not found then
    select s.credits_used, s.credits_limit into v_used, v_limit
    from public.subscriptions s where s.user_id = p_user_id;
    return query select false, greatest(coalesce(v_limit, 0) + v_purchased - coalesce(v_used, 0), 0);
  end if;

  return query select true, v_limit + v_purchased - v_used;
end; $$;

-- Agregar canal de entrega al array del lead.
create or replace function public.append_delivered(lead_id uuid, channel text)
returns void language sql security definer set search_path = public as $$
  update public.leads
  set delivered_to = delivered_to || jsonb_build_array(channel),
      updated_at = now()
  where id = lead_id;
$$;

-- ── Cola de turnos ─────────────────────────────────────────────────────────
-- FOR UPDATE SKIP LOCKED + advisory lock TRANSACCIONAL
-- (pg_try_advisory_xact_lock se autolibera al terminar, no es de sesión: no hay
-- fuga de conexión) para que "¿hay otra fila processing de esta conversación?"
-- + el marcado sean atómicos entre workers. El lock dura los milisegundos del
-- claim; mientras corre runAgent la exclusión la sostiene status='processing'.
create or replace function public.claim_turn_job(p_worker text)
returns public.turn_jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job public.turn_jobs;
begin
  for v_job in
    select * from public.turn_jobs
    where status = 'queued' and run_after <= now()
    order by created_at
    for update skip locked
  loop
    if pg_try_advisory_xact_lock(hashtext(v_job.conversation_id::text)) then
      if not exists (
        select 1 from public.turn_jobs busy
        where busy.conversation_id = v_job.conversation_id
          and busy.status = 'processing'
      ) then
        update public.turn_jobs
        set status = 'processing', attempts = attempts + 1,
            locked_at = now(), locked_by = p_worker, updated_at = now()
        where id = v_job.id
        returning * into v_job;
        return v_job;
      end if;
    end if;
    -- conversación ocupada (o el lock lo tiene otro claim ahora mismo):
    -- probar la siguiente candidata en vez de bloquear el worker
  end loop;

  return null;
end; $$;

-- Recupera jobs huérfanos si el worker murió con uno en 'processing'.
create or replace function public.reap_stale_turn_jobs(p_older_than_minutes int default 10)
returns int language sql security definer set search_path = public as $$
  with reaped as (
    update public.turn_jobs
    set status = 'queued', locked_at = null, locked_by = null, updated_at = now()
    where status = 'processing'
      and locked_at < now() - (p_older_than_minutes || ' minutes')::interval
    returning 1
  )
  select count(*)::int from reaped;
$$;


-- ============================================================================
-- 12. RLS
-- ============================================================================
-- Patrón: el usuario ve lo suyo (auth.uid()), y el backend escribe con
-- service_role, que hace bypass de RLS. Las tablas sin política de usuario
-- (niche_memory escritura, admins, admin_audit_log) son solo de backend.

alter table public.accounts                    enable row level security;
alter table public.businesses                  enable row level security;
alter table public.subscriptions               enable row level security;
alter table public.credit_purchases            enable row level security;
alter table public.credit_history              enable row level security;
alter table public.agents                      enable row level security;
alter table public.agent_prompts               enable row level security;
alter table public.agent_jobs                  enable row level security;
alter table public.agent_memory                enable row level security;
alter table public.knowledge_docs              enable row level security;
alter table public.user_integrations           enable row level security;
alter table public.agent_channels              enable row level security;
alter table public.agent_api_keys              enable row level security;
alter table public.social_accounts             enable row level security;
alter table public.google_calendar_integrations enable row level security;
alter table public.crm_integrations            enable row level security;
alter table public.crm_sync_logs               enable row level security;
alter table public.conversations               enable row level security;
alter table public.messages                    enable row level security;
alter table public.turn_jobs                   enable row level security;
alter table public.support_tickets             enable row level security;
alter table public.agent_calendar_events       enable row level security;
alter table public.content_drafts              enable row level security;
alter table public.content_outputs             enable row level security;
alter table public.leads                       enable row level security;
alter table public.niche_memory                enable row level security;
alter table public.admins                      enable row level security;
alter table public.whatsapp_line_requests      enable row level security;
alter table public.admin_audit_log             enable row level security;

-- Dueño directo por user_id.
create policy "own account"           on public.accounts          for select using (auth.uid() = id);
create policy "own business"          on public.businesses        for all using (auth.uid() = user_id);
create policy "own subscriptions"     on public.subscriptions     for select using (auth.uid() = user_id);
create policy "own credit purchases"  on public.credit_purchases  for select using (auth.uid() = user_id);
create policy "own credit history"    on public.credit_history    for select using (auth.uid() = user_id);
create policy "own agents"            on public.agents            for all using (auth.uid() = user_id);
create policy "own agent jobs"        on public.agent_jobs        for select using (auth.uid() = user_id);
create policy "own knowledge docs"    on public.knowledge_docs    for all using (auth.uid() = user_id);
create policy "own integrations"      on public.user_integrations for all using (auth.uid() = user_id);
create policy "own api keys"          on public.agent_api_keys    for all using (auth.uid() = user_id);
create policy "own social accounts"   on public.social_accounts   for all using (auth.uid() = user_id);
create policy "own gcal"              on public.google_calendar_integrations for all using (auth.uid() = user_id);
create policy "own crm"               on public.crm_integrations  for all using (auth.uid() = user_id);
create policy "own crm logs"          on public.crm_sync_logs     for select using (auth.uid() = user_id);
create policy "own conversations"     on public.conversations     for all using (auth.uid() = user_id);
create policy "own turn jobs"         on public.turn_jobs         for select using (auth.uid() = user_id);
create policy "own tickets"           on public.support_tickets   for all using (auth.uid() = user_id);
create policy "own calendar events"   on public.agent_calendar_events for all using (auth.uid() = user_id);
create policy "own content drafts"    on public.content_drafts    for all using (auth.uid() = user_id);
create policy "own content outputs"   on public.content_outputs   for all using (auth.uid() = user_id);
create policy "own leads"             on public.leads             for all using (auth.uid() = user_id);
create policy "own wa line requests"  on public.whatsapp_line_requests for all using (auth.uid() = user_id);

-- Dueño vía el agente al que cuelgan.
create policy "own agent prompts" on public.agent_prompts for all using (
  exists (select 1 from public.agents a where a.id = agent_prompts.agent_id and a.user_id = auth.uid())
);
create policy "own agent memory" on public.agent_memory for all using (
  exists (select 1 from public.agents a where a.id = agent_memory.agent_id and a.user_id = auth.uid())
);
create policy "own agent channels" on public.agent_channels for all using (
  exists (select 1 from public.agents a where a.id = agent_channels.agent_id and a.user_id = auth.uid())
);

-- Dueño vía la conversación.
create policy "own messages" on public.messages for all using (
  exists (select 1 from public.conversations c
          where c.id = messages.conversation_id and c.user_id = auth.uid())
);

-- El conocimiento de nicho se lee entre todos; solo el backend escribe.
create policy "niche memory read" on public.niche_memory for select using (true);

-- El admin se reconoce a sí mismo (el resto del back-office va por service_role).
create policy "admin self" on public.admins for select using (auth.uid() = id);


-- ============================================================================
-- 13. GRANTS
-- ============================================================================
-- Los privilegios de tabla y RLS son DOS capas distintas, y hacen falta las dos.
-- RLS decide QUÉ FILAS ve un rol; el GRANT decide si puede tocar la tabla. Sin
-- el grant, una policy perfecta igual da:
--
--   ERROR 42501: permission denied for table leads
--
-- Esto muerde en cualquier lectura que pase por el cliente con sesión del
-- usuario (lib/supabase/server.ts) en vez de service_role.

grant usage on schema public to service_role, authenticated, anon;

-- service_role: backend. Hace bypass de RLS, pero igual necesita el privilegio.
grant all privileges on all tables    in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all functions in schema public to service_role;

-- authenticated: el usuario logueado. Se le da acceso amplio a propósito — lo
-- que lo limita a SUS filas son las policies de la sección 12, no el grant.
-- Las tablas con RLS activo y sin policy para él (admin_audit_log) le siguen
-- negando todo, porque RLS sin policy permisiva deniega por defecto.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Que las tablas futuras hereden los grants y no haya que acordarse cada vez.
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on functions to service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

grant execute on function public.deduct_credits(uuid, bigint)  to service_role;
grant execute on function public.claim_turn_job(text)          to service_role;
grant execute on function public.reap_stale_turn_jobs(int)     to service_role;
grant execute on function public.append_delivered(uuid, text)  to service_role;


-- ============================================================================
-- 14. STORAGE
-- ============================================================================
-- Los buckets viven en el esquema `storage` y sobreviven a los DROP de arriba.
-- Se crean si faltan; si ya existen quedan como están (con sus archivos).

insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('content-videos', 'content-videos', true)
on conflict (id) do nothing;

-- Cada usuario solo toca su carpeta (el path empieza con su user_id).
drop policy if exists "own documents" on storage.objects;
create policy "own documents" on storage.objects
  for all to authenticated
  using (bucket_id = 'documents' and auth.uid()::text = (storage.foldername(name))[1]);


-- ============================================================================
-- 15. PRIMER ARRANQUE — bootstrap del admin
-- ============================================================================
--
-- La sección 0 borró todos los usuarios, así que la tabla `admins` quedó vacía
-- y /admin no deja entrar a nadie. `admins.id` referencia a auth.users, o sea
-- que primero tenés que EXISTIR como usuario.
--
-- Pasos, en orden:
--
--   1. Corré todo este archivo.
--   2. Registrate en la app con tu email (signup normal, magic link).
--      El trigger on_auth_user_created te crea la fila en `accounts`.
--   3. Volvé al SQL Editor y corré el bloque de abajo con tu email.
--
-- Es a propósito que no esté automatizado: hardcodear un email de admin en una
-- migración es la clase de cosa que después nadie recuerda que está ahí.

-- ── Descomentá y poné tu email ──
--
-- insert into public.admins (id, email, name, role)
-- select id, email, coalesce(raw_user_meta_data->>'name', ''), 'superadmin'
-- from auth.users
-- where email = 'TU_EMAIL@ejemplo.com'
-- on conflict (id) do update set role = 'superadmin';

-- Verificación:
--   select a.email, a.role from public.admins a;
