-- `user_integrations` era único por (user_id, provider): un solo WhatsApp/Telegram por
-- usuario para TODOS sus agentes. Bug real y ya explotable hoy: si un dueño conecta
-- WhatsApp para Support y después "lo conecta" para LeadGen desde ChannelsTab, el
-- segundo POST pisa en silencio las credenciales de Support (mismo upsert,
-- onConflict "user_id,provider"), y el webhook de Meta solo tiene UNA URL con UN
-- agent_id fijo — la respuesta de un prospecto a LeadGen podía terminar en la
-- conversación de Support si compartían canal. Ver plan de LeadGen con contacto
-- saliente (necesita que cada agente pueda tener su propio número/bot).
--
-- No se usa un UNIQUE constraint plano en (user_id, provider, agent_id): en Postgres
-- dos filas con agent_id NULL no violan esa unicidad (NULL ≠ NULL), así que no evitaría
-- múltiples filas "compartidas". Se usan dos índices únicos parciales en su lugar. Ojo
-- al escribir: PostgREST/`.upsert({onConflict})` no soporta targetear un índice único
-- parcial (necesita un WHERE que el cliente no puede mandar) — el código de la app hace
-- SELECT-then-INSERT/UPDATE explícito en vez de confiar en ON CONFLICT para esta tabla;
-- estos índices quedan como red de seguridad a nivel DB contra escrituras directas o
-- carreras, no como mecanismo de upsert.

alter table public.user_integrations
  add column if not exists agent_id uuid references public.agents(id) on delete cascade;

alter table public.user_integrations drop constraint if exists user_integrations_user_id_provider_key;

create unique index if not exists user_integrations_shared_uniq
  on public.user_integrations(user_id, provider) where agent_id is null;
create unique index if not exists user_integrations_agent_uniq
  on public.user_integrations(user_id, provider, agent_id) where agent_id is not null;

create index if not exists idx_user_integrations_agent on public.user_integrations(agent_id);
