-- Permisos de API por tipo de agente.
--
-- Hasta ahora `agent_api_keys.permissions` solo conocía la superficie de chat
-- (`send_message` / `read_conversations`), que es la de `/api/v1/agent`. Un
-- agente de Contenido no atiende por ahí: su trabajo es generar libretos y
-- piezas, y eso vive en `/api/v1/content` con `generate_content` / `read_content`.
--
-- Las claves ya emitidas sobre agentes de contenido quedarían inservibles:
-- `/api/v1/agent` las rechaza por tipo y `/api/v1/content` por permisos. Se les
-- reescriben los permisos a los de su superficie real. No es una escalación:
-- `send_message` ya permitía correr el agente y gastar créditos del mismo dueño.
--
-- Idempotente: solo toca claves de agentes de contenido que todavía tengan
-- permisos de chat.

UPDATE public.agent_api_keys AS k
SET permissions = '["generate_content", "read_content"]'::jsonb
FROM public.agents AS a
WHERE a.id = k.agent_id
  AND a.type = 'content'
  AND NOT (k.permissions @> '["generate_content"]'::jsonb);

-- El default de la columna asumía chat para todos. Los tipos conversacionales
-- son mayoría, así que se mantiene, pero la API ya no confía en él: valida
-- contra el tipo del agente en `app/api/agent-api-keys/route.ts`.
COMMENT ON COLUMN public.agent_api_keys.permissions IS
  'Permisos de la clave. Conversacionales: send_message, read_conversations (/api/v1/agent). Contenido: generate_content, read_content (/api/v1/content). Se validan contra el tipo de agente al crear la clave.';
