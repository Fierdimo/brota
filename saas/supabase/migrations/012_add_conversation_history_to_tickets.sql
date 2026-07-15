-- Add conversation_history to support_tickets
ALTER TABLE public.support_tickets
ADD COLUMN IF NOT EXISTS conversation_history jsonb DEFAULT '[]'::jsonb;
