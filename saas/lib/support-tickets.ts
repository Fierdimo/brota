import { getAdmin } from "@/lib/admin";

export type SupportTicket = {
  id: string;
  agent_id: string;
  user_id: string;
  customer_name: string | null;
  customer_contact: string | null;
  customer_message: string;
  agent_summary: string | null;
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
  /conect[ae]r?\s+con\s+un\s+humano/i,
  /hablar\s+con\s+un\s+humano/i,
  /hablar\s+con\s+alguien/i,
  /.transferir\s+con/i,
  /escalar\s+a/i,
  /no\s+tengo\s+(esa\s+)?información/i,
  /no\s+puedo\s+ayudarte?\s+con\s+esto/i,
  /no\s+soy\s+capaz\s+de/i,
  /necesitás\s+hablar\s+con/i,
  /te\s+paso\s+con/i,
  /te\s+conecto\s+con/i,
  /un\s+humano\s+puede\s+ayudarte/i,
  /alguien\s+de\s+nuestro\s+equipo/i,
];

export function shouldEscalateToHuman(response: string): boolean {
  return ESCALATION_PATTERNS.some((pattern) => pattern.test(response));
}

// ── Crear ticket de escalación ───────────────────────────────

export async function createEscalationTicket(params: {
  agentId: string;
  userId: string;
  customerMessage: string;
  agentResponse: string;
  customerName?: string;
  customerContact?: string;
}): Promise<SupportTicket> {
  const { agentId, userId, customerMessage, agentResponse, customerName, customerContact } = params;

  // Generar resumen del problema
  const summary = agentResponse.substring(0, 500);

  const { data, error } = await getAdmin()
    .from("support_tickets")
    .insert({
      agent_id: agentId,
      user_id: userId,
      customer_name: customerName || null,
      customer_contact: customerContact || null,
      customer_message: customerMessage,
      agent_summary: summary,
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
