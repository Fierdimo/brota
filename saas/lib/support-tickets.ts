import { getAdmin } from "@/lib/admin";

export type SupportTicket = {
  id: string;
  agent_id: string;
  user_id: string;
  customer_name: string | null;
  customer_contact: string | null;
  customer_message: string;
  agent_summary: string | null;
  conversation_history: Array<{ role: "user" | "assistant"; content: string }> | null;
  status: "pending" | "contacted" | "closed";
  notified_at: string | null;
  contacted_at: string | null;
  closed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

// ── Detectar si el agente quiere escalar a humano ────────────

const ESCALATION_PATTERNS = [
  // El agente indica que va a escalar/transferir
  /conect[ae]r?\s+con\s+un\s+humano/i,
  /hablar\s+con\s+un\s+humano/i,
  /hablar\s+con\s+alguien/i,
  /.transferir\s+con/i,
  /escalar\s+a/i,
  /te\s+paso\s+con/i,
  /te\s+conecto\s+con/i,
  /un\s+humano\s+puede\s+ayudarte/i,
  /alguien\s+de\s+nuestro\s+equipo/i,
  // El agente indica que va a crear/registrar un ticket
  /voy\s+a\s+crear\s+(un\s+)?ticket/i,
  /crear[eé]?\s+(un\s+)?ticket/i,
  /abrir[eé]?\s+(un\s+)?ticket/i,
  /registr[oa]r?\s+(tu\s+)?(queja|ticket|reclamo)/i,
  /he\s+registrado\s+(tu|su)/i,
  /he\s+tomado\s+nota/i,
  /ticket\s+registrado/i,
  /tu\s+ticket/i,
  /nuestro\s+equipo\s+se\s+pondr[áa]\s+en\s+contacto/i,
  // El agente reconoce que no puede resolver
  /no\s+tengo\s+(esa\s+)?información/i,
  /no\s+puedo\s+ayudarte?\s+con\s+esto/i,
  /no\s+soy\s+capaz\s+de/i,
  /necesitás\s+hablar\s+con/i,
];

export function shouldEscalateToHuman(response: string): boolean {
  return ESCALATION_PATTERNS.some((pattern) => pattern.test(response));
}

// ── Detectar intención del usuario de crear ticket ───────────

const TICKET_INTENT_PATTERNS = [
  // Quejas
  /queja/i,
  /reclamo/i,
  /denuncia/i,
  /no\s+estoy\s+satisfecho/i,
  /no\s+me\s+gusta/i,
  /muy\s+mal\s+servicio/i,
  /pésimo/i,
  /terrible/i,
  /horrible/i,
  /estafa/i,
  /robo/i,
  // Solicitar humano
  /hablar\s+con\s+un\s+humano/i,
  /hablar\s+con\s+alguien/i,
  /necesito\s+ayuda\s+humana/i,
  /soporte\s+humano/i,
  /atención\s+al\s+cliente/i,
  /servicio\s+al\s+cliente/i,
  // Crear ticket explícitamente
  /crear\s+ticket/i,
  /abrir\s+ticket/i,
  /generar\s+ticket/i,
  /necesito\s+un\s+ticket/i,
  /poner\s+un\s+ticket/i,
  /hacer\s+un\s+ticket/i,
  // Solicitar ayuda específica
  /ayuda\s+con\s+un\s+problema/i,
  /tengo\s+un\s+problema/i,
  /no\s+funciona/i,
  /está\s+roto/i,
  /no\s+me\s+deja/i,
  /error/i,
  /falla/i,
];

export function detectTicketIntent(userMessage: string): boolean {
  return TICKET_INTENT_PATTERNS.some((pattern) => pattern.test(userMessage));
}

// ── Extraer tipo de ticket del mensaje ───────────────────────

export type TicketType = "complaint" | "help_request" | "bug_report" | "other";

export function classifyTicketIntent(userMessage: string): TicketType {
  const lower = userMessage.toLowerCase();

  if (/queja|reclamo|denuncia|satisfecho|gusta|mal\s+servicio|pésimo|terrible|horrible|estafa|robo/i.test(lower)) {
    return "complaint";
  }
  if (/no\s+funciona|roto|no\s+me\s+deja|error|falla|bug/i.test(lower)) {
    return "bug_report";
  }
  if (/hablar\s+con|humano|ayuda\s+humana|soporte|atención|servicio/i.test(lower)) {
    return "help_request";
  }
  return "other";
}

// ── Generar respuesta de confirmación de ticket ──────────────

export function generateTicketConfirmation(
  ticketType: TicketType,
  customerMessage: string,
): string {
  const typeLabels: Record<TicketType, string> = {
    complaint: "queja/reclamo",
    help_request: "solicitud de ayuda",
    bug_report: "reporte de problema",
    other: "solicitud",
  };

  const label = typeLabels[ticketType];

  return `Hemos registrado tu ${label} correctamente. Nuestro equipo se pondrá en contacto contigo pronto para ayudarte. 

Mientras tanto, ¿hay algo más en lo que pueda asistirte?`;
}

// ── Crear ticket de escalación ───────────────────────────────

export async function createEscalationTicket(params: {
  agentId: string;
  userId: string;
  customerMessage: string;
  agentResponse: string;
  customerName?: string;
  customerContact?: string;
  conversationHistory?: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<SupportTicket> {
  const { agentId, userId, customerMessage, agentResponse, customerName, customerContact, conversationHistory } = params;

  // Generar resumen del problema con más contexto
  const historyContext = conversationHistory && conversationHistory.length > 0
    ? conversationHistory.map(m => `${m.role === "user" ? "Cliente" : "Agente"}: ${m.content}`).join("\n")
    : customerMessage;
  const summary = historyContext.substring(0, 1000);

  const { data, error } = await getAdmin()
    .from("support_tickets")
    .insert({
      agent_id: agentId,
      user_id: userId,
      customer_name: customerName || null,
      customer_contact: customerContact || null,
      customer_message: customerMessage,
      agent_summary: summary,
      conversation_history: conversationHistory || [],
      status: "pending",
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
  options?: { status?: string; limit?: number }
): Promise<SupportTicket[]> {
  let query = getAdmin()
    .from("support_tickets")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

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
  options?: { status?: string; limit?: number }
): Promise<SupportTicket[]> {
  let query = getAdmin()
    .from("support_tickets")
    .select("*")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false });

  if (options?.status) {
    query = query.eq("status", options.status);
  }

  if (options?.limit) {
    query = query.limit(options.limit);
  }

  const { data } = await query;
  return (data as SupportTicket[]) || [];
}

// ── Actualizar ticket ────────────────────────────────────────

export async function updateTicket(
  ticketId: string,
  updates: {
    status?: "pending" | "contacted" | "closed";
    notes?: string;
  }
): Promise<SupportTicket> {
  const updateData: Record<string, unknown> = { ...updates };

  if (updates.status === "contacted") {
    updateData.contacted_at = new Date().toISOString();
  } else if (updates.status === "closed") {
    updateData.closed_at = new Date().toISOString();
  }

  updateData.updated_at = new Date().toISOString();

  const { data, error } = await getAdmin()
    .from("support_tickets")
    .update(updateData)
    .eq("id", ticketId)
    .select()
    .single();

  if (error) throw error;
  return data as SupportTicket;
}

// ── Contar tickets pendientes ────────────────────────────────

export async function countPendingTickets(userId: string): Promise<number> {
  const { count } = await getAdmin()
    .from("support_tickets")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "pending");

  return count ?? 0;
}
