import { getAdmin } from "@/lib/admin";
import { callLLM, parseJsonResponse, renderTranscript, type ChatMessage, type UsageAccumulator } from "@/lib/ai/llm";

export type SupportTicket = {
  id: string;
  agent_id: string;
  user_id: string;
  conversation_id: string | null;
  customer_name: string | null;
  customer_contact: string | null;
  customer_message: string;
  agent_summary: string | null;
  ticket_type: TicketType | null;
  conversation_history: Array<{ role: "user" | "assistant"; content: string }> | null;
  status: "pending" | "contacted" | "closed";
  is_test: boolean;
  notified_at: string | null;
  contacted_at: string | null;
  closed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * `lead` no es un problema de un cliente: es un PROSPECTO calificado que quiere
 * hablar con alguien. Existe porque el mismo motor que atiende clientes sirve
 * para filtrar interesados, y sin un tipo propio esos casos entraban como
 * "urgency" o "complaint" — mezclados con reclamos reales en la misma bandeja,
 * donde el dueño los triaba como si algo estuviera roto.
 */
export type TicketType = "complaint" | "technical_support" | "information" | "special_request" | "urgency" | "feedback" | "lead" | "other";

// ── Estado del caso: slots extraídos de la conversación ──────
//
// El sistema anterior le preguntaba a un LLM si la RESPUESTA del agente sonaba a
// escalación. Eso invertía la causalidad: el agente decía "ya registré tu queja" y
// recién ahí se decidía si crear el ticket — y si faltaban datos, no se creaba, pero
// la promesa ya había salido. Acá el estado se deriva de lo que dijo el CLIENTE, antes
// de generar la respuesta, y la creación es una decisión de código, no de prosa.

/**
 * Datos que faltan para poder abrir el ticket. Se piden de a uno, en este orden.
 *
 * El contacto NO está acá a propósito: la conversación llega por un canal que ya
 * identifica al cliente (su teléfono de WhatsApp, su chat de Telegram), así que pedírselo
 * es redundante y molesto. Se deriva de `channelContactOf`, nunca se pregunta.
 */
export type TicketSlot = "problem" | "confirmation";

export type TicketCaseState = {
  needsTicket: boolean;
  ticketType: TicketType;
  /** El problema en una frase, escrito por el extractor. */
  problemSummary: string | null;
  /** Las palabras del propio cliente contando el problema, verbatim. */
  problemQuote: string | null;
  customerName: string | null;
  customerContact: string | null;
  userConfirmed: boolean;
  missing: TicketSlot[];
  readyToCreate: boolean;
};

/** Estado neutro: no hay caso que escalar. */
export const IDLE_TICKET_STATE: TicketCaseState = {
  needsTicket: false,
  ticketType: "other",
  problemSummary: null,
  problemQuote: null,
  customerName: null,
  customerContact: null,
  userConfirmed: false,
  missing: [],
  readyToCreate: false,
};

const IDLE_STATE = IDLE_TICKET_STATE;

const TICKET_EXTRACTION_PROMPT = `Sos un extractor de datos. Analizás la conversación completa entre un CLIENTE y un AGENTE de atención al cliente, y devolvés qué información hay disponible hasta ahora.

NO sos el agente. No respondés al cliente. Solo extraés hechos.

Devolvé SOLO un JSON válido (sin markdown, sin \`\`\`):
{
  "needsTicket": true|false,
  "ticketType": "complaint|technical_support|information|special_request|urgency|feedback|lead|other",
  "problemSummary": "string o null",
  "problemQuote": "string o null",
  "customerName": "string o null",
  "customerContact": "string o null",
  "userConfirmed": true|false,
  "reason": "por qué decidiste esto, 1 frase"
}

REGLA MADRE: extraé SOLO lo que el cliente dijo literalmente. Si no está en la conversación, es null o false. No completes, no infieras, no adivines.

## needsTicket
true si el cliente tiene un asunto que necesita seguimiento de una persona: una queja, algo que falla, un reembolso, un pedido sin resolver, o pidió hablar con un humano.
false si es una consulta que el agente puede responder solo (horarios, precios, cómo hacer algo).
Anunciar la intención YA cuenta como needsTicket=true: "quiero poner una queja" es true, aunque todavía no sepamos de qué.

## problemSummary
Qué pasó CONCRETAMENTE, en una frase.
⚠️ Anunciar que hay un problema NO es describir el problema. Si el cliente solo dijo que quiere quejarse pero no de qué, esto es null.
- "quiero poner una queja" → null
- "quiero hablar con soporte" → null
- "tengo un problema con mi cuenta" → null (no dice cuál)
- "estoy muy molesto" → null
- "mi pedido llegó roto y nadie me contesta hace 3 días" → "pedido entregado dañado, sin respuesta del equipo hace 3 días"
- "la app me cobró dos veces el plan de marzo" → "cobro duplicado del plan de marzo"

## problemQuote
Las palabras del propio CLIENTE contando el problema, COPIADAS TAL CUAL de la conversación.
No la reescribas, no la resumas, no la corrijas: copiá y pegá su frase.
Es lo que el dueño del negocio va a leer para entender el caso con las palabras del cliente.
- Si el cliente todavía no contó el problema → null.
- "sí, por favor" / "dale" → NO es la descripción del problema, no lo pongas acá.
- Si lo contó en varios mensajes, elegí el que mejor lo explica.

## customerName / customerContact
Solo si el CLIENTE los dio. Nunca los datos del negocio, del agente, ni ejemplos que el agente haya mencionado.
customerContact: email o teléfono, tal como lo escribió.

## userConfirmed
true SOLO si se dieron las dos cosas, en este orden:
1. el agente ofreció registrar el caso / pasarlo al equipo, Y
2. el cliente respondió que sí.
Si el agente nunca lo ofreció → false.
Si el agente lo ofreció y el cliente todavía no contestó → false.
Si el cliente pidió él mismo que lo escalen ("quiero que esto llegue a un supervisor") → true.

## ticketType
- complaint: queja, reclamo, insatisfacción con el servicio
- technical_support: algo no funciona (app, sistema, web)
- information: consulta que necesita respuesta humana
- special_request: reembolso, cambio, cancelación, factura
- urgency: problema urgente, time-sensitive
- feedback: sugerencia u opinión
- lead: NO es un cliente con un problema — es alguien interesado en contratar
  (pide precio, cotización, una demo, o pregunta si podés resolverle algo). Va
  acá aunque cuente una dificultad de su negocio: la dificultad es el motivo por
  el que quiere comprar, no un reclamo contra vos.
- other: no encaja en los anteriores`;

type ExtractedTicket = {
  needsTicket?: boolean;
  ticketType?: string;
  problemSummary?: string | null;
  problemQuote?: string | null;
  customerName?: string | null;
  customerContact?: string | null;
  userConfirmed?: boolean;
  reason?: string;
};

const TICKET_TYPES: TicketType[] = [
  "complaint", "technical_support", "information", "special_request", "urgency", "feedback", "lead", "other",
];

function normalizeText(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!t || t.toLowerCase() === "null" || t.toLowerCase() === "none") return null;
  return t;
}

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * La cita tiene que existir de verdad en lo que dijo el cliente.
 *
 * Le pedimos al modelo un verbatim, pero un verbatim es justo lo que un LLM parafrasea sin
 * querer — y esto termina en el ticket que lee el dueño, así que no se acepta a ciegas.
 * Si no aparece en ningún mensaje del cliente, se descarta y cae al fallback.
 */
