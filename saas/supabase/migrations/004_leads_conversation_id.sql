-- ============================================================================
-- 004 — leads.conversation_id (faltaba en el baseline)
-- ============================================================================
--
-- El baseline se llevó todos los campos de outreach de `leads` MENOS éste. Sin
-- él, `getLeadByConversationId` no encuentra nada y el runtime nunca reconoce
-- que un mensaje entrante es de un prospecto: el outreach de LeadGen no mueve el
-- pipeline ni inyecta sus instrucciones. La feature entera dependía de esta
-- columna, y estaba ausente en toda base creada desde el baseline.
--
-- Ya está incorporada al baseline (sección 9); esta migración es para las bases
-- creadas antes.
--
-- Idempotente.
-- ============================================================================

alter table public.leads
  add column if not exists conversation_id uuid references public.conversations(id) on delete set null;

create index if not exists idx_leads_conversation
  on public.leads(conversation_id) where conversation_id is not null;

-- Verificación:
--   select column_name from information_schema.columns
--   where table_name = 'leads' and column_name = 'conversation_id';
