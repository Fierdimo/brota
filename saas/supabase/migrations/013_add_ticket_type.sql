-- Add ticket_type to support_tickets
ALTER TABLE public.support_tickets
ADD COLUMN IF NOT EXISTS ticket_type text DEFAULT 'other';

-- Update existing tickets to have a default type
UPDATE public.support_tickets SET ticket_type = 'other' WHERE ticket_type IS NULL;