function verifiedQuote(quote: string | null, conversation: ChatMessage[]): string | null {
  if (!quote) return null;
  const said = conversation.filter((m) => m.role === "user").map((m) => squash(m.content));
  return said.some((t) => t.includes(squash(quote))) ? quote : null;
}

/** El mensaje más largo del cliente: el que más chances tiene de contar el problema. */
function longestUserMessage(conversation: ChatMessage[]): string | null {
  const byLength = conversation
    .filter((m) => m.role === "user")
    .sort((a, b) => b.content.length - a.content.length);
  return byLength[0]?.content ?? null;
}

/**
 * Deriva el estado del caso a partir de la conversación completa.
 *
 * `channelContact` es el contacto que ya aporta el canal (el número de WhatsApp del
 * cliente, por ejemplo): si existe, no hace falta pedírselo.
 */
export async function extractTicketState(
  conversation: ChatMessage[],
  opts?: { channelContact?: string | null; usage?: UsageAccumulator; brief?: string | null }
): Promise<TicketCaseState> {
  if (conversation.length === 0) return IDLE_STATE;

  // El encargo del agente entra en la extracción, no solo en la respuesta.
  //
  // Sin esto el extractor asume siempre "cliente con un problema": un prospecto
  // que cuenta que pierde pedidos y necesita una solución salía clasificado como
  // `urgency`, indistinguible de un cliente cuyo servicio se cayó. El texto del
  // brief es lo único que sabe si esta conversación es un reclamo o una venta.
  const briefBlock = opts?.brief?.trim()
    ? `\n\n## Para qué existe este agente\n${opts.brief.trim()}\n\nUsalo para decidir QUÉ tipo de caso es. Si el agente está para captar interesados, alguien que cuenta una necesidad de su negocio es un \`lead\`, no una queja ni una urgencia contra nosotros.`
    : "";

  let extracted: ExtractedTicket | null = null;
  try {
    const result = await callLLM({
      model: "moonshot-v1-8k",
      system: TICKET_EXTRACTION_PROMPT + briefBlock,
      user: `Conversación:\n\n${renderTranscript(conversation)}`,
      temperature: 0.1,
      maxTokens: 400,
      retries: 1,
      usage: opts?.usage,
    });
    extracted = parseJsonResponse<ExtractedTicket>(result.text);
  } catch (e) {
    console.error("[support] Ticket state extraction error:", e);
  }

  // Sin extracción confiable no se abre nada: preferimos no-ticket antes que ticket basura.
  if (!extracted || extracted.needsTicket !== true) return IDLE_STATE;

  const rawType = normalizeText(extracted.ticketType);
  const ticketType: TicketType =
    rawType && (TICKET_TYPES as string[]).includes(rawType)
      ? (rawType as TicketType)
      : classifyTicketIntent(renderTranscript(conversation.filter((m) => m.role === "user")));

  const problemSummary = normalizeText(extracted.problemSummary);
  const problemQuote = verifiedQuote(normalizeText(extracted.problemQuote), conversation);
  const customerName = normalizeText(extracted.customerName);
  const customerContact = normalizeText(extracted.customerContact) ?? opts?.channelContact ?? null;
  const userConfirmed = extracted.userConfirmed === true;

  const missing: TicketSlot[] = [];
  if (!problemSummary) missing.push("problem");
  if (!userConfirmed) missing.push("confirmation");

  return {
    needsTicket: true,
    ticketType,
    problemSummary,
    problemQuote,
    customerName,
    customerContact,
    userConfirmed,
    missing,
    readyToCreate: missing.length === 0,
  };
}

