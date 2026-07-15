-- conversations: unique constraint should be per agent, not globally per channel+channel_id
-- This allows the same Telegram user to talk to multiple agents independently

-- Drop old constraint
ALTER TABLE public.conversations DROP CONSTRAINT IF EXISTS conversations_channel_channel_id_key;

-- Create correct constraint: one conversation per (agent, channel, channel_id)
ALTER TABLE public.conversations ADD CONSTRAINT conversations_agent_channel_channel_id_key 
  UNIQUE (agent_id, channel, channel_id);
