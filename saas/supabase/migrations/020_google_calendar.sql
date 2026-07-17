-- google_calendar_integrations: Google Calendar connection per user
CREATE TABLE IF NOT EXISTS public.google_calendar_integrations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  google_user_id  TEXT NOT NULL,
  email           TEXT NOT NULL,
  access_token    TEXT NOT NULL,
  refresh_token   TEXT,
  token_expiry    TIMESTAMPTZ,
  calendar_id     TEXT DEFAULT 'primary',
  status          TEXT NOT NULL DEFAULT 'active',
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE UNIQUE INDEX IF NOT EXISTS idx_google_cal_user ON public.google_calendar_integrations(user_id);

-- RLS
ALTER TABLE public.google_calendar_integrations ENABLE ROW LEVEL SECURITY;

-- Users manage their own Google Calendar integration
CREATE POLICY "Users manage own google_calendar"
  ON public.google_calendar_integrations FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.google_calendar_integrations TO service_role;

-- Agent calendar config stored in agents.config JSON
-- Example: { "calendar": { "enabled": true, "autoCreateEvents": true, "defaultDuration": 30 } }
