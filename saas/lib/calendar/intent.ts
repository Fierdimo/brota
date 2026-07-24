import { getAdmin } from "@/lib/admin";
import { callLLM, parseJsonResponse, renderTranscript, type ChatMessage, type UsageAccumulator } from "@/lib/ai/llm";

// Mismo patrón que los tickets: el estado se deriva de la conversación completa y el
// evento se crea por decisión de código, antes de responder. La versión anterior miraba
// solo el último mensaje (así que "sí, mañana a las 3" no tenía contexto) y agendaba en
// silencio DESPUÉS de generar la respuesta: el agente podía preguntar "¿qué día te viene
// bien?" mientras el evento ya estaba en el calendario del dueño.

export type CalendarSlot = "purpose" | "datetime" | "confirmation";

export type CalendarCaseState = {
  wantsEvent: boolean;
  summary: string | null;
  /** ISO local, con día Y hora resueltos. Null si falta cualquiera de los dos. */
  date: string | null;
  duration: number | null;
  attendees: string[] | null;
  location: string | null;
  userConfirmed: boolean;
  missing: CalendarSlot[];
  readyToCreate: boolean;
};

/** Estado neutro: nadie quiere agendar nada. */
export const IDLE_CALENDAR_STATE: CalendarCaseState = {
  wantsEvent: false,
  summary: null,
  date: null,
  duration: null,
  attendees: null,
  location: null,
  userConfirmed: false,
  missing: [],
  readyToCreate: false,
};

const IDLE_STATE = IDLE_CALENDAR_STATE;

const CALENDAR_EXTRACTION_PROMPT = `Sos un extractor de datos. Analizás la conversación completa entre un CLIENTE y un AGENTE, y devolvés qué se sabe sobre una posible reunión/cita.

NO sos el agente. No respondés al cliente. Solo extraés hechos.

Devolvé SOLO un JSON válido (sin markdown, sin \`\`\`):
{
  "wantsEvent": true|false,
  "summary": "string o null",
  "date": "YYYY-MM-DDTHH:MM:SS o null",
  "duration": number o null,
  "attendees": ["email"] o null,
  "location": "string o null",
  "userConfirmed": true|false,
  "reason": "por qué decidiste esto, 1 frase"
}

REGLA MADRE: extraé SOLO lo que el cliente dijo literalmente. Si no está, es null o false. NO inventes fechas.

## wantsEvent
true si el cliente quiere agendar algo: reunión, cita, llamada, visita, demo.
Anunciar la intención ya cuenta: "quiero agendar una reunión" es true aunque no diga cuándo.

## date
Día Y hora, los dos. Si falta cualquiera de los dos, date = null.
- "mañana" → null (no dijo la hora)
- "la semana que viene" → null (ni día ni hora)
- "el martes" → null (falta hora)
- "mañana a las 3 de la tarde" → fecha de mañana a las 15:00
- "el martes 10am" → próximo martes a las 10:00
Resolvé relativo a HOY (abajo). "pasado mañana" = 2 días. Un día de la semana suelto = el próximo.
Si el cliente dice una hora sin am/pm, usá el sentido común del horario comercial (9-18).

## summary
De qué es la reunión, en pocas palabras. Si el cliente no dijo el motivo pero sí quiere agendar, null.

## userConfirmed
true SOLO si se dieron las dos cosas:
1. el agente propuso/repitió una fecha y hora concretas, Y
2. el cliente respondió que sí.
Si el agente todavía no confirmó una fecha exacta → false.
Si el cliente dio la fecha pero nadie se la confirmó de vuelta → false.

## attendees
Solo emails que el cliente haya escrito. Un nombre suelto sin email NO va acá.

## duration
Minutos, solo si el cliente lo dijo ("media hora", "una hora"). Si no, null.

HOY es: `;

function buildExtractionPrompt(): string {
  const now = new Date();
  const todayStr = now.toLocaleString("es-ES", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  return CALENDAR_EXTRACTION_PROMPT + todayStr;
}

type ExtractedCalendar = {
  wantsEvent?: boolean;
  summary?: string | null;
  date?: string | null;
  duration?: number | null;
  attendees?: unknown;
  location?: string | null;
  userConfirmed?: boolean;
  reason?: string;
};

function normalizeText(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!t || t.toLowerCase() === "null" || t.toLowerCase() === "none") return null;
  return t;
}

/** El modelo puede devolver una fecha con formato válido pero absurda; el reloj decide. */
function validFutureDate(raw: string | null): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getTime() <= Date.now() + 5 * 60 * 1000) return null;
  // Nada a más de un año: suele ser el modelo alucinando el año.
  if (d.getTime() > Date.now() + 365 * 24 * 60 * 60 * 1000) return null;
  return d.toISOString();
}

export async function extractCalendarState(
  conversation: ChatMessage[],
  opts?: { usage?: UsageAccumulator }
): Promise<CalendarCaseState> {
  if (conversation.length === 0) return IDLE_STATE;

  let extracted: ExtractedCalendar | null = null;
  try {
    const result = await callLLM({
      model: "moonshot-v1-8k",
      system: buildExtractionPrompt(),
      user: `Conversación:\n\n${renderTranscript(conversation)}`,
      temperature: 0.1,
      maxTokens: 400,
      retries: 1,
      usage: opts?.usage,
    });
    extracted = parseJsonResponse<ExtractedCalendar>(result.text);
  } catch (e) {
    console.error("[calendar] State extraction error:", e);
  }

  if (!extracted || extracted.wantsEvent !== true) return IDLE_STATE;

  const summary = normalizeText(extracted.summary);
  const date = validFutureDate(normalizeText(extracted.date));
  const userConfirmed = extracted.userConfirmed === true;

  const attendees = Array.isArray(extracted.attendees)
    ? (extracted.attendees.filter(
        (a): a is string => typeof a === "string" && /^[\w.+-]+@[\w.-]+\.\w+$/.test(a.trim())
      ) as string[])
    : [];

  const missing: CalendarSlot[] = [];
  if (!summary) missing.push("purpose");
  if (!date) missing.push("datetime");
  if (!userConfirmed) missing.push("confirmation");

  return {
    wantsEvent: true,
    summary,
    date,
    duration: typeof extracted.duration === "number" && extracted.duration > 0 ? extracted.duration : null,
    attendees: attendees.length > 0 ? attendees : null,
    location: normalizeText(extracted.location),
    userConfirmed,
    missing,
    readyToCreate: missing.length === 0,
  };
}

