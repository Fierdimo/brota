-- whatsapp_line_requests: tracks user requests for platform-provided WhatsApp lines
-- Super admin manually creates credentials in Meta and activates them

CREATE TABLE IF NOT EXISTS public.whatsapp_line_requests (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  agent_id              UUID REFERENCES public.agents(id) ON DELETE CASCADE,
  status                TEXT NOT NULL DEFAULT 'pending', -- pending, approved, rejected, active
  notes                 TEXT, -- admin notes
  phone_number          TEXT, -- phone number assigned (filled by admin)
  activated_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  updated_at            TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_whatsapp_line_requests_user ON public.whatsapp_line_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_line_requests_status ON public.whatsapp_line_requests(status);

-- RLS
ALTER TABLE public.whatsapp_line_requests ENABLE ROW LEVEL SECURITY;

-- Users can read their own requests
CREATE POLICY "Users read own whatsapp_line_requests"
  ON public.whatsapp_line_requests FOR SELECT
  USING (auth.uid() = user_id);

-- Users can create their own requests
CREATE POLICY "Users create own whatsapp_line_requests"
  ON public.whatsapp_line_requests FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Service role can do everything (admin)
CREATE POLICY "Service role all whatsapp_line_requests"
  ON public.whatsapp_line_requests FOR ALL
  USING (true)
  WITH CHECK (true);

-- Grants
GRANT SELECT, INSERT ON public.whatsapp_line_requests TO authenticated;
GRANT ALL ON public.whatsapp_line_requests TO service_role;

-- Add platform_whatsapp flag to user_integrations
-- This indicates the WhatsApp credentials were provided by the platform (not the user)
ALTER TABLE public.user_integrations ADD COLUMN IF NOT EXISTS platform_provided BOOLEAN DEFAULT FALSE;
