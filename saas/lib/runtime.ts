import { getAdmin } from "@/lib/admin";
import { getAgentPrompt, renderTemplate } from "@/lib/prompts";
import { incrementAgentUsage } from "@/lib/agents";
import { buildKnowledgeContext, injectIntoSystemPrompt } from "@/lib/knowledge/inject";
import { deductCredits, getCreditBalance, CREDIT_COSTS, type OperationType } from "@/lib/subscriptions";
import {
  shouldEscalateToHuman,
  createEscalationTicket,
  notifyOwnerOfTicket,
  detectTicketIntent,
  classifyTicketIntent,
  generateTicketConfirmation,
  type TicketType,
} from "@/lib/support-tickets";
import { getAgentCrmConfig, pushContactToCrm, pushTicketToCrm } from "@/lib/crm";
import { getAgentCalendarConfig, createCalendarEvent } from "@/lib/calendar";

// ── Memoria por conversación ──────────────────────────────────

async function buildMemoryContext(agentId: string, conversationId: string): Promise<string | null> {
  const { data } = await getAdmin()
    .from("agent_memory")
    .select("category, key, value")
    .eq("agent_id", agentId)
    .or(`conversation_id.eq.${conversationId},conversation_id.is.null`)
    .order("category");

  if (!data || data.length === 0) return null;

  const lines = data.map((m: { category: string; key: string; value: Record<string, unknown> }) =>
    `- [${m.category}] ${m.key}: ${JSON.stringify(m.value)}`
  );

  return `## Memoria del agente\n${lines.join("\n")}`;
}

async function saveMemoryEntry(
  agentId: string,
  conversationId: string,
  category: string,
  key: string,
  value: Record<string, unknown>
): Promise<void> {
  await getAdmin()
    .from("agent_memory")
    .upsert(
      {
        agent_id: agentId,
        conversation_id: conversationId,
        category,
        key,
        value,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "agent_id,conversation_id,category,key" }
    );
}

export type AgentJob = {
  id: string;
  agent_id: string;
  user_id: string;
  type: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  status: "pending" | "running" | "completed" | "failed";
  error: string | null;
  tokens_used: number;
  cost_cents: number;
  created_at: string;
  completed_at: string | null;
};

// ── Costos por modelo (por 1k tokens, en centavos) ────────────

const MODEL_COSTS: Record<string, { input: number; output: number }> = {
  "moonshot-v1-8k": { input: 0.12, output: 0.12 },
  "moonshot-v1-32k": { input: 0.24, output: 0.24 },
  "moonshot-v1-128k": { input: 0.48, output: 0.48 },
  "kimi-latest": { input: 0.12, output: 0.12 },
};

function calculateCost(model: string, inputTokens: number, outputTokens: number): number {
  const costs = MODEL_COSTS[model] || MODEL_COSTS["moonshot-v1-8k"];
  return Math.ceil((inputTokens * costs.input + outputTokens * costs.output) / 1000);
}

// ── Crear job ─────────────────────────────────────────────────

export async function createJob(
  agentId: string,
  userId: string,
  type: string,
  input: Record<string, unknown>
): Promise<AgentJob> {
  const { data, error } = await getAdmin()
    .from("agent_jobs")
    .insert({
      agent_id: agentId,
      user_id: userId,
      type,
      input,
    })
    .select()
    .single();

  if (error) throw error;
  return data as AgentJob;
}

// ── Ejecutar agente ──────────────────────────────────────────

export const TEST_MONTHLY_LIMIT = 50;
export const TEST_MAX_TOKENS = 2000;