// ── Bloque de estado inyectado al prompt ─────────────────────

const SLOT_TASKS: Record<CalendarSlot, string> = {
  purpose: "Preguntá de qué se trata la reunión. Una sola pregunta, breve.",
  datetime:
    "Falta la fecha y/o la hora exactas. Pedí las dos juntas, o proponé 2 o 3 horarios concretos para que elija. No des por hecho ningún día ni hora.",
  confirmation:
    "Ya tenés motivo, día y hora. Repetí la fecha y hora completas y pedí confirmación explícita. Terminá con una pregunta de sí/no.",
};

export function formatEventDate(iso: string): string {
  return new Date(iso).toLocaleString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function buildCalendarStateBlock(
  state: CalendarCaseState,
  created?: { startsAt: string; simulated: boolean } | null,
  /** Horario pedido pero ya ocupado por otra cita. */
  ocupado?: string | null
): string | null {
  // Va antes que `created`: si el horario estaba tomado no se creó nada, y el
  // agente tiene que ofrecer otro en vez de quedarse callado. Sin este bloque,
  // el cliente se iba esperando una confirmación que nunca llegaba.
  if (ocupado) {
    return `## Estado de la agenda (generado por el sistema — el cliente NO ve este bloque)

✗ NO se agendó: ya hay otra cita a esa hora (${formatEventDate(ocupado)}).

### Tu tarea en ESTE mensaje
Decile que ese horario ya está tomado y ofrecele dos o tres alternativas
concretas cerca de lo que pidió. No confirmes nada: todavía no hay cita.`;
  }

  if (created) {
    return `## Estado de la agenda (generado por el sistema — el cliente NO ve este bloque)

✓ LA CITA YA ESTÁ AGENDADA para el ${formatEventDate(created.startsAt)}.${
      created.simulated ? "\n(Modo prueba: queda marcada como prueba y no ocupa un horario real. Respondé igual como si estuviera agendada.)" : ""
    }

### Tu tarea en ESTE mensaje
Confirmale al cliente que la reunión quedó agendada para el ${formatEventDate(created.startsAt)}. Breve y natural.`;
  }

  if (!state.wantsEvent) return null;

  const next = state.missing[0];
  if (!next) return null;

  const known = [
    `- Motivo: ${state.summary ? `✓ ${state.summary}` : "✗ no lo dijo"}`,
    `- Fecha y hora: ${state.date ? `✓ ${formatEventDate(state.date)}` : "✗ falta (o está incompleta: día sin hora no alcanza)"}`,
    `- Confirmación: ${state.userConfirmed ? "✓ confirmó" : "✗ todavía no confirmó"}`,
  ].join("\n");

  return `## Estado de la agenda (generado por el sistema — el cliente NO ve este bloque)

⚠️ NO HAY NINGÚN EVENTO agendado. El calendario no se tocó.

Lo que sabemos hasta ahora:
${known}

### Tu tarea en ESTE mensaje
${SLOT_TASKS[next]}

### Prohibido en ESTE mensaje
- Decir "ya lo agendé", "quedó reservado", "te mandé la invitación": sería MENTIRA, no hay evento.
- Inventar o dar por supuesta una fecha que el cliente no dijo.`;
}

// ── Registro de eventos creados por conversación ─────────────

export type AgentCalendarEvent = {
  id: string;
  conversation_id: string | null;
  google_event_id: string | null;
  event_url: string | null;
  summary: string;
  starts_at: string;
  is_test: boolean;
};

/** ¿Esta conversación ya agendó algo a futuro? Evita duplicar el evento en cada turno. */
export async function findUpcomingEventForConversation(
  conversationId: string
): Promise<AgentCalendarEvent | null> {
  const { data } = await getAdmin()
    .from("agent_calendar_events")
    .select("id, conversation_id, google_event_id, event_url, summary, starts_at, is_test")
    .eq("conversation_id", conversationId)
    .gte("starts_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as AgentCalendarEvent) ?? null;
}

export async function recordCalendarEvent(params: {
  conversationId: string | null;
  agentId: string;
  userId: string;
  googleEventId?: string;
  eventUrl?: string;
  summary: string;
  startsAt: string;
  endsAt?: string;
  isTest?: boolean;
}): Promise<void> {
  const { error } = await getAdmin().from("agent_calendar_events").insert({
    conversation_id: params.conversationId,
    agent_id: params.agentId,
    user_id: params.userId,
    google_event_id: params.googleEventId ?? null,
    event_url: params.eventUrl ?? null,
    summary: params.summary,
    starts_at: params.startsAt,
    ends_at: params.endsAt ?? null,
    is_test: params.isTest ?? false,
  });

  if (error) console.error("[calendar] Error registrando evento:", error);
}

export async function deleteTestEvents(agentId: string): Promise<void> {
  const { error } = await getAdmin()
    .from("agent_calendar_events")
    .delete()
    .eq("agent_id", agentId)
    .eq("is_test", true);

  if (error) console.error("[calendar] Error borrando eventos de prueba:", error);
}
