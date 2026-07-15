-- Grant service_role permissions on agent_prompts (faltaba en migración original)

GRANT SELECT, INSERT, UPDATE ON public.agent_prompts TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.agent_memory TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.agent_jobs TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.agent_channels TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.user_integrations TO service_role;
GRANT SELECT ON public.conversations TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.knowledge_docs TO service_role;