export async function runAgent(
  agentId: string,
  userId: string,
  type: string,
  vars: Record<string, string>,
  userMessage?: string,
  options?: { isTest?: boolean; conversationId?: string; userMessageCount?: number }
): Promise<{ output: string; tokens: number; cost: number; creditsUsed: number; creditsRemaining: number; ticketCreated: boolean; ticketType?: TicketType }> {
  const isTest = options?.isTest ?? false;

  // 0. Verificar créditos (skip en modo test, pero limitar tokens)
  if (!isTest) {
    const estimatedCost = CREDIT_COSTS.llm_simple;
    const balance = await getCreditBalance(userId, type);
    if (balance.remaining < estimatedCost) {
      throw new Error(
        `Sin créditos suficientes para agente "${type}". ` +
        `Usados: ${balance.used}/${balance.limit}. ` +
        `Necesitás ~${estimatedCost} créditos. ` +
        `Actualizá tu plan para obtener más créditos.`
      );
    }
  }

  // 0b. En modo test, verificar límite mensual de pruebas
  if (isTest) {
    const { count } = await getAdmin()
      .from("agent_jobs")
      .select("id", { count: "exact", head: true })
      .eq("agent_id", agentId)
      .eq("user_id", userId)
      .eq("type", "test");

    if ((count ?? 0) >= TEST_MONTHLY_LIMIT) {
      throw new Error(
        `Límite de pruebas alcanzado (${TEST_MONTHLY_LIMIT}/mes). ` +
        `Los usos normales del agente no tienen este límite.`
      );
    }
  }

  // 1. Obtener prompt del agente (con sub-prompt)
  const prompt = await getAgentPrompt(agentId);
  if (!prompt) throw new Error("Agente sin prompt configurado");

  // 2. Renderizar template con variables
  let systemPrompt = renderTemplate(prompt.system_prompt, vars);
  const userPrompt = userMessage || (prompt.user_prompt_template
    ? renderTemplate(prompt.user_prompt_template, vars)
    : "");

  // 2b. Inyectar knowledge context del agente
  const knowledgeContext = await buildKnowledgeContext(userId, { agentId });
  if (knowledgeContext) {
    systemPrompt = injectIntoSystemPrompt(systemPrompt, knowledgeContext);
  }

  // 2c. Inyectar memoria de la conversación
  if (options?.conversationId) {
    const memCtx = await buildMemoryContext(agentId, options.conversationId);
    if (memCtx) {
      systemPrompt = injectIntoSystemPrompt(systemPrompt, memCtx);
    }
  }

  // 3. Crear job
  const job = await createJob(agentId, userId, isTest ? "test" : type, {
    system_prompt: systemPrompt,
    user_prompt: userPrompt,
    vars,
  });

  // 4. Marcar como running
  await getAdmin()
    .from("agent_jobs")
    .update({ status: "running" })
    .eq("id", job.id);

  try {
    // 5. Llamada a LLM (limitar tokens en test)
    const maxTokens = isTest ? Math.min(prompt.max_tokens, TEST_MAX_TOKENS) : prompt.max_tokens;
    const response = await callLLM(prompt.model, systemPrompt, userPrompt, prompt.temperature, maxTokens);

    // 6. Calcular costo real en tokens
    const cost = calculateCost(prompt.model, response.inputTokens, response.outputTokens);

    // 7. Calcular créditos consumidos (skip en test)
    const totalTokens = response.inputTokens + response.outputTokens;
    const creditsUsed = isTest ? 0 : (totalTokens <= 2000
      ? CREDIT_COSTS.llm_simple
      : CREDIT_COSTS.llm_complex);

    // 8. Deducir créditos (skip en test)
    let creditsRemaining = 0;
    if (!isTest) {
      const deduction = await deductCredits(userId, creditsUsed, type);
      creditsRemaining = deduction.remaining;
    }

    // 9. Actualizar job con resultados
    await getAdmin()
      .from("agent_jobs")
      .update({
        status: "completed",
        output: { text: response.text },
        tokens_used: totalTokens,
        cost_cents: cost,
        credit_cost: creditsUsed,
        completed_at: new Date().toISOString(),
      })
      .eq("id", job.id);

    // 10. Detectar intención de ticket (solo para agente de soporte)
    let ticketCreated = false;
    let ticketType: TicketType | undefined;

    if (type === "support" && userMessage) {
      // SOLO crear ticket si el agente indica que va a escalar
      const escalationResult = await shouldEscalateToHuman(response.text);

      if (escalationResult.shouldEscalate) {
        try {
          // Obtener historial y conteo de mensajes
          let conversationHistory: Array<{ role: "user" | "assistant"; content: string }> = [];
          let userMessageCount = 0;

          if (isTest) {
            // En test: usar el conteo enviado desde el cliente
            userMessageCount = options?.userMessageCount ?? 0;
          } else if (options?.conversationId) {
            // En producción: contar desde la DB
            const { data: msgs } = await getAdmin()
              .from("messages")
              .select("role, content")
              .eq("conversation_id", options.conversationId)
              .order("created_at", { ascending: true });
            if (msgs) {
              conversationHistory = msgs.map((m: { role: string; content: string }) => ({
                role: m.role === "user" ? "user" as const : "assistant" as const,
                content: m.content,
              }));
              userMessageCount = msgs.filter((m: { role: string }) => m.role === "user").length;
            }
          }

          // REGLA ESTRICTA: Requerir al menos 3 mensajes del usuario antes de crear ticket
          // (1ro: describe problema, 2do: da más detalles, 3ro: confirma o da contacto)
          if (userMessageCount < 3) {
            // No crear ticket - aún no tenemos suficiente información
            ticketCreated = false;
            console.log(`[runtime] Ticket skipped: only ${userMessageCount} user messages (need 3+)`);
          } else {
            // Verificar que el agente realmente entendió el problema (no solo "tomé nota")
            const agentUnderstood = escalationResult.hasIdentifiedProblem;

            if (!agentUnderstood) {
              // El agente no entendió el problema, no crear ticket
              ticketCreated = false;
              console.log("[runtime] Ticket skipped: agent hasn't identified the problem");
            } else {
              // Verificar que tengamos info de contacto (nombre, email o teléfono) - OPCIONAL pero recomendado
              const allText = conversationHistory.map(m => m.content).join(" ") + " " + userMessage;
              const hasContactInfo =
                /[a-zA-Záéíóúñ]{3,}/.test(allText) || // nombre propio (3+ letras)
                /[\w.-]+@[\w.-]+\.\w+/.test(allText) || // email
                /[\d\s\-+()]{7,}/.test(allText); // teléfono (7+ dígitos)

              // Contacto es opcional, pero registramos si lo tenemos
              if (!hasContactInfo) {
                console.log("[runtime] Ticket will be created without contact info (optional)");
              }

              // Usar LLM para clasificar el tipo de ticket
              const ticketIntent = await detectTicketIntent(userMessage);
              ticketType = ticketIntent.ticketType || classifyTicketIntent(userMessage);

              const ticket = await createEscalationTicket({
                agentId,
                userId,
                customerMessage: userMessage,
                agentResponse: response.text,
                ticketType,
                conversationHistory: conversationHistory.length > 0 ? conversationHistory : undefined,
              });
              await notifyOwnerOfTicket(ticket);
              ticketCreated = true;
            }
          }

          // Si el agente no respondió con confirmación de ticket, agregarla
          if (ticketCreated && ticketType && !response.text.toLowerCase().includes("ticket") && !response.text.toLowerCase().includes("registrado")) {
            const confirmation = generateTicketConfirmation(ticketType, userMessage);
            response.text = `${confirmation}\n\n${response.text}`;
          }

          // CRM sync: push ticket to CRM if configured
          if (ticketCreated && ticketType) {
            try {
              const crmConfig = await getAgentCrmConfig(agentId);
              if (crmConfig?.enabled && crmConfig.syncTickets) {
                // Extract contact info from conversation
                const allText = conversationHistory.map(m => m.content).join(" ") + " " + userMessage;
                const emailMatch = allText.match(/[\w.-]+@[\w.-]+\.\w+/);
                const phoneMatch = allText.match(/[\d\s\-+()]{7,}/);

                await pushTicketToCrm(userId, crmConfig.provider, {
                  subject: `[${ticketType.toUpperCase()}] ${userMessage.slice(0, 100)}`,
                  description: userMessage,
                  priority: ticketType === "urgency" ? "high" : "medium",
                  contactEmail: emailMatch?.[0],
                  contactPhone: phoneMatch?.[0]?.replace(/\s/g, ""),
                }, agentId);
              }
            } catch (crmError) {
              console.error("[runtime] CRM sync error (ticket):", crmError);
            }
          }
        } catch (ticketError) {
          console.error("[runtime] Error creando ticket de escalación:", ticketError);
        }
      }
    }

    // 11. Incrementar uso del agente (skip en test)
    if (!isTest) {
      await incrementAgentUsage(agentId);
    }

    // 12. CRM sync para leadgen: si hay email/teléfono en el mensaje del usuario, push contact
    if (type === "leadgen" && userMessage) {
      try {
        const crmConfig = await getAgentCrmConfig(agentId);
        if (crmConfig?.enabled && crmConfig.syncLeads) {
          const emailMatch = userMessage.match(/[\w.-]+@[\w.-]+\.\w+/);
          const phoneMatch = userMessage.match(/[\d\s\-+()]{7,}/);

          if (emailMatch || phoneMatch) {
            await pushContactToCrm(userId, crmConfig.provider, {
              email: emailMatch?.[0],
              phone: phoneMatch?.[0]?.replace(/\s/g, ""),
              notes: userMessage.slice(0, 500),
              source: "AI LeadGen Agent",
            }, agentId);
          }
        }
      } catch (crmError) {
        console.error("[runtime] CRM sync error (lead):", crmError);
      }
    }

    // 13. Calendar sync: detectar intención de calendario con LLM
    if (userMessage) {
      try {
        const calConfig = await getAgentCalendarConfig(agentId);
        if (calConfig?.enabled && calConfig.autoCreateEvents) {
          const calIntent = await detectCalendarIntent(userMessage);

          if (calIntent.isEventRequest && calIntent.date) {
            const now = new Date();
            const eventDate = new Date(calIntent.date);

            // Solo crear evento si la fecha es en el futuro (mínimo 5 min)
            if (eventDate.getTime() > now.getTime() + 5 * 60 * 1000) {
              const endDate = new Date(eventDate.getTime() + (calIntent.duration || calConfig.defaultDuration || 30) * 60 * 1000);

              await createCalendarEvent(userId, {
                summary: calIntent.summary || "Reunión",
                description: calIntent.description || `Agendado automáticamente.\n\nMensaje: ${userMessage.slice(0, 300)}`,
                start: eventDate.toISOString(),
                end: endDate.toISOString(),
                attendees: calIntent.attendees || undefined,
                location: calIntent.location || undefined,
              }, agentId);
            }
          }
        }
      } catch (calError) {
        console.error("[runtime] Calendar sync error:", calError);
      }
    }

    return {
      output: response.text,
      tokens: totalTokens,
      cost,
      creditsUsed,
      creditsRemaining,
      ticketCreated,
      ticketType,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Error desconocido";

    await getAdmin()
      .from("agent_jobs")
      .update({
        status: "failed",
        error: errorMessage,
        completed_at: new Date().toISOString(),
      })
      .eq("id", job.id);

    throw error;
  }
}

// ── LLM call ─────────────────────────────────────────────────

const OVERLOADED_MESSAGE = "En este momento estamos experimentando alta demanda. Tu mensaje ha sido recibido y te responderemos en breve. ¡Gracias por tu paciencia!";

async function callLLM(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  temperature: number,
  maxTokens?: number,
  retries = 3,
): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const apiKey = process.env.MOONSHOT_API_KEY;
  if (!apiKey) throw new Error("MOONSHOT_API_KEY no configurada");

  const body: Record<string, unknown> = {
    model,
    temperature,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };
  if (maxTokens) body.max_tokens = maxTokens;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch("https://api.moonshot.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (res.ok) {
      const data = await res.json();
      const choice = data.choices?.[0];
      if (!choice?.message?.content) throw new Error("Respuesta vacía del LLM");

      return {
        text: choice.message.content,
        inputTokens: data.usage?.prompt_tokens || 0,
        outputTokens: data.usage?.completion_tokens || 0,
      };
    }

    // Si es 429 o 503, reintentar con backoff
    if ((res.status === 429 || res.status === 503) && attempt < retries) {
      const delay = Math.pow(2, attempt) * 1000;
      console.log(`[runtime] LLM ${res.status}, retry ${attempt + 1}/${retries} en ${delay}ms`);
      await new Promise((r) => setTimeout(r, delay));
      continue;
    }

    // Si agotó reintentos o es otro error, devolver mensaje amigable para 429/503
    if (res.status === 429 || res.status === 503) {
      console.error(`[runtime] LLM sobrecargado después de ${retries} reintentos`);
      return {
        text: OVERLOADED_MESSAGE,
        inputTokens: 0,
        outputTokens: 0,
      };
    }

    const err = await res.text();
    throw new Error(`LLM API error ${res.status}: ${err}`);
  }

  throw new Error("LLM API error desconocido");
}

