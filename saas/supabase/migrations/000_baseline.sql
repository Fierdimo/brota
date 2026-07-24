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


-- ============================================================================
-- 1. CUENTA Y NEGOCIO
-- ============================================================================

-- Registro liviano del usuario. `status` se deriva de subscriptions.
-- Se fueron plan/usage_count/usage_limit/agents_limit: con un plan único y
-- agentes ilimitados no significaban nada, y el código ya no las leía.
create table public.accounts (
  id                 uuid primary key references auth.users(id) on delete cascade,
  email              text,
  status             text not null default 'inactive'
                       check (status in ('inactive','active','past_due','canceled')),
  stripe_customer_id text,
  created_at         timestamptz not null default now()
);

-- EL negocio del usuario. `unique(user_id)` es lo que hace cumplir "un solo
-- negocio" en la base y no a fuerza de disciplina en el código.
create table public.businesses (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique references auth.users(id) on delete cascade,
  name          text not null,
  business_type text not null,
  city          text not null default '',
  description   text not null default '',   -- qué hace, para quién, qué lo diferencia
  website       text,
  tone          text not null default 'profesional',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_businesses_user on public.businesses(user_id);


-- ============================================================================
-- 2. SUSCRIPCIÓN Y CRÉDITOS (pool único)
-- ============================================================================

-- Una sola suscripción por usuario. credits_used/credits_limit SON el pool
-- compartido por todos los agentes: ya no hay una bolsa por tipo de agente.
create table public.subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null unique references auth.users(id) on delete cascade,
  stripe_subscription_id text unique not null,
  stripe_price_id        text not null,
  plan                   text not null default 'brota',
  status                 text not null default 'active'
                           check (status in ('active','trialing','past_due','canceled',
                                             'unpaid','incomplete_expired')),
  credits_limit          bigint not null default 0,
  credits_used           bigint not null default 0,
  current_period_start   timestamptz,
  current_period_end     timestamptz,
  cancel_at_period_end   boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

-- Recargas de packs de tokens. Se suman al pool por encima del cupo del plan.
create table public.credit_purchases (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references auth.users(id) on delete cascade,
  subscription_id          uuid references public.subscriptions(id) on delete set null,
  credits_added            bigint not null,
  amount_paid_cents        integer not null,
  stripe_session_id        text,
  stripe_payment_intent_id text,
  status                   text not null default 'pending'
                             check (status in ('pending','completed','failed','refunded')),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index idx_credit_purchases_user on public.credit_purchases(user_id);

-- Foto mensual del consumo. `breakdown` guarda el gasto por actividad y por
-- agente: con un pool compartido, "¿quién se comió los tokens?" tiene que ser
-- respondible.
create table public.credit_history (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  month         text not null,                     -- '2026-07'
  credits_used  bigint not null default 0,
  credits_limit bigint not null default 0,
  breakdown     jsonb not null default '{}',
  created_at    timestamptz not null default now(),
  unique(user_id, month)
);


-- ============================================================================
-- 3. AGENTES (ilimitados — cada agente ES una campaña)
-- ============================================================================

create table public.agents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  type        text not null check (type in ('leadgen','support','content')),
  name        text not null,

  -- El encargo específico de esta campaña, en texto libre. Es la pieza central
  -- del modelo: "promo 2x1 de cafés, vigente hasta el 30, el gancho es el
  -- precio". Antes esto no tenía dónde vivir — o se metía en el prompt entero
  -- (que se copiaba por agente y nadie editaba) o no se decía.
  brief       text not null default '',

  -- Solo lo operativo del tipo: leadgen (fit_threshold, extraction_strategy,
  -- webhooks), content (plataformas), support (horario). Sin datos del negocio:
  -- esos viven en businesses y no se duplican.
  config      jsonb not null default '{}',

  status      text not null default 'inactive' check (status in ('inactive','active','paused')),

  -- Tope opcional del pool que este agente puede gastar en el mes.
  -- NULL = sin tope. Es lo que hace seguro el pool compartido: sin esto, un
  -- agente en bucle vacía el saldo del negocio entero.
  monthly_credit_cap bigint,

  usage_count int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index idx_agents_user     on public.agents(user_id);
create index idx_agents_business on public.agents(business_id);
create index idx_agents_type     on public.agents(type);

-- Override del prompt, NO una copia del template.
-- `system_prompt` NULL = usá el template del tipo que vive en código
-- (lib/prompts.ts). Antes se copiaba el template a una fila por agente al
-- crearlo, así que mejorar un template nunca llegaba a los agentes existentes;
-- con agentes ilimitados eso multiplicaba copias nacidas viejas.
create table public.agent_prompts (
  id                   uuid primary key default gen_random_uuid(),
  agent_id             uuid not null unique references public.agents(id) on delete cascade,
  system_prompt        text,
  user_prompt_template text,
  temperature          numeric not null default 0.7,
  max_tokens           integer not null default 2048,
  model                text not null default 'moonshot-v1-8k',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- Log de ejecución. agent_id + tokens_used + cost_cents es lo que permite el
-- desglose de gasto por agente sobre el pool compartido.
create table public.agent_jobs (
  id           uuid primary key default gen_random_uuid(),
  agent_id     uuid not null references public.agents(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  type         text not null,
  input        jsonb not null default '{}',
  output       jsonb,
  status       text not null default 'pending'
                 check (status in ('pending','running','completed','failed')),
  error        text,
  tokens_used  integer not null default 0,
  cost_cents   integer not null default 0,
  credit_cost  integer not null default 0,
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);

create index idx_agent_jobs_agent   on public.agent_jobs(agent_id);
create index idx_agent_jobs_user    on public.agent_jobs(user_id);
create index idx_agent_jobs_created on public.agent_jobs(created_at desc);

create table public.agent_memory (
  id         uuid primary key default gen_random_uuid(),
  agent_id   uuid not null references public.agents(id) on delete cascade,
  category   text not null default 'general',
  key        text not null,
  value      jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(agent_id, category, key)
);


-- ============================================================================
-- 4. CONOCIMIENTO — global del negocio o específico de una campaña
-- ============================================================================
--
--   agent_id IS NULL  → conocimiento DEL NEGOCIO: lo ve todo agente.
--   agent_id seteado  → conocimiento DE ESA CAMPAÑA: solo ese agente.
--
-- Este es el corazón del pedido: antes el default era "por agente" y lo
-- compartido era la excepción; ahora es al revés.

create table public.knowledge_docs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  agent_id    uuid references public.agents(id) on delete cascade,
  filename    text not null,
  file_type   text not null,
  file_size   int,
  file_path   text not null,
  -- 'error', no 'failed': es el valor que escribe updateOcrStatus() cuando el
  -- OCR falla. El esquema viejo no tenía CHECK acá, así que la constraint es
  -- nueva y tiene que respetar lo que el código ya escribe.
  ocr_status  text not null default 'pending'
                check (ocr_status in ('pending','processing','done','error')),
  ocr_text    text,
  okf_content jsonb,
  created_at  timestamptz not null default now()
);

create index idx_knowledge_docs_business on public.knowledge_docs(business_id);
create index idx_knowledge_docs_agent    on public.knowledge_docs(agent_id);
-- Los globales se consultan en cada turno de cada agente: merece su propio índice.
create index idx_knowledge_docs_global
  on public.knowledge_docs(business_id) where agent_id is null;


-- ============================================================================
-- 5. CANALES E INTEGRACIONES
-- ============================================================================

create table public.user_integrations (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  provider          text not null,
  credentials       jsonb not null default '{}',   -- cifrado en aplicación
  config            jsonb not null default '{}',
  status            text not null default 'active',
  -- true = la provisionó un admin por el usuario (ej. línea de WhatsApp).
  platform_provided boolean not null default false,
  last_verified_at  timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique(user_id, provider)
);

create table public.agent_channels (
  id             uuid primary key default gen_random_uuid(),
  agent_id       uuid not null references public.agents(id) on delete cascade,
  channel        text not null,
  integration_id uuid references public.user_integrations(id) on delete set null,
  config         jsonb not null default '{}',
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  unique(agent_id, channel)
);

create table public.agent_api_keys (
  id           uuid primary key default gen_random_uuid(),
  agent_id     uuid not null references public.agents(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  name         text not null default 'Default API Key',
  api_key      text not null unique,
  api_secret   text not null,
  permissions  jsonb not null default '["send_message", "read_conversations"]',
  rate_limit   integer not null default 100,
  last_used_at timestamptz,
  expires_at   timestamptz,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create index idx_agent_api_keys_key on public.agent_api_keys(api_key);

-- Cuentas de redes conectadas. Se conectan A NIVEL NEGOCIO, no por agente:
-- el agente "Contenido TikTok" elige a cuál publicar, pero reconectar OAuth
-- por cada agente sería insoportable.
-- La publicación real es tanda 2; la tabla entra ahora para no volver a migrar.
create table public.social_accounts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  business_id   uuid not null references public.businesses(id) on delete cascade,
  platform      text not null
                  check (platform in ('facebook','instagram','tiktok','linkedin','twitter')),
  external_id   text not null,          -- page id / ig user id / open id
  display_name  text,
  access_token  text not null,          -- cifrado en aplicación
  refresh_token text,
  expires_at    timestamptz,
  scopes        text[] not null default '{}',
  status        text not null default 'connected'
                  check (status in ('connected','expired','revoked','error')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique(business_id, platform, external_id)
);

create table public.google_calendar_integrations (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  google_user_id text not null,
  email          text not null,
  access_token   text not null,
  refresh_token  text,
  token_expiry   timestamptz,
  calendar_id    text default 'primary',
  status         text not null default 'active',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.crm_integrations (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  provider      text not null,               -- hubspot | pipedrive | salesforce | zoho
  access_token  text not null,
  refresh_token text,
  expires_at    timestamptz,
  instance_url  text,
  extra_config  jsonb not null default '{}',
  status        text not null default 'active',
  last_sync_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.crm_sync_logs (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  agent_id        uuid references public.agents(id) on delete cascade,
  crm_integration uuid not null references public.crm_integrations(id) on delete cascade,
  entity_type     text not null,
  entity_id       text not null,
  direction       text not null check (direction in ('push','pull')),
  status          text not null default 'success' check (status in ('success','failed')),
  error_message   text,
  crm_entity_id   text,
  created_at      timestamptz not null default now()
);


-- ============================================================================
-- 6. CONVERSACIONES
-- ============================================================================
-- El unique es por (agent_id, channel, channel_id): con agentes ilimitados,
-- dos agentes de Soporte pueden atender el mismo canal sin pisarse.

create table public.conversations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users(id) on delete cascade,
  agent_id   uuid references public.agents(id) on delete cascade,
  channel    text not null,               -- whatsapp | telegram | web | test
  channel_id text not null,
  memory     jsonb not null default '{}', -- estado derivado por el runtime
  metadata   jsonb not null default '{}', -- contexto de quien integra; el runtime no lo toca
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(agent_id, channel, channel_id)
);

create index idx_conversations_agent on public.conversations(agent_id);

create table public.messages (
  id                 uuid primary key default gen_random_uuid(),
  conversation_id    uuid not null references public.conversations(id) on delete cascade,
  role               text not null check (role in ('user','assistant')),
  content            text not null,
  channel_message_id text,
  created_at         timestamptz not null default now()
);

create index idx_messages_conversation on public.messages(conversation_id, created_at);

-- Dedupe: el mismo mensaje del canal no se procesa dos veces si el webhook
-- reintenta.
create unique index idx_messages_conv_channel_message_id
  on public.messages(conversation_id, channel_message_id)
  where channel_message_id is not null;

-- Cola de turnos. Un nivel por debajo de agent_jobs: cubre fallos que
-- agent_jobs ni ve (cola atascada antes de runAgent, o falla el envío del
-- mensaje después de que el LLM ya respondió).
create table public.turn_jobs (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  agent_id        uuid not null references public.agents(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  channel         text not null,
  payload         jsonb not null,
  result          jsonb,
  status          text not null default 'queued'
                    check (status in ('queued','processing','done','failed')),
  attempts        int not null default 0,
  max_attempts    int not null default 5,
  run_after       timestamptz not null default now(),
  locked_at       timestamptz,
  locked_by       text,
  last_error      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index idx_turn_jobs_claim on public.turn_jobs(status, run_after);
create index idx_turn_jobs_conv  on public.turn_jobs(conversation_id);


-- ============================================================================
-- 7. SOPORTE Y CALENDARIO
-- ============================================================================

create table public.support_tickets (
  id                   uuid primary key default gen_random_uuid(),
  agent_id             uuid not null references public.agents(id) on delete cascade,
  user_id              uuid not null references auth.users(id) on delete cascade,
  conversation_id      uuid references public.conversations(id) on delete set null,
  customer_name        text,
  customer_contact     text,
  -- La frase del cliente donde contó el problema, verbatim — NO su último
  -- mensaje: el ticket se crea cuando confirma, así que el último mensaje es
  -- "sí, por favor" y no le sirve a nadie.
  customer_message     text not null,
  agent_summary        text,
  ticket_type          text not null default 'other',
  conversation_history jsonb not null default '[]',
  status               text not null default 'pending'
                         check (status in ('pending','contacted','closed')),
  is_test              boolean not null default false,
  notified_at          timestamptz,
  contacted_at         timestamptz,
  closed_at            timestamptz,
  notes                text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index idx_support_tickets_agent  on public.support_tickets(agent_id);
create index idx_support_tickets_status on public.support_tickets(status);

create table public.agent_calendar_events (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.conversations(id) on delete cascade,
  agent_id        uuid not null references public.agents(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  google_event_id text,
  event_url       text,
  summary         text not null,
  starts_at       timestamptz not null,
  ends_at         timestamptz,
  is_test         boolean not null default false,
  created_at      timestamptz not null default now()
);


-- ============================================================================
-- 8. CONTENIDO
-- ============================================================================

create table public.content_drafts (
  id             uuid primary key default gen_random_uuid(),
  agent_id       uuid not null references public.agents(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  job_id         uuid references public.agent_jobs(id) on delete set null,
  objective      text not null,
  key_message    text,
  talking_points text[] not null default '{}',
  hashtags       text[] not null default '{}',
  cta            text,
  status         text not null default 'draft' check (status in ('draft','approved')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index idx_content_drafts_agent on public.content_drafts(agent_id, created_at desc);

create table public.content_outputs (
  id                 uuid primary key default gen_random_uuid(),
  draft_id           uuid not null references public.content_drafts(id) on delete cascade,
  agent_id           uuid not null references public.agents(id) on delete cascade,
  user_id            uuid not null references auth.users(id) on delete cascade,
  job_id             uuid references public.agent_jobs(id) on delete set null,

  platform           text not null
                       check (platform in ('linkedin','twitter','tiktok','instagram','facebook')),
  format             text not null
                       check (format in ('post','video_script','avatar_video','generative_clip',
                                         'template_image','template_video')),

  body               text not null,
  script_scenes      jsonb,
  -- HTML de la composición que renderiza el video/imagen. Lo escribe el modelo
  -- (o el fallback) en el worker, no en el request web.
  composition_html   text,
  caption            text,
  hashtags           text[] not null default '{}',

  video_provider     text check (video_provider in ('heygen','kling','template')),
  provider_job_id    text,
  video_url          text,
  image_url          text,
  audio_mood         text,
  -- NULL = en cola (el worker no la agarró), 0 = arrancó, >0 = renderizando.
  render_progress    smallint,
  background_url     text,
  background_kind    text,
  video_duration_s   int,
  video_credits_cost int,
  video_error        text,

  scheduled_for      timestamptz,
  status             text not null default 'draft'
                       check (status in ('draft','generating','published','failed')),
  published_at       timestamptz,

  -- Publicación en redes (tanda 2). Entran ahora para no volver a migrar.
  social_account_id     uuid references public.social_accounts(id) on delete set null,
  publish_status        text not null default 'unpublished'
                          check (publish_status in ('unpublished','queued','publishing',
                                                    'published','failed')),
  published_external_id text,
  publish_error         text,

  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index idx_content_outputs_draft   on public.content_outputs(draft_id);
create index idx_content_outputs_agent   on public.content_outputs(agent_id, created_at desc);
create index idx_content_outputs_pending on public.content_outputs(status)
  where status = 'generating';


-- ============================================================================
-- 9. LEADGEN
-- ============================================================================
-- `agent_id` reemplaza al viejo `area_id`: un lead lo consiguió una campaña
-- concreta ("LeadGen 2x1"), que es exactamente lo que ahora es un agente.

create table public.leads (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users(id) on delete cascade,
  agent_id           uuid not null references public.agents(id) on delete cascade,
  nombre             text not null,
  industria          text,
  ciudad             text,
  web                text,
  telefono           text,
  notas              text,
  fit_score          int not null,
  fit_label          text not null,
  pain_points        jsonb,
  reasoning          text,
  opportunity_type   text,
  opportunity_detail text,
  estimated_value    numeric,
  pipeline_state     text not null default 'nuevo',
  source             text not null default 'places',
  source_url         text,
  delivered_to       jsonb not null default '[]',
  -- Outreach: primer mensaje generado y estado del contacto.
  first_message      text,
  contact_status     text not null default 'no_contactado',
  contact_link       jsonb,
  contact_sent_at    timestamptz,
  contact_error      text,
  -- La conversación de WhatsApp que abrió el outreach. Es lo que ata cada turno
  -- entrante a su lead: sin esto el runtime no sabe que un mensaje es de un
  -- prospecto y el pipeline nunca se mueve.
  conversation_id    uuid references public.conversations(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index idx_leads_agent on public.leads(agent_id, created_at desc);
-- El runtime resuelve el lead por su conversación en cada turno de outreach.
create index idx_leads_conversation on public.leads(conversation_id) where conversation_id is not null;
create index idx_leads_user  on public.leads(user_id);

-- Conocimiento agregado por nicho, compartido entre todos los usuarios.
-- No cuelga del negocio a propósito: su valor es justamente ser transversal.
create table public.niche_memory (
  id              uuid primary key default gen_random_uuid(),
  niche_key       text not null unique,
  business_type   text not null,
  strategy        jsonb,
  signal_patterns jsonb,
  total_generated int not null default 0,
  total_accepted  int not null default 0,
  success_rate    numeric not null default 0,
  updated_at      timestamptz not null default now()
);


-- ============================================================================
-- 10. BACK-OFFICE (admin)
-- ============================================================================

create table public.admins (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  name       text,
  role       text not null default 'admin' check (role in ('admin','superadmin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Solicitudes de línea de WhatsApp: el usuario no puede resolverlas solo
-- porque la línea la provisionamos nosotros.
create table public.whatsapp_line_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  agent_id     uuid references public.agents(id) on delete cascade,
  status       text not null default 'pending'
                 check (status in ('pending','approved','rejected','active')),
  notes        text,
  phone_number text,
  activated_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Si el admin puede escribir datos de OTROS usuarios, tiene que quedar
-- registro. Es la única forma de responder "¿quién le cambió los créditos a
-- este cliente?" y de distinguir un bug de una intervención.
-- `on delete restrict` a propósito: borrar un admin no borra la evidencia.
create table public.admin_audit_log (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid not null references public.admins(id) on delete restrict,
  target_user uuid references auth.users(id) on delete set null,
  action      text not null,      -- grant_credits | approve_wa_line | suspend | ...
  detail      jsonb not null default '{}',
  created_at  timestamptz not null default now()
);

create index idx_admin_audit_target on public.admin_audit_log(target_user, created_at desc);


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
