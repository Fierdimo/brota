-- ############################################################################
-- BASELINE — PARTE 2 DE 4: tablas: cuenta, negocio, créditos, agentes, conocimiento, integraciones
--
-- Correr las 4 partes EN ORDEN, cada una en su propia pestaña del SQL Editor.
-- El baseline entero son ~50 KB y el editor falla con "Load failed" (la
-- petición a api.supabase.com se cae antes de ejecutar nada).
--
-- DERIVADO de ../000_baseline.sql, que es la fuente de verdad. Si editás el
-- baseline, regenerá estas partes — si no, quedan mintiendo.
-- ############################################################################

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


