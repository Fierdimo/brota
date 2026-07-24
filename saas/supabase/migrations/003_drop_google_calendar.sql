-- ============================================================================
-- 003 — Eliminar la integración con Google Calendar
-- ============================================================================
--
-- El agendado pasa a vivir en la app: `agent_calendar_events` es la fuente de
-- verdad y el dueño ve su agenda en /agenda.
--
-- Por qué se sacó Google: exigía conectar una cuenta por OAuth, refrescar
-- tokens, pasar la verificación de Google para scopes sensibles, y el callback
-- usaba `state = userId` — predecible, o sea que quien conociera el id de un
-- usuario podía conectar SU calendario a la cuenta ajena. Todo eso para guardar
-- una cita que igual quedaba registrada en `agent_calendar_events`.
--
-- Las columnas `google_event_id` y `event_url` de `agent_calendar_events` NO se
-- borran: quedan nulas y son el lugar donde espejar hacia Google el día que
-- haga falta. Borrarlas y volver a agregarlas costaría más que dejarlas.
--
-- Idempotente.
-- ============================================================================

drop table if exists public.google_calendar_integrations cascade;

comment on column public.agent_calendar_events.google_event_id is
  'Reservado: hoy siempre null. Espacio para espejar la cita hacia Google si alguna vez se agrega esa integración.';

-- Verificación:
--   select count(*) from public.agent_calendar_events where is_test = false;
