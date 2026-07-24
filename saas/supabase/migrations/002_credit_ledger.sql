-- ============================================================================
-- 002 — Ledger de consumo de créditos
-- ============================================================================
--
-- Con un pool compartido por todos los agentes, "¿quién se comió los tokens?"
-- tiene que ser respondible. Hasta ahora la única fuente era `agent_jobs`, y
-- solo registra los turnos del runtime: los otros cuatro lugares que descuentan
-- créditos no dejaban rastro.
--
--   lib/content-outputs.ts   video con proveedor externo (heygen/kling)
--   lib/queue/processTurn.ts envío por WhatsApp de plataforma
--   app/api/extract/route.ts extracción de leads
--   app/api/source/route.ts  extracción de leads
--
-- El de video es el peor de perder: un clip generativo puede costar más que un
-- mes entero de conversaciones. Un desglose armado desde `agent_jobs` habría
-- subreportado exactamente el gasto más caro, y sin que nada lo delatara.
--
-- Ahora escribe `deductCredits()`, que es el único camino por el que se
-- descuenta. Toda vía nueva de consumo queda registrada sin tener que acordarse.
--
-- Idempotente: se puede correr dos veces.
-- ============================================================================

create table if not exists public.credit_ledger (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,

  -- `on delete set null`, NO cascade: borrar un agente no puede borrar el
  -- historial de lo que gastó. Si lo borrara, el total de un mes ya cerrado
  -- cambiaría retroactivamente y no cuadraría con lo cobrado.
  agent_id   uuid references public.agents(id) on delete set null,

  -- Se guarda el nombre además del id: cuando el agente se borra, `agent_id`
  -- queda null y sin esto la línea diría "gastó 4.000 créditos" sin decir quién.
  agent_name text,

  operation  text,     -- llm_simple | search_web | whatsapp_send | video | ...
  credits    bigint not null,
  created_at timestamptz not null default now()
);

-- El panel consulta "lo de este usuario en este período": ése es el índice.
create index if not exists idx_credit_ledger_user_date
  on public.credit_ledger(user_id, created_at desc);

alter table public.credit_ledger enable row level security;

drop policy if exists "own credit ledger" on public.credit_ledger;
create policy "own credit ledger" on public.credit_ledger
  for select using (auth.uid() = user_id);

-- Los grants los hereda de `alter default privileges` del baseline, pero se
-- explicitan porque esta tabla se crea después de que eso corrió.
grant select, insert, update, delete on public.credit_ledger to authenticated;
grant all privileges on public.credit_ledger to service_role;

-- Verificación:
--   select agent_name, operation, sum(credits)
--   from public.credit_ledger group by 1, 2 order by 3 desc;
