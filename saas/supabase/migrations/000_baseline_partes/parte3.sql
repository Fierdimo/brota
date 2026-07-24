-- ############################################################################
-- BASELINE — PARTE 3 DE 4: tablas: conversaciones, soporte, contenido, leadgen, back-office
--
-- Correr las 4 partes EN ORDEN, cada una en su propia pestaña del SQL Editor.
-- El baseline entero son ~50 KB y el editor falla con "Load failed".
--
-- DERIVADO de ../000_baseline.sql, que es la fuente de verdad. Si editás el
-- baseline, regenerá estas partes — si no, quedan mintiendo.
-- ############################################################################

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


