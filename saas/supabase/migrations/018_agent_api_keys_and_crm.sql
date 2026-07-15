-- agent_api_keys: API keys for external integrations per agent
-- Allows external systems to send/receive messages via HTTP

CREATE TABLE IF NOT EXISTS public.agent_api_keys (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id      UUID REFERENCES public.agents(id) ON DELETE CASCADE NOT NULL,
  user_id       UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  name          TEXT NOT NULL DEFAULT 'Default API Key',
  api_key       TEXT NOT NULL UNIQUE,
  api_secret    TEXT NOT NULL,
  permissions   JSONB NOT NULL DEFAULT '["send_message", "read_conversations"]',
  rate_limit    INTEGER NOT NULL DEFAULT 100, -- requests per minute
  last_used_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  expires_at    TIMESTAMPTZ, -- optional expiration
  active        BOOLEAN DEFAULT TRUE
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_agent_api_keys_agent ON public.agent_api_keys(agent_id);
CREATE INDEX IF NOT EXISTS idx_agent_api_keys_key ON public.agent_api_keys(api_key);
CREATE INDEX IF NOT EXISTS idx_agent_api_keys_user ON public.agent_api_keys(user_id);

-- RLS
ALTER TABLE public.agent_api_keys ENABLE ROW LEVEL SECURITY;

-- Users can manage their own API keys
CREATE POLICY "Users manage own api_keys"
  ON public.agent_api_keys FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- crm_integrations: CRM connection configs per user
CREATE TABLE IF NOT EXISTS public.crm_integrations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  provider        TEXT NOT NULL, -- hubspot, pipedrive, salesforce, zoho
  access_token    TEXT NOT NULL,
  refresh_token   TEXT,
  expires_at      TIMESTAMPTZ,
  instance_url    TEXT, -- for Salesforce
  extra_config    JSONB DEFAULT '{}',
  status          TEXT NOT NULL DEFAULT 'active',
  last_sync_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_crm_integrations_user ON public.crm_integrations(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_crm_integrations_user_provider ON public.crm_integrations(user_id, provider);

-- RLS
ALTER TABLE public.crm_integrations ENABLE ROW LEVEL SECURITY;

-- Users can manage their own CRM integrations
CREATE POLICY "Users manage own crm_integrations"
  ON public.crm_integrations FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- crm_sync_logs: track sync operations
CREATE TABLE IF NOT EXISTS public.crm_sync_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  agent_id        UUID REFERENCES public.agents(id) ON DELETE CASCADE,
  crm_integration UUID REFERENCES public.crm_integrations(id) ON DELETE CASCADE NOT NULL,
  entity_type     TEXT NOT NULL, -- lead, contact, ticket, invoice
  entity_id       TEXT NOT NULL,
  direction       TEXT NOT NULL, -- push (to CRM), pull (from CRM)
  status          TEXT NOT NULL DEFAULT 'success', -- success, failed
  error_message   TEXT,
  crm_entity_id   TEXT, -- ID in CRM after sync
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_crm_sync_logs_user ON public.crm_sync_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_crm_sync_logs_agent ON public.crm_sync_logs(agent_id);
CREATE INDEX IF NOT EXISTS idx_crm_sync_logs_integration ON public.crm_sync_logs(crm_integration);

-- RLS
ALTER TABLE public.crm_sync_logs ENABLE ROW LEVEL SECURITY;

-- Users can read their own sync logs
CREATE POLICY "Users read own crm_sync_logs"
  ON public.crm_sync_logs FOR SELECT
  USING (auth.uid() = user_id);

-- Service role can insert sync logs
CREATE POLICY "Service role all crm_sync_logs"
  ON public.crm_sync_logs FOR ALL
  USING (true)
  WITH CHECK (true);
