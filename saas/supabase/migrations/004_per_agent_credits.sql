-- ============================================================
-- MIGRACIÓN: Créditos por agente/suscripción (no globales)
-- Cada addon/suscripción tiene su propio pool de créditos aislado.
-- Los créditos NO son transferibles entre agentes.
-- ============================================================

-- 1. Agregar créditos a subscriptions (cada sub tiene su pool)
-- ============================================================
alter table public.subscriptions
  add column if not exists credits_used bigint not null default 0,
  add column if not exists credits_limit bigint not null default 0;

-- 2. Migrar datos existentes: asignar credits_limit según el plan/addon
-- ============================================================
do $$
declare
  sub_record record;
  v_limit bigint;
begin
  for sub_record in
    select s.id, s.plan, s.type
    from public.subscriptions s
    where s.status in ('active', 'trialing')
  loop
    if sub_record.type = 'base' then
      case sub_record.plan
        when 'starter' then v_limit := 100000;
        when 'growth' then v_limit := 500000;
        when 'enterprise' then v_limit := 5000000;
        else v_limit := 0;
      end case;
    elsif sub_record.type = 'addon' then
      case sub_record.plan
        when 'support' then v_limit := 200000;
        when 'content' then v_limit := 50000;
        when 'research' then v_limit := 30000;
        when 'invoice' then v_limit := 100000;
        else v_limit := 0;
      end case;
    else
      v_limit := 0;
    end if;

    update public.subscriptions
    set credits_limit = v_limit
    where id = sub_record.id;
  end loop;
end $$;

-- 3. Limpiar columnas legacy de accounts (ya no se usan)
-- ============================================================
alter table public.accounts drop column if exists credits_used;
alter table public.accounts drop column if exists credits_limit;

-- 4. Index para búsquedas de créditos por suscripción
-- ============================================================
create index if not exists idx_subscriptions_user_type
  on public.subscriptions(user_id, type, status);

create index if not exists idx_subscriptions_user_plan
  on public.subscriptions(user_id, plan, status);
