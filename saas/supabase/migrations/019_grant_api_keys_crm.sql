-- Grants for agent_api_keys (service role needs access for API routes)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_api_keys TO service_role;

-- Grants for crm_integrations
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_integrations TO service_role;

-- Grants for crm_sync_logs
GRANT SELECT, INSERT ON public.crm_sync_logs TO service_role;