// ── Bloque de estado inyectado al prompt del agente ──────────

const SLOT_TASKS: Record<TicketSlot, string> = {
  problem:
    "Preguntá QUÉ PASÓ concretamente. El cliente todavía no lo contó. Una sola pregunta, breve y empática. Ejemplo: \"Lamento el inconveniente. ¿Me contás qué fue lo que pasó?\"",
  confirmation:
    "Ya sabés qué pasó. Resumí el caso en una frase y preguntá si querés que lo registres para que el equipo le dé seguimiento. Terminá con una pregunta de sí/no.",
};

const SLOT_LABELS: Record<TicketSlot, string> = {
  problem: "Problema",
  confirmation: "Confirmación del cliente",
};

/**
 * Traduce el estado a instrucciones para el turno actual.
 *
 * La regla que importa: el agente solo puede decir que registró algo cuando `ticket`
 * viene con un ticket que ya existe en la base.
 */
export function buildTicketStateBlock(
  state: TicketCaseState,
  ticket?: SupportTicket | null,
  opts?: { justCreated?: boolean }
): string | null {
  // El caso ya tenía ticket de turnos anteriores: confirmarlo otra vez suena a robot.
  if (ticket && !opts?.justCreated) {
    const ref = shortTicketRef(ticket.id);
    return `## Estado del caso (generado por el sistema — el cliente NO ve este bloque)

✓ Esta conversación YA tiene el ticket #${ref} abierto (${TICKET_TYPE_LABELS[ticket.ticket_type ?? "other"]}): ${ticket.agent_summary || "sin resumen"}

### Tu tarea en ESTE mensaje
Seguí atendiendo al cliente con normalidad. NO vuelvas a anunciar que registraste el caso — ya se lo dijiste. Mencioná el número #${ref} solo si el cliente pregunta por el estado. Si trae información nueva sobre el mismo problema, agradecésela y decile que la sumás al caso.`;
  }

  if (ticket) {
    const ref = shortTicketRef(ticket.id);
    const contact = ticket.customer_contact || state.customerContact;
    // Solo se le nombra un email si el cliente lo dio él mismo. El contacto del canal
    // (un teléfono, un chat id) es para el dueño, no algo que se le recite al cliente.
    const email = [ticket.customer_contact, state.customerContact].find((c) => c?.includes("@"));

    return `## Estado del caso (generado por el sistema — el cliente NO ve este bloque)

✓ EL TICKET YA EXISTE. Número: #${ref} · Tipo: ${TICKET_TYPE_LABELS[ticket.ticket_type ?? "other"]}
Problema registrado: ${ticket.agent_summary || state.problemSummary}
Contacto registrado: ${contact ?? "el del canal por el que escribe"}

### Tu tarea en ESTE mensaje
Confirmale al cliente que su caso quedó registrado con el número #${ref} y que el equipo le va a responder ${email ? `a ${email}` : "por este mismo medio"}. Breve, cálido, sin repetir todo el historial. Ofrecé ayuda con algo más.`;
  }

  if (!state.needsTicket) return null;

  const next = state.missing[0];
  if (!next) return null;

  const identity = [state.customerName, state.customerContact].filter(Boolean).join(" · ");

  const known = [
    `- ${SLOT_LABELS.problem}: ${state.problemSummary ? `✓ ${state.problemSummary}` : "✗ el cliente todavía no contó qué pasó"}`,
    `- Contacto: ✓ ya lo tenemos por el canal${identity ? ` (${identity})` : ""} — NO hace falta pedirlo`,
    `- ${SLOT_LABELS.confirmation}: ${state.userConfirmed ? "✓ confirmó" : "✗ todavía no confirmó"}`,
  ].join("\n");

  return `## Estado del caso (generado por el sistema — el cliente NO ve este bloque)

⚠️ NO EXISTE NINGÚN TICKET para esta conversación. Todavía no se registró nada.

Lo que sabemos hasta ahora:
${known}

### Tu tarea en ESTE mensaje
${SLOT_TASKS[next]}

### Prohibido en ESTE mensaje
- Decir "tomé nota", "registré tu queja", "ya quedó cargado", "creé un ticket" o cualquier variante: sería MENTIRA, no existe ningún ticket todavía.
- Afirmar que el equipo se va a comunicar, en cualquier forma y aunque sea de pasada. Nadie fue notificado, no hay caso abierto, y el cliente se va a ir creyendo que su problema está en marcha. Incluye frases al pasar como "así nuestro equipo se comunica con usted" o "para que el equipo le responda".
- Pedir teléfono, email o datos de contacto. El cliente te está escribiendo por un canal que ya lo identifica: preguntarle cómo contactarlo lo hace sentir que no lo estás escuchando. Si él los ofrece, tomalos, pero nunca los pidas.
- Cerrar la conversación. Necesitás la respuesta del cliente para avanzar.`;
}

