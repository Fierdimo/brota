-- Un modelo de cobro único: una suscripción por tipo de agente.
--
-- Antes había dos clases de producto: "planes base" (starter/growth/enterprise,
-- que desbloqueaban LeadGen) y "addons" (un agente cada uno). LeadGen además
-- llevaba su propia contabilidad en `accounts.usage_count/usage_limit`, con el
-- RPC `increment_usage`, mientras el resto de los agentes cobraba créditos en
-- `subscriptions.credits_used`. El dashboard mostraba los créditos, así que la
-- barra de LeadGen nunca se movía por más leads que extrajeras.
--
-- Ahora `subscriptions.plan` ES el tipo de agente y el único medidor son los
-- créditos. `subscriptions.type` queda siempre en 'addon' por compatibilidad con
-- las filas existentes; ya no distingue nada.

-- 1. Suscripciones de planes base → suscripción de LeadGen.
--    Idempotente: solo toca las que todavía son 'base'.
UPDATE public.subscriptions
SET type = 'addon',
    plan = 'leadgen',
    credits_limit = GREATEST(credits_limit, 100000)
WHERE type = 'base';

-- 2. El gate legacy de LeadGen ya no lo llama nadie (ver lib/account.ts).
DROP FUNCTION IF EXISTS public.increment_usage(uuid);

-- 3. Las columnas quedan por ahora: nada en la app las lee, pero borrarlas es
--    irreversible y conviene confirmar en producción antes. El comentario deja
--    dicho que están retiradas para que nadie vuelva a colgarse de ellas.
COMMENT ON COLUMN public.accounts.plan IS
  'RETIRADA (029): el modelo de planes base ya no existe. No leer ni escribir; queda solo por seguridad hasta confirmar que nada la usa.';
COMMENT ON COLUMN public.accounts.usage_count IS
  'RETIRADA (029): el consumo se mide en subscriptions.credits_used.';
COMMENT ON COLUMN public.accounts.usage_limit IS
  'RETIRADA (029): el cupo se mide en subscriptions.credits_limit.';

COMMENT ON COLUMN public.subscriptions.type IS
  'Siempre ''addon''. Se conserva por las filas ya escritas; el modelo ya no distingue base de addon.';
COMMENT ON COLUMN public.subscriptions.plan IS
  'Tipo de agente: leadgen | support | content | research | invoice.';
