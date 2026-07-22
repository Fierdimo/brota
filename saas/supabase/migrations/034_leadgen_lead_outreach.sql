-- Contacto saliente automático a prospectos (ver plan de LeadGen con outreach).
--
-- `pipeline_state` (nuevo/contactado/agendado/...) es el CRM manual del dueño y queda
-- intacto; `contact_status` es un campo técnico aparte: qué hizo el AGENTE, no lo que el
-- dueño anotó a mano. Mezclarlos haría que el código pisara una anotación manual del
-- dueño cada vez que intenta un envío.
--
-- `first_message` y `contact_link` viven en `leads` porque son por-lead (el mensaje y el
-- canal que se detectó/generó para ESE prospecto puntual). `whatsapp_template_name`/
-- `_lang` viven en `areas` porque son config del agente (una plantilla aprobada por
-- Meta, no una por lead).

alter table public.leads
  add column if not exists first_message text,
  add column if not exists contact_link jsonb,
  add column if not exists contact_status text not null default 'no_contactado',
  add column if not exists contact_sent_at timestamptz,
  add column if not exists contact_error text,
  add column if not exists conversation_id uuid references public.conversations(id) on delete set null;

alter table public.leads drop constraint if exists leads_contact_status_check;
alter table public.leads add constraint leads_contact_status_check
  check (contact_status in ('no_contactado', 'pendiente_plantilla', 'enviado', 'fallido', 'respondido'));

create index if not exists idx_leads_conversation on public.leads(conversation_id);
create index if not exists idx_leads_contact_status on public.leads(contact_status);

alter table public.areas
  add column if not exists whatsapp_template_name text,
  add column if not exists whatsapp_template_lang text not null default 'es';