const TICKET_TYPE_LABELS: Record<TicketType, string> = {
  complaint: "queja/reclamo",
  technical_support: "soporte técnico",
  information: "información",
  special_request: "solicitud especial",
  urgency: "urgente",
  feedback: "feedback",
  lead: "prospecto",
  other: "otro",
};

export function shortTicketRef(ticketId: string): string {
  return ticketId.slice(0, 8);
}

export { TICKET_TYPE_LABELS };

// ── Clasificar tipo de ticket (fallback sin LLM) ─────────────

export function classifyTicketIntent(userMessage: string): TicketType {
  // Fallback synchronous por si se necesita en contexto sin LLM
  const lower = userMessage.toLowerCase();

  if (/urgente|urgencia|ya|rápido|esperando|hace\s+horas|inmediato|emergencia/i.test(lower)) {
    return "urgency";
  }
  if (/queja|reclamo|denuncia|satisfecho|gusta|mal\s+servicio|pésimo|terrible|horrible|estafa|robo|malo|muy\s+mal/i.test(lower)) {
    return "complaint";
  }
  if (/no\s+funciona|roto|no\s+me\s+deja|error|falla|bug|técnic|app\s+no|sistema\s+no|no\s+carga|no\s+abre|lento/i.test(lower)) {
    return "technical_support";
  }
  if (/sugerencia|sugerir|deberían|deberia|mejora|opinion|opinión|feedback|qué\s+opinas|recomendaci/i.test(lower)) {
    return "feedback";
  }
  if (/factura|cambio|modific|cancelar|suspender|reembolso|devoluci|cuenta|datos|información\s+personal/i.test(lower)) {
    return "special_request";
  }
  if (/información|info|pregunta|consulta|horario|dirección|teléfono|precio|costo|disponib/i.test(lower)) {
    return "information";
  }
  return "other";
}

// ── Crear ticket a partir del estado del caso ────────────────

