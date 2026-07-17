import { getAdmin } from "@/lib/admin";

export type SupportTicket = {
  id: string;
  agent_id: string;
  user_id: string;
  customer_name: string | null;
  customer_contact: string | null;
  customer_message: string;
  agent_summary: string | null;
  ticket_type: TicketType | null;
  conversation_history: Array<{ role: "user" | "assistant"; content: string }> | null;
  status: "pending" | "contacted" | "closed";
  notified_at: string | null;
  contacted_at: string | null;
  closed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type TicketType = "complaint" | "technical_support" | "information" | "special_request" | "urgency" | "feedback" | "other";

// ── LLM Call helper (imported from runtime to avoid circular deps) ──

const MOONSHOT_API_URL = "https://api.moonshot.ai/v1/chat/completions";

async function callLLMForIntent(
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  const apiKey = process.env.MOONSHOT_API_KEY;
  if (!apiKey) throw new Error("MOONSHOT_API_KEY no configurada");

  const res = await fetch(MOONSHOT_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "moonshot-v1-8k",
      temperature: 0.1,
      max_tokens: 300,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) throw new Error(`LLM error ${res.status}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}

// ── Detectar si el agente quiere escalar a humano (LLM) ─────

const ESCALATION_PROMPT = `Eres un analizador de intenciones. Analiza la RESPUESTA del agente de soporte y determina si REALMENTE debe crear un ticket/escalar a humano.

REGLAS ESTRICTAS - Responde true SOLO cuando TODAS se cumplan:
1. El agente ya identificó el problema con claridad (qué pasó)
2. El agente tiene información de contacto del cliente (nombre, email, o teléfono)
3. El problema NO es menor (no es simple información, no es pregunta común)
4. El agente indica explícitamente que va a crear ticket o pasar con humano

Responde SOLO con un JSON válido (sin markdown):
{
  "shouldEscalate": true/false,
  "reason": "breve explicación",
  "hasIdentifiedProblem": true/false,
  "hasContactInfo": true/false,
  "isMinorIssue": true/false
}

NO escalar cuando:
- El agente solo está preguntando más información
- El agente "tomó nota" pero no confirmó el problema
- Es un problema menor que el agente puede resolver
- No hay información de contacto del cliente
- El agente está confirmando recepción sin haber entendido el problema
- Es una pregunta general o consulta de información
- El usuario solo está expresando inconformidad leve

EJEMPLOS de NO escalar:
- "He tomado nota de tu mensaje" (no sabe qué pasó aún)
- "Entiendo tu frustración, ¿podrías darme más detalles?" (preguntando info)
- "Lamento los inconvenientes" (solo empatía, no acción)
- "Déjame revisar eso por ti" (investigando, no escalando)

EJEMPLOS de SÍ escalar:
- "Voy a crear un ticket con tu queja sobre [problema específico]"
- "Te voy a conectar con nuestro equipo de soporte técnico"
- "Hemos registrado tu reclamo #1234"
- "Nuestro equipo se pondrá en contacto contigo para resolver [problema identificado]"`;

export async function shouldEscalateToHuman(response: string): Promise<{ shouldEscalate: boolean; reason?: string; hasIdentifiedProblem?: boolean; hasContactInfo?: boolean; isMinorIssue?: boolean }> {
  try {
    const result = await callLLMForIntent(ESCALATION_PROMPT, response);
    const jsonStr = result.replace(/```json?\s*/g, "").replace(/```\s*/g, "").trim();
    const parsed = JSON.parse(jsonStr);

    // Doble verificación: solo escalar si el agente identificó el problema Y tiene contacto
    const shouldEscalate = parsed.shouldEscalate === true
      && parsed.hasIdentifiedProblem === true
      && parsed.isMinorIssue !== true;

    return {
      shouldEscalate,
      reason: parsed.reason,
      hasIdentifiedProblem: parsed.hasIdentifiedProblem,
      hasContactInfo: parsed.hasContactInfo,
      isMinorIssue: parsed.isMinorIssue,
    };
  } catch (e) {
    console.error("[support] Escalation detection error:", e);
    return { shouldEscalate: false }; // Safe default
  }
}

// ── Detectar intención del usuario de crear ticket (LLM) ─────

const TICKET_INTENT_PROMPT = `Eres un analizador de intenciones. Analiza el mensaje del usuario y determina si quiere crear un ticket de soporte/queja.

Responde SOLO con un JSON válido (sin markdown):
{
  "wantsTicket": true/false,
  "ticketType": "complaint|technical_support|information|special_request|urgency|feedback|other",
  "summary": "resumen breve del problema"
}

El usuario quiere ticket cuando:
- Expresa una queja o reclamo
- Reporta un problema técnico
- Pide hablar con soporte/humano
- Necesita ayuda con algo específico que no se resolvió
- Solicita acción específica (reembolso, cambio, etc.)

NO es ticket cuando:
- Es una pregunta general
- Solo quiere información
- Es una conversación casual
- El problema ya se resolvió

Tipos:
- complaint: queja, reclamo, insatisfacción
- technical_support: error, bug, algo no funciona
- information: pregunta, consulta
- special_request: solicitud específica (reembolso, cambio, cancelación)
- urgency: problema urgente, emergencia
- feedback: sugerencia, opinión
- other: otro`;

export async function detectTicketIntent(userMessage: string): Promise<{ wantsTicket: boolean; ticketType?: TicketType; summary?: string }> {
  try {
    const result = await callLLMForIntent(TICKET_INTENT_PROMPT, userMessage);
    const jsonStr = result.replace(/```json?\s*/g, "").replace(/```\s*/g, "").trim();
    const parsed = JSON.parse(jsonStr);

    return {
      wantsTicket: parsed.wantsTicket === true,
      ticketType: parsed.ticketType as TicketType | undefined,
      summary: parsed.summary || undefined,
    };
  } catch (e) {
    console.error("[support] Ticket intent detection error:", e);
    return { wantsTicket: false };
  }
}

// ── Clasificar tipo de ticket (ya no se usa directamente, integrado en detectTicketIntent) ──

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

// ── Generar respuesta de confirmación de ticket ──────────────

export function generateTicketConfirmation(
  ticketType: TicketType,
  customerMessage: string,
): string {
  const typeLabels: Record<TicketType, string> = {
    complaint: "queja/reclamo",
    technical_support: "problema técnico",
    information: "solicitud de información",
    special_request: "solicitud especial",
    urgency: "caso urgente",
    feedback: "sugerencia/feedback",
    other: "solicitud",
  };

  const confirmations: Record<TicketType, string> = {
    complaint: "Hemos registrado tu queja correctamente. Nuestro equipo la revisará y se pondrá en contacto contigo pronto.",
    technical_support: "Hemos registrado tu reporte técnico. Nuestro equipo de soporte técnico se pondrá en contacto contigo para ayudarte.",
    information: "Hemos registrado tu solicitud de información. Nuestro equipo te proporcionará la información que necesitas.",
    special_request: "Hemos registrado tu solicitud especial. Nuestro equipo la revisará y te contactará para confirmar los detalles.",
    urgency: "Hemos registrado tu caso como URGENTE. Nuestro equipo te contactará a la brevedad posible.",
    feedback: "¡Gracias por tu feedback! Hemos registrado tu sugerencia y la consideraremos para mejorar nuestro servicio.",
    other: "Hemos registrado tu solicitud correctamente. Nuestro equipo se pondrá en contacto contigo pronto.",
  };

  const label = typeLabels[ticketType];
  const confirmation = confirmations[ticketType];

  return `${confirmation}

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
  ticketType?: TicketType;
  conversationHistory?: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<SupportTicket> {
  const { agentId, userId, customerMessage, agentResponse, customerName, customerContact, ticketType, conversationHistory } = params;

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
      ticket_type: ticketType || "other",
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
