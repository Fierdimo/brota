-- ============================================================
-- MIGRACIÓN: Limpiar suscripciones duplicadas
-- Cada usuario solo puede tener 1 suscripción activa por tipo+plan.
-- ============================================================

-- 1. Eliminar suscripciones duplicadas, manteniendo la más reciente
-- ============================================================
-- Para cada user_id + type + plan, quedarse solo con la más reciente
-- entre las que están activas/trialing.
WITH ranked AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY user_id, type, plan
      ORDER BY created_at DESC
    ) AS rn
  FROM public.subscriptions
  WHERE status IN ('active', 'trialing')
)
DELETE FROM public.subscriptions
WHERE id IN (
  SELECT id FROM ranked WHERE rn > 1
);

-- 2. Eliminar suscripciones canceled/inactive duplicadas (mantener solo la más reciente)
-- ============================================================
WITH ranked_all AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY user_id, type, plan
      ORDER BY
        CASE status
          WHEN 'active' THEN 1
          WHEN 'trialing' THEN 2
          WHEN 'past_due' THEN 3
          WHEN 'canceled' THEN 4
          ELSE 5
        END,
        created_at DESC
    ) AS rn
  FROM public.subscriptions
)
DELETE FROM public.subscriptions
WHERE id IN (
  SELECT id FROM ranked_all WHERE rn > 1
);

-- 3. Unique constraint para prevenir futuros duplicados
-- Solo 1 suscripción activa por user_id + type + plan
-- ============================================================
-- Crear índice único parcial (solo para status activo)
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscriptions_active_unique
  ON public.subscriptions(user_id, type, plan)
  WHERE status IN ('active', 'trialing', 'past_due');

-- 4. Asegurar que credits_limit esté seteado en todas las activas
-- ============================================================
DO $$
DECLARE
  sub_record record;
  v_limit bigint;
BEGIN
  FOR sub_record IN
    SELECT s.id, s.plan, s.type
    FROM public.subscriptions s
    WHERE s.status IN ('active', 'trialing')
      AND (s.credits_limit IS NULL OR s.credits_limit = 0)
  LOOP
    IF sub_record.type = 'base' THEN
      CASE sub_record.plan
        WHEN 'starter' THEN v_limit := 100000;
        WHEN 'growth' THEN v_limit := 500000;
        WHEN 'enterprise' THEN v_limit := 5000000;
        ELSE v_limit := 0;
      END CASE;
    ELSIF sub_record.type = 'addon' THEN
      CASE sub_record.plan
        WHEN 'support' THEN v_limit := 200000;
        WHEN 'content' THEN v_limit := 50000;
        WHEN 'research' THEN v_limit := 30000;
        WHEN 'invoice' THEN v_limit := 100000;
        ELSE v_limit := 0;
      END CASE;
    ELSE
      v_limit := 0;
    END IF;

    UPDATE public.subscriptions
    SET credits_limit = v_limit
    WHERE id = sub_record.id;
  END LOOP;
END $$;
