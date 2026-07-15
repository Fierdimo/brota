-- ============================================================
-- MIGRACIÓN: Sistema de Agentes v2
-- Ejecutar en Supabase → SQL Editor
-- ============================================================

-- 1. agent_prompts: system prompt personalizable por agente
-- ============================================================
create table if not exists public.agent_prompts (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  system_prompt text not null,
  user_prompt_template text,
  temperature numeric not null default 0.7,
  max_tokens integer not null default 2048,
  model text not null default 'gpt-4o-mini',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(agent_id)
);

alter table public.agent_prompts enable row level security;

drop policy if exists "own agent prompts" on public.agent_prompts;
create policy "own agent prompts" on public.agent_prompts
  for all using (
    exists (
      select 1 from public.agents a
      where a.id = agent_prompts.agent_id
        and a.user_id = auth.uid()
    )
  );

drop policy if exists "service_role all agent prompts" on public.agent_prompts;
create policy "service_role all agent prompts" on public.agent_prompts
  for all using (true) with check (true);

-- 2. Agregar agent_id a knowledge_docs
-- ============================================================
alter table public.knowledge_docs
  add column if not exists agent_id uuid references public.agents(id) on delete cascade;

create index if not exists idx_knowledge_docs_agent
  on public.knowledge_docs(agent_id);

-- 3. agent_jobs: cola de ejecución de agentes
-- ============================================================
create table if not exists public.agent_jobs (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,            -- 'message' | 'content_gen' | 'research' | 'invoice' | 'extraction'
  input jsonb not null default '{}',
  output jsonb,
  status text not null default 'pending',  -- pending | running | completed | failed
  error text,
  tokens_used integer not null default 0,
  cost_cents integer not null default 0,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.agent_jobs enable row level security;

drop policy if exists "own agent jobs" on public.agent_jobs;
create policy "own agent jobs" on public.agent_jobs
  for all using (auth.uid() = user_id);

drop policy if exists "service_role all agent jobs" on public.agent_jobs;
create policy "service_role all agent jobs" on public.agent_jobs
  for all using (true) with check (true);

create index if not exists idx_agent_jobs_agent on public.agent_jobs(agent_id, status);
create index if not exists idx_agent_jobs_user on public.agent_jobs(user_id, created_at desc);

-- 4. Agregar agent_id a conversations
-- ============================================================
alter table public.conversations
  add column if not exists agent_id uuid references public.agents(id) on delete cascade;

create index if not exists idx_conversations_agent on public.conversations(agent_id);

-- 5. user_integrations: credenciales de canales por usuario
-- ============================================================
create table if not exists public.user_integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,         -- 'whatsapp' | 'telegram' | 'facebook' | 'twitter' | 'linkedin' | 'smtp'
  credentials jsonb not null default '{}',  -- encriptado en aplicación
  config jsonb not null default '{}',       -- configuración adicional (webhook_url, etc.)
  status text not null default 'active',    -- active | inactive | error
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, provider)
);

alter table public.user_integrations enable row level security;

drop policy if exists "own integrations" on public.user_integrations;
create policy "own integrations" on public.user_integrations
  for all using (auth.uid() = user_id);

drop policy if exists "service_role all integrations" on public.user_integrations;
create policy "service_role all integrations" on public.user_integrations
  for all using (true) with check (true);

-- 6. agent_channels: qué canales tiene habilitados cada agente
-- ============================================================
create table if not exists public.agent_channels (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  channel text not null,          -- 'whatsapp' | 'telegram' | 'web' | 'email'
  integration_id uuid references public.user_integrations(id) on delete set null,
  config jsonb not null default '{}',  -- config específica del canal para este agente
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(agent_id, channel)
);

alter table public.agent_channels enable row level security;

drop policy if exists "own agent channels" on public.agent_channels;
create policy "own agent channels" on public.agent_channels
  for all using (
    exists (
      select 1 from public.agents a
      where a.id = agent_channels.agent_id
        and a.user_id = auth.uid()
    )
  );

drop policy if exists "service_role all agent channels" on public.agent_channels;
create policy "service_role all agent channels" on public.agent_channels
  for all using (true) with check (true);

-- 7. agent_memory: memoria persistente por agente
-- ============================================================
create table if not exists public.agent_memory (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  category text not null default 'general',  -- 'general' | 'customer' | 'topic'
  key text not null,
  value jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(agent_id, category, key)
);

alter table public.agent_memory enable row level security;

drop policy if exists "own agent memory" on public.agent_memory;
create policy "own agent memory" on public.agent_memory
  for all using (
    exists (
      select 1 from public.agents a
      where a.id = agent_memory.agent_id
        and a.user_id = auth.uid()
    )
  );

drop policy if exists "service_role all agent memory" on public.agent_memory;
create policy "service_role all agent memory" on public.agent_memory
  for all using (true) with check (true);
