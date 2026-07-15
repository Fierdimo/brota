-- ============================================================
-- MIGRACIÓN: Sistema de créditos
-- Ejecutar en Supabase → SQL Editor
-- ============================================================

-- 1. Agregar créditos a accounts
-- ============================================================
alter table public.accounts
  add column if not exists credits_used bigint not null default 0,
  add column if not exists credits_limit bigint not null default 0;

-- Resetear créditosUsage de los usuarios existentes
update public.accounts set credits_used = 0;

-- 2. Agregar credit_cost a agent_jobs (créditos consumidos por esta ejecución)
-- ============================================================
alter table public.agent_jobs
  add column if not exists credit_cost integer not null default 0;

-- 3. Tabla de historial de créditos (log mensual)
-- ============================================================
create table if not exists public.credit_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month text not null,            -- '2026-07'
  credits_used bigint not null default 0,
  credits_limit bigint not null default 0,
  breakdown jsonb not null default '{}',  -- { "leadgen": 5000, "support": 120000, ... }
  created_at timestamptz not null default now(),
  unique(user_id, month)
);

alter table public.credit_history enable row level security;

drop policy if exists "own credit history" on public.credit_history;
create policy "own credit history" on public.credit_history
  for all using (auth.uid() = user_id);

drop policy if exists "service_role all credit history" on public.credit_history;
create policy "service_role all credit history" on public.credit_history
  for all using (true) with check (true);

create index if not exists idx_credit_history_user_month
  on public.credit_history(user_id, month desc);