// ── Detectar intención de calendario con LLM ───────────────

type CalendarIntent = {
  isEventRequest: boolean;
  date: string | null; // ISO string
  summary: string | null;
  description: string | null;
  duration: number | null; // minutes
  attendees: string[] | null;
  location: string | null;
};

const CALENDAR_INTENT_PROMPT = `Eres un analizador de intenciones. Analiza el mensaje del usuario y determina si quiere agendar un evento/reunión.

Si el usuario quiere agendar un evento, responde SOLO con un JSON válido (sin markdown, sin \`\`\`):
{
  "isEventRequest": true,
  "date": "YYYY-MM-DDTHH:MM:SS",
  "summary": "título del evento",
  "description": "descripción breve",
  "duration": 30,
  "attendees": [],
  "location": null
}

Si NO es un request de evento, responde:
{"isEventRequest": false}

REGLAS:
- "mañana" = día siguiente a hoy
- "pasado mañana" = 2 días después
- Días de la semana = próximo ese día
- Si no hay hora específica, usar 10:00
- duration = minutos (default 30)
- Si menciona personas como "con Juan", "invitar a María", agregar email si lo provee, si no, solo el nombre
- Si no hay fecha/hora clara, isEventRequest = false
- NO inventes fechas, solo usa lo que el usuario menciona explícitamente
- HOY es: `;

