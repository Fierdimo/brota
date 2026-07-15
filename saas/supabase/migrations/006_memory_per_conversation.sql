-- Agregar conversation_id a agent_memory para memoria por conversación
-- conversation_id NULL = memoria global del agente
-- conversation_id con valor = memoria de esa conversación específica

ALTER TABLE agent_memory
  ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES conversations(id) ON DELETE CASCADE;

-- Actualizar unique constraint para incluir conversation_id
ALTER TABLE agent_memory
  DROP CONSTRAINT IF EXISTS agent_memory_agent_id_category_key_key;

ALTER TABLE agent_memory
  ADD CONSTRAINT agent_memory_unique_per_conv
  UNIQUE (agent_id, conversation_id, category, key);

-- Índice para búsquedas por agente + conversación
CREATE INDEX IF NOT EXISTS idx_agent_memory_conv
  ON agent_memory (agent_id, conversation_id);
