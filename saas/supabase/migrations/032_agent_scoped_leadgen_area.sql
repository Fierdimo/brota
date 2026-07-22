-- Vincula cada agente LeadGen con su Área de negocio (agents.area_id ya existía en el
-- schema, pero nada lo usaba: crear un agente nunca creaba ni linkeaba una fila de
-- `areas`, así que la config de LeadGen vivía en una tabla aparte, sin relación con
-- `agents`, editable solo desde /settings — una página vieja, previa al sistema de
-- agentes, que listaba "todas las áreas del usuario" sin decir cuál correspondía a cuál
-- agente. Ahora LeadGen se configura inline en su propia página, igual que los otros 4
-- tipos (ver lib/area.ts: getAreaByAgentId/saveAreaForAgent).
--
-- Backfill: si un usuario ya tenía un agente LeadGen (area_id NULL) y al menos una Área
-- creada desde /settings, se linkea la más reciente — es la mejor aproximación posible
-- sin poder preguntarle a cada usuario cuál "es" la de su agente. Si no tenía ninguna,
-- queda NULL: el primer guardado desde la página del agente crea una Área nueva y la
-- linkea (ver saveAreaForAgent).

UPDATE public.agents a
SET area_id = (
  SELECT ar.id FROM public.areas ar
  WHERE ar.user_id = a.user_id
  ORDER BY ar.created_at DESC
  LIMIT 1
)
WHERE a.type = 'leadgen' AND a.area_id IS NULL;
