import { getAdmin } from "@/lib/admin";

/**
 * Agenda propia.
 *
 * Antes esto escribía en el Google Calendar del cliente vía OAuth. Se eliminó:
 * exigía conectar una cuenta, refrescar tokens, pasar la verificación de Google
 * y arrastraba una vulnerabilidad en el `state` del callback — todo para
 * guardar una cita que igual quedaba registrada en nuestra base.
 *
 * Ahora `agent_calendar_events` es la fuente de verdad y el dueño ve su agenda
 * dentro de la app. Las columnas `google_event_id` y `event_url` se conservan
 * vacías: si algún día hace falta espejar hacia Google, el lugar ya existe.
 */

export type CalendarEventConfig = {
  enabled: boolean;
  autoCreateEvents: boolean;
  /** Minutos, cuando el cliente no dice cuánto dura. */
  defaultDuration: number;
};

export type AgentCalendarEvent = {
  id: string;
  conversation_id: string | null;
  agent_id: string;
  user_id: string;
  summary: string;
  starts_at: string;
  ends_at: string | null;
  is_test: boolean;
  created_at: string;
};

export async function getAgentCalendarConfig(agentId: string): Promise<CalendarEventConfig | null> {
  const { data } = await getAdmin()
    .from("agents")
    .select("config")
    .eq("id", agentId)
    .maybeSingle();

  const calendar = (data?.config as Record<string, unknown> | undefined)?.calendar as
    | Record<string, unknown>
    | undefined;
  if (!calendar?.enabled) return null;

  return {
    enabled: true,
    autoCreateEvents: calendar.autoCreateEvents !== false,
    defaultDuration: (calendar.defaultDuration as number) || 30,
  };
}

export async function updateAgentCalendarConfig(
  agentId: string,
  calConfig: CalendarEventConfig
): Promise<void> {
  const { data } = await getAdmin().from("agents").select("config").eq("id", agentId).maybeSingle();
  await getAdmin()
    .from("agents")
    .update({
      config: { ...((data?.config as Record<string, unknown>) ?? {}), calendar: calConfig },
      updated_at: new Date().toISOString(),
    })
    .eq("id", agentId);
}

/**
 * ¿Hay otra cita pisando este horario?
 *
 * Esto es nuevo: con Google tampoco se chequeaba, así que el agente podía
 * agendar dos clientes a la misma hora y nadie se enteraba hasta que los dos
 * aparecían. Ahora que la agenda es nuestra, es nuestra responsabilidad.
 *
 * Las citas de prueba se ignoran: no ocupan tiempo real de nadie.
 */
export async function findConflict(
  userId: string,
  startsAt: string,
  endsAt: string
): Promise<AgentCalendarEvent | null> {
  const { data } = await getAdmin()
    .from("agent_calendar_events")
    .select("*")
    .eq("user_id", userId)
    .eq("is_test", false)
    // Se solapan si una empieza antes de que la otra termine, y viceversa.
    .lt("starts_at", endsAt)
    .gt("ends_at", startsAt)
    .limit(1);

  return (data?.[0] as AgentCalendarEvent) ?? null;
}

/**
 * Registra la cita en la agenda del negocio.
 *
 * Devuelve el conflicto en vez de tirar cuando el horario está ocupado: el
 * runtime necesita poder decirle al cliente "ese horario no está libre" y seguir
 * la conversación, no cortarla con un error.
 */
export async function createCalendarEvent(
  userId: string,
  event: {
    summary: string;
    description?: string;
    start: string;
    end?: string;
    attendees?: string[];
    location?: string;
  },
  agentId: string,
  opts?: { conversationId?: string | null; isTest?: boolean; defaultDuration?: number }
): Promise<
  | { success: true; eventId: string; startsAt: string; endsAt: string }
  | { success: false; error: string; conflict?: AgentCalendarEvent }
> {
  const start = new Date(event.start);
  if (Number.isNaN(start.getTime())) return { success: false, error: "Fecha inválida" };

  const minutos = opts?.defaultDuration ?? 30;
  const end = event.end ? new Date(event.end) : new Date(start.getTime() + minutos * 60_000);

  const isTest = opts?.isTest ?? false;
  if (!isTest) {
    const conflicto = await findConflict(userId, start.toISOString(), end.toISOString());
    if (conflicto) {
      return { success: false, error: "Ya hay una cita en ese horario", conflict: conflicto };
    }
  }

  const { data, error } = await getAdmin()
    .from("agent_calendar_events")
    .insert({
      conversation_id: opts?.conversationId ?? null,
      agent_id: agentId,
      user_id: userId,
      summary: event.summary,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      is_test: isTest,
    })
    .select()
    .single();

  if (error) return { success: false, error: error.message };

  return {
    success: true,
    eventId: data.id as string,
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
  };
}

/** Citas del negocio en un rango. Las de prueba se excluyen por defecto. */
export async function listCalendarEvents(
  userId: string,
  opts?: { from?: string; to?: string; agentId?: string; includeTests?: boolean }
): Promise<AgentCalendarEvent[]> {
  let q = getAdmin()
    .from("agent_calendar_events")
    .select("*")
    .eq("user_id", userId)
    .order("starts_at", { ascending: true });

  if (!opts?.includeTests) q = q.eq("is_test", false);
  if (opts?.from) q = q.gte("starts_at", opts.from);
  if (opts?.to) q = q.lte("starts_at", opts.to);
  if (opts?.agentId) q = q.eq("agent_id", opts.agentId);

  const { data, error } = await q;
  if (error) throw new Error(`No se pudieron cargar las citas: ${error.message}`);
  return (data as AgentCalendarEvent[]) ?? [];
}

export async function deleteCalendarEvent(eventId: string, userId: string): Promise<void> {
  const { error } = await getAdmin()
    .from("agent_calendar_events")
    .delete()
    .eq("id", eventId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}