/** ¿Esta conversación ya tiene un ticket abierto? Evita duplicar uno por turno. */
export async function findOpenTicketForConversation(
  conversationId: string
): Promise<SupportTicket | null> {
  const { data } = await getAdmin()
    .from("support_tickets")
    .select("*")
    .eq("conversation_id", conversationId)
    .neq("status", "closed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as SupportTicket) ?? null;
}

export async function createTicketFromState(params: {
  agentId: string;
  userId: string;
  conversationId: string | null;
  state: TicketCaseState;
  conversation: ChatMessage[];
  isTest?: boolean;
}): Promise<SupportTicket> {
  const { agentId, userId, conversationId, state, conversation, isTest } = params;

  // El ticket se crea en el turno en que el cliente CONFIRMA, así que su último mensaje
  // suele ser "sí, por favor": inútil para el dueño. Lo que va acá es dónde contó el
  // problema, con sus palabras.
  const customerMessage =
    state.problemQuote ?? longestUserMessage(conversation) ?? state.problemSummary ?? "";

  const { data, error } = await getAdmin()
    .from("support_tickets")
    .insert({
      agent_id: agentId,
      user_id: userId,
      conversation_id: conversationId,
      customer_name: state.customerName,
      customer_contact: state.customerContact,
      customer_message: customerMessage,
      // Antes acá iba el transcript crudo recortado a 1000 chars. Ahora es el problema real.
      agent_summary: state.problemSummary,
      ticket_type: state.ticketType,
      conversation_history: conversation,
      status: "pending",
      is_test: isTest ?? false,
    })
    .select()
    .single();

  if (error) throw error;
  return data as SupportTicket;
}

// ── Notificar al dueño del negocio ───────────────────────────

export async function notifyOwnerOfTicket(ticket: SupportTicket): Promise<void> {
  // Marcar como notificado
  await getAdmin()
    .from("support_tickets")
    .update({ notified_at: new Date().toISOString() })
    .eq("id", ticket.id);

  // TODO: Enviar email/WhatsApp al dueño
  // Por ahora solo loggeamos
  console.log(`[support] Nuevo ticket de escalación:`, {
    ticketId: ticket.id,
    agentId: ticket.agent_id,
    customer: ticket.customer_name || "Anónimo",
    message: ticket.customer_message.substring(0, 100),
  });
}

// ── Obtener tickets ──────────────────────────────────────────

export async function getTicketsByUser(
  userId: string,
  options?: { status?: string; limit?: number; includeTest?: boolean }
): Promise<SupportTicket[]> {
  let query = getAdmin()
    .from("support_tickets")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  // Los tickets del chat de prueba no ensucian la bandeja del dueño salvo que los pida.
  if (!options?.includeTest) {
    query = query.eq("is_test", false);
  }

  if (options?.status) {
    query = query.eq("status", options.status);
  }

  if (options?.limit) {
    query = query.limit(options.limit);
  }

  const { data } = await query;
  return (data as SupportTicket[]) || [];
}

export async function getTicketsByAgent(
  agentId: string,
  options?: { status?: string; limit?: number; includeTest?: boolean }
): Promise<SupportTicket[]> {
  let query = getAdmin()
    .from("support_tickets")
    .select("*")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false });

  if (!options?.includeTest) {
    query = query.eq("is_test", false);
  }

  if (options?.status) {
    query = query.eq("status", options.status);
  }

  if (options?.limit) {
    query = query.limit(options.limit);
  }

  const { data } = await query;
  return (data as SupportTicket[]) || [];
}

/** Limpieza del chat de prueba: los tickets de prueba se van con el historial. */
export async function deleteTestTickets(agentId: string): Promise<void> {
  const { error } = await getAdmin()
    .from("support_tickets")
    .delete()
    .eq("agent_id", agentId)
    .eq("is_test", true);

  if (error) console.error("[support] Error borrando tickets de prueba:", error);
}

// ── Actualizar ticket ────────────────────────────────────────

export async function updateTicket(
  ticketId: string,
  updates: {
    status?: "pending" | "contacted" | "closed";
    notes?: string;
  },
  /** Corre con service_role, así que el dueño se filtra en la query, no por RLS. */
  userId?: string
): Promise<SupportTicket> {
  const updateData: Record<string, unknown> = { ...updates };

  if (updates.status === "contacted") {
    updateData.contacted_at = new Date().toISOString();
  } else if (updates.status === "closed") {
    updateData.closed_at = new Date().toISOString();
  }

  updateData.updated_at = new Date().toISOString();

  let query = getAdmin()
    .from("support_tickets")
    .update(updateData)
    .eq("id", ticketId);

  if (userId) query = query.eq("user_id", userId);

  const { data, error } = await query.select().single();

  if (error) throw error;
  return data as SupportTicket;
}

// ── Contar tickets pendientes ────────────────────────────────

export async function countPendingTickets(userId: string): Promise<number> {
  const { count } = await getAdmin()
    .from("support_tickets")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "pending")
    .eq("is_test", false);

  return count ?? 0;
}