function buildCalendarPrompt(): string {
  const now = new Date();
  const options: Intl.DateTimeFormatOptions = {
    weekday: "long", year: "numeric", month: "long", day: "numeric",
    hour: "2-digit", minute: "2-digit", timeZoneName: "short",
  };
  const todayStr = now.toLocaleString("es-ES", options);
  return CALENDAR_INTENT_PROMPT + todayStr;
}

async function detectCalendarIntent(userMessage: string): Promise<CalendarIntent> {
  const defaultIntent: CalendarIntent = {
    isEventRequest: false,
    date: null,
    summary: null,
    description: null,
    duration: null,
    attendees: null,
    location: null,
  };

  try {
    const systemPrompt = buildCalendarPrompt();
    const response = await callLLM(
      "moonshot-v1-8k",
      systemPrompt,
      userMessage,
      0.1,
      300,
      1
    );

    // Parsear JSON de la respuesta
    const text = response.text.trim();
    // Remover markdown code blocks si existen
    const jsonStr = text.replace(/```json?\s*/g, "").replace(/```\s*/g, "").trim();
    const parsed = JSON.parse(jsonStr);

    if (!parsed.isEventRequest) {
      return defaultIntent;
    }

    return {
      isEventRequest: true,
      date: parsed.date || null,
      summary: parsed.summary || null,
      description: parsed.description || null,
      duration: parsed.duration || null,
      attendees: Array.isArray(parsed.attendees) ? parsed.attendees : null,
      location: parsed.location || null,
    };
  } catch (e) {
    console.error("[runtime] Calendar intent detection error:", e);
    return defaultIntent;
  }
}

