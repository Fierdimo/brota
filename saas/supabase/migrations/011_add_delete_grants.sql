-- Add missing DELETE grants for service_role
GRANT DELETE ON public.knowledge_docs TO service_role;
GRANT DELETE ON public.agent_prompts TO service_role;
GRANT DELETE ON public.agent_memory TO service_role;
GRANT DELETE ON public.agent_jobs TO service_role;
GRANT DELETE ON public.agent_channels TO service_role;
GRANT DELETE ON public.user_integrations TO service_role;
GRANT DELETE ON public.conversations TO service_role;
