-- Ejecuta esto en Supabase → SQL Editor (una vez).

-- ============================================================
-- SUBSCRIPCIONES (cada subscripción Stripe por usuario)
-- ============================================================
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  stripe_subscription_id text unique not null,
  stripe_price_id text not null,
  type text not null,           -- 'base' | 'addon'
  plan text not null,           -- base: starter|growth|enterprise | addon: support|content|research|invoice
  status text not null default 'active',  -- active | canceled | past_due | unpaid
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

drop policy if exists "own subscriptions" on public.subscriptions;
create policy "own subscriptions" on public.subscriptions
  for all using (auth.uid() = user_id);

drop policy if exists "service_role all subscriptions" on public.subscriptions;
create policy "service_role all subscriptions" on public.subscriptions
  for all using (true) with check (true);

-- ============================================================
-- CUENTA POR USUARIO (plan derivado de subscriptions)
-- ============================================================
create table if not exists public.accounts (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text not null default 'none',         -- none | starter | growth | enterprise (derivado)
  status text not null default 'inactive',   -- inactive | active | canceled (derivado)
  usage_count int not null default 0,
  usage_limit int not null default 0,
  agents_limit int not null default 1,       -- derivado del plan base
  stripe_customer_id text,
  created_at timestamptz not null default now()
);

alter table public.accounts enable row level security;

-- Cada usuario solo lee su propia cuenta (el backend usa service role para escribir).
drop policy if exists "own account read" on public.accounts;
create policy "own account read" on public.accounts
  for select using (auth.uid() = id);

-- Crear la cuenta automáticamente cuando se registra un usuario.
-- Sin trial: status = inactive hasta que pague.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.accounts (id, email, plan, status, usage_limit, agents_limit)
  values (new.id, new.email, 'none', 'inactive', 0, 0)
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Incrementar uso de forma atómica.
create or replace function public.increment_usage(uid uuid)
returns void language sql security definer set search_path = public as $$
  update public.accounts set usage_count = usage_count + 1 where id = uid;
$$;

-- ============================================================
-- AGENTES (cada usuario tiene múltiples agentes)
-- ============================================================
create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  area_id uuid references public.areas(id) on delete set null,
  type text not null check (type in ('leadgen','support','content','research','invoice')),
  name text not null,
  config jsonb not null default '{}',
  status text not null default 'inactive' check (status in ('inactive','active','paused')),
  usage_count int not null default 0,
  usage_limit int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.agents enable row level security;

drop policy if exists "own agents" on public.agents;
create policy "own agents" on public.agents
  for all using (auth.uid() = user_id);

-- service_role bypass
drop policy if exists "service_role all agents" on public.agents;
create policy "service_role all agents" on public.agents
  for all using (true) with check (true);

-- ============================================================
-- ÁREA DE NEGOCIO (configuración del usuario)
-- ============================================================
create table if not exists public.areas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  business_type text not null,
  business_name text not null default '',
  city text not null default '',
  description text not null default '',
  objective text not null default '',      -- "agendar_citas" | "cotizar" | "vender" | "captar_clientes"
  fit_threshold int not null default 70,
  webhook_url text,
  webhook_active bool not null default false,
  whatsapp_active bool not null default false,
  telegram_active bool not null default false,
  telegram_chat_id text,
  extraction_strategy jsonb,
  active bool not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.areas enable row level security;

drop policy if exists "own areas" on public.areas;
create policy "own areas" on public.areas
  for all using (auth.uid() = user_id);

-- ============================================================
-- LEADS (solo los efectivos, con pipeline)
-- ============================================================
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  area_id uuid not null references public.areas(id) on delete cascade,
  nombre text not null,
  industria text,
  ciudad text,
  web text,
  telefono text,
  notas text,
  fit_score int not null,
  fit_label text not null,
  pain_points jsonb,
  reasoning text,
  opportunity_type text,
  opportunity_detail text,
  estimated_value numeric,
  pipeline_state text not null default 'nuevo',
  source text not null default 'places',
  source_url text,
  delivered_to jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.leads enable row level security;

drop policy if exists "own leads" on public.leads;
create policy "own leads" on public.leads
  for all using (auth.uid() = user_id);

-- ============================================================
-- MEMORIA POR NICHO (compartida, conocimiento agregado)
-- ============================================================
create table if not exists public.niche_memory (
  id uuid primary key default gen_random_uuid(),
  niche_key text not null unique,
  business_type text not null,
  strategy jsonb,
  signal_patterns jsonb,
  total_generated int not null default 0,
  total_accepted int not null default 0,
  success_rate numeric not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.niche_memory enable row level security;
-- Lectura pública (todos pueden ver el conocimiento de su nicho)
drop policy if exists "niche memory read" on public.niche_memory;
create policy "niche memory read" on public.niche_memory
  for select using (true);
-- Solo service role escribe

-- ============================================================
-- KNOWLEDGE DOCS (documentos del usuario para su corpus)
-- ============================================================
create table if not exists public.knowledge_docs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  area_id uuid references public.areas(id) on delete set null,
  filename text not null,
  file_type text not null,
  file_size int,
  file_path text not null,
  ocr_status text not null default 'pending',
  ocr_text text,
  okf_content jsonb,
  created_at timestamptz not null default now()
);

alter table public.knowledge_docs enable row level security;

drop policy if exists "own knowledge docs" on public.knowledge_docs;
create policy "own knowledge docs" on public.knowledge_docs
  for all using (auth.uid() = user_id);

-- ============================================================
-- SUPABASE STORAGE BUCKET para documentos
-- ============================================================
-- Ejecutar en Supabase SQL Editor:
--   insert into storage.buckets (id, name, public) values ('documents', 'documents', false);
--
-- Luego crear política en Storage:
--   create policy "own documents" on storage.objects
--     for all using (auth.uid()::text = (storage.foldername(name))[1]);

-- ============================================================
-- CONVERSACIONES (chat multi-canal: WhatsApp + Telegram)
-- ============================================================
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  channel text not null,          -- 'whatsapp' | 'telegram'
  channel_id text not null,       -- phone number o telegram chat_id
  memory jsonb not null default '{}',  -- { giro, ciudad, nombre_negocio, web, stage }
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(channel, channel_id)
);

alter table public.conversations enable row level security;

drop policy if exists "own conversations" on public.conversations;
create policy "own conversations" on public.conversations
  for all using (auth.uid() = user_id);

-- service_role bypass (leadgen-agent usa service_role key)
drop policy if exists "service_role all conversations" on public.conversations;
create policy "service_role all conversations" on public.conversations
  for all using (true) with check (true);

-- ============================================================
-- MENSAJES (historial de conversaciones)
-- ============================================================
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role text not null,             -- 'user' | 'assistant'
  content text not null,
  created_at timestamptz not null default now()
);

alter table public.messages enable row level security;

drop policy if exists "own messages" on public.messages;
create policy "own messages" on public.messages
  for all using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and c.user_id = auth.uid()
    )
  );

-- service_role bypass (leadgen-agent usa service_role key)
drop policy if exists "service_role all messages" on public.messages;
create policy "service_role all messages" on public.messages
  for all using (true) with check (true);

-- Helper: agregar canal de entrega al array
create or replace function public.append_delivered(lead_id uuid, channel text)
returns void language sql security definer set search_path = public as $$
  update public.leads
  set delivered_to = delivered_to || jsonb_build_array(channel),
      updated_at = now()
  where id = lead_id;
$$;