// ── Obtener jobs de un agente ─────────────────────────────────

export async function getAgentJobs(
  agentId: string,
  limit = 20,
  offset = 0
): Promise<AgentJob[]> {
  const { data } = await getAdmin()
    .from("agent_jobs")
    .select("*")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  return (data as AgentJob[]) || [];
}

// ── Estadísticas de uso ──────────────────────────────────────

export async function getAgentUsageStats(agentId: string) {
  const { data } = await getAdmin()
    .from("agent_jobs")
    .select("tokens_used, cost_cents, created_at")
    .eq("agent_id", agentId)
    .eq("status", "completed");

  const jobs = (data || []) as { tokens_used: number; cost_cents: number; created_at: string }[];

  const now = new Date();
  const thisMonth = jobs.filter((j) => {
    const d = new Date(j.created_at);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });

  return {
    total_jobs: jobs.length,
    total_tokens: jobs.reduce((sum, j) => sum + j.tokens_used, 0),
    total_cost_cents: jobs.reduce((sum, j) => sum + j.cost_cents, 0),
    month_tokens: thisMonth.reduce((sum, j) => sum + j.tokens_used, 0),
    month_cost_cents: thisMonth.reduce((sum, j) => sum + j.cost_cents, 0),
    month_jobs: thisMonth.length,
  };
}
