import { getAdmin } from "@/lib/admin";
import { getAgentPrompt, initAgentPrompt, renderTemplate, agentConfigToVars } from "@/lib/prompts";
import { incrementAgentUsage } from "@/lib/agents";
import { buildKnowledgeContext, injectIntoSystemPrompt, injectBriefIntoSystemPrompt } from "@/lib/knowledge/inject";
import { getBusiness, businessToVars, buildBusinessProfileBlock } from "@/lib/business";
import { deductCredits, getCreditBalance, CREDIT_COSTS } from "@/lib/subscriptions";
import {
  extractTicketState,
  buildTicketStateBlock,
  createTicketFromState,
  findOpenTicketForConversation,
  notifyOwnerOfTicket,
  shortTicketRef,
  IDLE_TICKET_STATE,
  type SupportTicket,
  type TicketType,
} from "@/lib/support-tickets";
import { getAgentCrmConfig, pushContactToCrm, pushTicketToCrm } from "@/lib/crm";
import { getAgentCalendarConfig, createCalendarEvent } from "@/lib/calendar";
import {
  extractCalendarState,
  buildCalendarStateBlock,
  findUpcomingEventForConversation,
  IDLE_CALENDAR_STATE,
} from "@/lib/calendar/intent";
import { callLLM, newUsage, totalTokens, usageCostCents, OVERLOADED_MESSAGE, type ChatMessage } from "@/lib/ai/llm";
import {
  getConversationHistory,
  stripTrailingUserMessage,
  channelContactOf,
  type Conversation,
} from "@/lib/conversations";
import {
  buildDraftInstructions,
  buildContentFormatInstructions,
  isPlatform,
  isContentFormat,
  type ApprovedDraftContext,
} from "@/lib/content-format";
import { buildOutreachInstructions } from "@/lib/leadgen-outreach";
import { extractLeadIntent, applyLeadIntent, buildLeadStateBlock } from "@/lib/leadgen-intent";
import { getLeadByConversationId } from "@/lib/leads";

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
  // kimi-k2.6: modelo de razonamiento (mismo que usa OCR). Se usa para generar las
  // composiciones HTML/CSS+GSAP de template_video/template_image. Precio alineado a los
  // otros kimi; solo afecta la precisión del costo de PRUEBAS (el cobro real va por
  // buckets de CREDIT_COSTS según tokens), no el cobro productivo.
  "kimi-k2.6": { input: 0.15, output: 0.15 },
};

// Generación de composición: el modelo escribe el HTML/CSS+GSAP de la pieza (salida larga,
// varios miles de tokens). Se usa moonshot-v1-32k (rápido, ~20s y HTML válido) en vez del
// moonshot-v1-8k del agente — 32k de contexto para el prompt largo + la salida grande.
// NO se usa kimi-k2.6: es un modelo de razonamiento lentísimo (~34s por 100 palabras → 2-3
// min por composición), inservible para esto. El tope de tokens alto es por el largo del HTML.
const COMPOSITION_MODEL = "moonshot-v1-32k";
const COMPOSITION_MAX_TOKENS = 8192;
const COMPOSITION_FORMATS = new Set(["template_video", "template_image"]);

/** Costo exacto en centavos (con decimales). El cobro de pruebas depende de esta precisión. */
function calculateCostCents(model: string, inputTokens: number, outputTokens: number): number {
  const costs = MODEL_COSTS[model] || MODEL_COSTS["moonshot-v1-8k"];
  return (inputTokens * costs.input + outputTokens * costs.output) / 1000;
}

/** Centavos enteros para `agent_jobs.cost_cents`. */
function calculateCost(model: string, inputTokens: number, outputTokens: number): number {
  return Math.ceil(calculateCostCents(model, inputTokens, outputTokens));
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

// ── Modo prueba: cobro a costo ───────────────────────────────
//
// Antes las pruebas eran gratis con un tope de 50/mes, que se quedaba corto enseguida.
// Ahora cobran créditos, pero al costo real del LLM y sin margen: la prueba no da
// ganancia, solo compensa el gasto. El saldo de créditos pasa a ser el único límite.
//
// Medido (moonshot-v1-8k, julio 2026): un turno de soporte son ~2.000-2.900 tokens entre
// la extracción de estado y la respuesta → 0,23¢ a 0,34¢ → 3 o 4 créditos.
// Un uso normal cobra llm_simple = 100 créditos (10¢), o sea ~40x el costo.

export const TEST_MAX_TOKENS = 2000;

/** 1 crédito = 0,1¢ (pack base: 10.000 créditos = $10). */
const CENTS_PER_CREDIT = 0.1;

/** Saldo mínimo para arrancar una prueba, antes de conocer el costo real. */
export const TEST_CREDIT_ESTIMATE = 5;

/** Créditos de una prueba: el costo real redondeado hacia arriba, sin margen. */
export function testCreditsForCost(costCents: number): number {
  return Math.max(1, Math.ceil(costCents / CENTS_PER_CREDIT));
}

export type RunAgentResult = {
  output: string;
  tokens: number;
  cost: number;
  creditsUsed: number;
  creditsRemaining: number;
  ticketCreated: boolean;
  ticketType?: TicketType;
  ticketRef?: string;
  eventCreated: boolean;
  /** Fila creada en agent_jobs para este turno — permite trazabilidad costo↔entregable
   * (ej. content_pieces.job_id) sin tener que adivinar por timestamp. */
  jobId: string;
};

export async function runAgent(
  agentId: string,
  userId: string,
  type: string,
  vars: Record<string, string>,
  userMessage?: string,
  options?: {
    isTest?: boolean;
    conversationId?: string;
    /** La fila de la conversación: su channel_id ya identifica al cliente. */
    conversation?: Conversation | null;
  }
): Promise<RunAgentResult> {
  const isTest = options?.isTest ?? false;

  // Tokens de TODAS las llamadas del turno (extracción de estado + respuesta).
  // Antes solo se contaba la respuesta y el resto del gasto quedaba sin registrar.
  const usage = newUsage();

  // 0. Verificar saldo. Las pruebas también consumen, pero a costo (ver testCreditsForCost).
  const estimatedCost = isTest ? TEST_CREDIT_ESTIMATE : CREDIT_COSTS.llm_simple;
  const balance = await getCreditBalance(userId);
  if (balance.remaining < estimatedCost) {
    throw new Error(
      isTest
        ? `Sin créditos para probar el agente "${type}". ` +
          `Usados: ${balance.used}/${balance.limit}. ` +
          `Cada prueba cuesta ~${TEST_CREDIT_ESTIMATE} créditos (el costo real del modelo).`
        : `Sin créditos suficientes para agente "${type}". ` +
          `Usados: ${balance.used}/${balance.limit}. ` +
          `Necesitás ~${estimatedCost} créditos. ` +
          `Actualizá tu plan para obtener más créditos.`
    );
  }

  // 1. Obtener prompt del agente (con sub-prompt)
  //
  // `createAgent` no crea el prompt: se inicializa perezosamente la primera vez
  // que hace falta. Antes cada llamador tenía que acordarse, y tres de cinco no
  // lo hacían — incluido `processTurn`, que es el que atiende los mensajes
  // reales de WhatsApp y Telegram. Un agente al que nunca le abriste la pestaña
  // Prompt tiraba "Agente sin prompt configurado" con el primer cliente que
  // escribía. Inicializarlo acá hace que el invariante valga para todos.
  let prompt = await getAgentPrompt(agentId);
  if (!prompt) {
    // Ruidoso a propósito: para un agente recién creado esto es normal, pero si
    // aparece sobre uno que ya venía funcionando significa que perdió su prompt
    // y acaba de volver al template por defecto — sigue respondiendo, pero sin
    // la personalización que el dueño le había puesto. Sin este log el reset es
    // invisible.
    console.warn(`[runtime] Agente ${agentId} (${type}) sin prompt: inicializando con el template por defecto`);
    prompt = await initAgentPrompt(agentId, type);
  }
  if (!prompt) throw new Error("Agente sin prompt configurado");

  // 2. Renderizar template con variables.
  //
  // Las del negocio van PRIMERO y las del llamador pisan: `{{business_name}}` y
  // compañía salen ahora de `businesses`, que es la única fuente. Antes cada
  // llamador las sacaba de `agent.config`, donde estaban duplicadas por agente
  // y se desincronizaban solas.
  const business = await getBusiness(userId);

  const { data: agentRow } = await getAdmin()
    .from("agents")
    .select("brief, config")
    .eq("id", agentId)
    .maybeSingle();
  const agentConfig = (agentRow?.config ?? {}) as Record<string, unknown>;

  /**
   * Precedencia: negocio → agente → llamador.
   *
   * El agente pisa al negocio porque no todos hablan igual: un agente de
   * Contenido para TikTok y uno de Soporte para PQR comparten el negocio pero
   * no el tono. Lo que el agente no define, lo hereda.
   *
   * Se descartan los vacíos del llamador: antes `/api/v1/agent` mandaba
   * `business_name: ""` leyéndolo de `agent.config`, donde ya no vive, y ese
   * string vacío PISABA el nombre real del negocio. El prompt salía con "Sos el
   * asistente de , un negocio de  en ".
   */
  const callerVars = Object.fromEntries(
    Object.entries(vars).filter(([, v]) => v !== "" && v != null)
  );
  const varsWithBusiness = {
    ...businessToVars(business),
    ...agentConfigToVars(agentConfig),
    ...callerVars,
  };
  let systemPrompt = renderTemplate(prompt.system_prompt, varsWithBusiness);

  // Perfil del negocio, antes que nada: es el marco de todo lo demás.
  const profileBlock = buildBusinessProfileBlock(business);
  if (profileBlock) systemPrompt = `${systemPrompt}\n\n${profileBlock}`;

  // Overrides por turno (los setea el bloque de Content para composición).
  let modelOverride: string | undefined;
  let maxTokensOverride: number | undefined;
  const userPrompt = userMessage || (prompt.user_prompt_template
    ? renderTemplate(prompt.user_prompt_template, varsWithBusiness)
    : "");

  // 2b. Conocimiento: el del negocio (que ven todos los agentes) más el de esta
  // campaña. Antes acá solo entraban los documentos propios del agente, así que
  // el menú y la lista de precios había que resubirlos a cada campaña nueva.
  const knowledgeContext = await buildKnowledgeContext(userId, { agentId });
  if (knowledgeContext) {
    systemPrompt = injectIntoSystemPrompt(systemPrompt, knowledgeContext);
  }

  // 2b1. El encargo de ESTA campaña, al final: es lo más específico que hay, así
  // que tiene que poder pisar tanto al perfil como al conocimiento general.
  if (agentRow?.brief) {
    systemPrompt = injectBriefIntoSystemPrompt(systemPrompt, agentRow.brief as string);
  }

  // 2b2. Content Agent: dos etapas del wizard, en código (no en el template guardado por
  // agente) — mismo motivo por el que los bloques de tickets/calendario de abajo se
  // inyectan acá y no viven en DEFAULT_PROMPTS: agent_prompts.system_prompt es una copia
  // por agente hecha al crearlo, así que esto funciona igual para agentes creados antes
  // o después de este cambio.
  //
  // Etapa 1 (libreto): platform-agnóstico, solo necesita el objetivo.
  // Etapa 2 (salida): platform/format específicos, con el libreto aprobado como contexto
  // si viene (content-outputs.ts siempre lo pasa; sin él el bloque queda igual que antes).
  //
  // Ninguna de las dos etapas pasa `userMessage` a runAgent (ver generateDraft/
  // generateOutput) — importante porque el bloque de calendario más abajo (2f) solo
  // chequea `if (userMessage)`, sin filtrar por `type`. Si algún día se le pasa un
  // userMessage armado en código a un turno de content, ese gate hay que revisarlo.
  if (type === "content" && vars.stage === "draft" && vars.objective) {
    systemPrompt = injectIntoSystemPrompt(systemPrompt, buildDraftInstructions(vars.objective));
  } else if (
    type === "content" && vars.stage === "output" &&
    vars.platform && isPlatform(vars.platform) && vars.format && isContentFormat(vars.format)
  ) {
    const draftContext: ApprovedDraftContext | undefined = vars.key_message
      ? {
          keyMessage: vars.key_message,
          talkingPoints: vars.talking_points ?? "",
          hashtags: vars.hashtags ?? "",
          cta: vars.cta ?? "",
        }
      : undefined;
    systemPrompt = injectIntoSystemPrompt(
      systemPrompt,
      buildContentFormatInstructions(vars.platform, vars.format, draftContext)
    );
    // template_video/template_image: el modelo escribe HTML/CSS+GSAP → subir a un modelo
    // de razonamiento con tope de tokens alto solo para este turno.
    if (COMPOSITION_FORMATS.has(vars.format)) {
      modelOverride = COMPOSITION_MODEL;
      maxTokensOverride = COMPOSITION_MAX_TOKENS;
    }
  }

  // 2b3. LeadGen: continuar la conversación de contacto saliente (ver
  // lib/leadgen-outreach.ts). No hay un vars.stage explícito como en Content — este
  // turno llega por el webhook genérico de WhatsApp (el mismo camino que Support), que
  // no sabe nada de leads. La única señal disponible es la conversación: si tiene un
  // lead asociado (getOrCreateConversation la creó así en /api/extract), es un turno de
  // outreach. Sin lead asociado, no se inyecta nada — un agente leadgen sin este bloque
  // simplemente no tiene instrucciones de conversación (no debería recibir mensajes por
  // otra vía, ya que no tiene capability de "conversar" fuera de este flujo).
  // El lead atado a la conversación de outreach. Se resuelve una vez y se
  // reusa: el bloque de instrucciones lo necesita ahora, y el de estado del
  // pipeline (2f2) más abajo también.
  let outreachLead: Awaited<ReturnType<typeof getLeadByConversationId>> = null;
  if (type === "leadgen" && options?.conversationId) {
    outreachLead = await getLeadByConversationId(options.conversationId);
    if (outreachLead) {
      // El negocio ya está cargado arriba: es el mismo para todos los agentes,
      // así que no hace falta ir a buscarlo por el lead como cuando cada agente
      // LeadGen tenía su propia `area` con una copia de estos datos.
      systemPrompt = injectIntoSystemPrompt(systemPrompt, buildOutreachInstructions({
        leadName: outreachLead.nombre,
        painPoints: outreachLead.pain_points ?? [],
        opportunityDetail: outreachLead.opportunity_detail,
        businessName: business?.name || "",
        businessDescription: business?.description || "",
      }));
    }
  }

  // 2c. Inyectar memoria de la conversación
  if (options?.conversationId) {
    const memCtx = await buildMemoryContext(agentId, options.conversationId);
    if (memCtx) {
      systemPrompt = injectIntoSystemPrompt(systemPrompt, memCtx);
    }
  }

  // 2d. Cargar el historial. Sin esto el modelo ve cada mensaje como el primero: no puede
  // seguir ningún flujo de varios turnos y colapsa todos los pasos en una sola respuesta.
  let history: ChatMessage[] = [];
  if (options?.conversationId) {
    history = stripTrailingUserMessage(
      await getConversationHistory(options.conversationId),
      userMessage
    );
  }

  // La conversación completa (con el mensaje actual) es lo que leen los extractores.
  const conversation: ChatMessage[] = userMessage
    ? [...history, { role: "user" as const, content: userMessage }]
    : history;

  // 2e. Estado del caso de soporte.
  // Orden deliberado: extraer → crear → responder. Si el ticket se crea acá, la respuesta
  // se genera sabiendo que existe; si no se creó, el agente tiene prohibido decir que sí.
  let ticketCreated = false;
  let ticketType: TicketType | undefined;
  let ticketRef: string | undefined;
  let ticket: SupportTicket | null = null;
  let ticketState = IDLE_TICKET_STATE;

  if (type === "support" && userMessage) {
    try {
      const existing = options?.conversationId
        ? await findOpenTicketForConversation(options.conversationId)
        : null;

      if (existing) {
        ticket = existing;
        ticketType = existing.ticket_type ?? undefined;
        ticketRef = shortTicketRef(existing.id);
      } else {
        ticketState = await extractTicketState(conversation, {
          channelContact: channelContactOf(options?.conversation ?? null),
          usage,
          brief: agentRow?.brief ?? null,
        });

        if (ticketState.readyToCreate) {
          ticket = await createTicketFromState({
            agentId,
            userId,
            conversationId: options?.conversationId ?? null,
            state: ticketState,
            conversation,
            isTest,
          });
          await notifyOwnerOfTicket(ticket);
          ticketCreated = true;
          ticketType = ticketState.ticketType;
          ticketRef = shortTicketRef(ticket.id);
        }
      }

      const block = buildTicketStateBlock(ticketState, ticket, { justCreated: ticketCreated });
      if (block) systemPrompt = injectIntoSystemPrompt(systemPrompt, block);
    } catch (e) {
      // El soporte tiene que seguir contestando aunque falle la capa de tickets.
      console.error("[runtime] Error en estado de ticket:", e);
    }
  }

  // 2f. Estado de la agenda (aplica a cualquier tipo de agente con calendario activo)
  let eventCreated = false;

  if (userMessage) {
    try {
      const calConfig = await getAgentCalendarConfig(agentId);
      if (calConfig?.enabled && calConfig.autoCreateEvents) {
        const existingEvent = options?.conversationId
          ? await findUpcomingEventForConversation(options.conversationId)
          : null;

        let created: { startsAt: string; simulated: boolean } | null = existingEvent
          ? { startsAt: existingEvent.starts_at, simulated: existingEvent.is_test }
          : null;
        /** Horario pedido pero ya ocupado. El agente tiene que ofrecer otro. */
        let ocupado: string | null = null;

        const calState = existingEvent ? null : await extractCalendarState(conversation, { usage });

        if (calState?.readyToCreate && calState.date) {
          const duration = calState.duration || calConfig.defaultDuration || 30;
          const endsAt = new Date(new Date(calState.date).getTime() + duration * 60 * 1000).toISOString();
          const summary = calState.summary || "Reunión";

          // Un solo camino: la agenda es nuestra, así que la prueba se marca
          // `is_test` y no ensucia la del dueño ni bloquea horarios reales.
          const res = await createCalendarEvent(
            userId,
            { summary, start: calState.date, end: endsAt, location: calState.location || undefined },
            agentId,
            {
              conversationId: options?.conversationId ?? null,
              isTest,
              defaultDuration: duration,
            }
          );

          if (res.success) {
            created = { startsAt: res.startsAt, simulated: isTest };
            eventCreated = true;
          } else if (res.conflict) {
            // El horario está tomado. Se le dice al agente para que ofrezca
            // otro, en vez de callar y dejar al cliente esperando una
            // confirmación que nunca va a llegar.
            ocupado = res.conflict.starts_at;
          } else {
            console.error("[runtime] No se pudo agendar:", res.error);
          }
        }

        const block = buildCalendarStateBlock(calState ?? { ...IDLE_CALENDAR_STATE }, created, ocupado);
        if (block) systemPrompt = injectIntoSystemPrompt(systemPrompt, block);
      }
    } catch (calError) {
      console.error("[runtime] Calendar state error:", calError);
    }
  }

  // 2f2. LeadGen: mover el prospecto en el pipeline según lo que dijo.
  // Mismo patrón que los tickets: se lee al PROSPECTO, no al texto del agente, y
  // la escritura la decide el código. Corre después del calendario a propósito:
  // si en este turno se agendó una cita, el estado "agendado" ya es coherente.
  if (type === "leadgen" && outreachLead && userMessage) {
    try {
      const intent = await extractLeadIntent(conversation, { usage });
      const applied = await applyLeadIntent(outreachLead, intent);
      const block = buildLeadStateBlock(applied);
      if (block) systemPrompt = injectIntoSystemPrompt(systemPrompt, block);
    } catch (e) {
      // Un fallo del pipeline no puede cortar la respuesta al prospecto.
      console.error("[runtime] Error en estado del lead:", e);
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
    const baseMaxTokens = maxTokensOverride ?? prompt.max_tokens;
    const maxTokens = isTest ? Math.min(baseMaxTokens, TEST_MAX_TOKENS) : baseMaxTokens;
    const response = await callLLM({
      model: modelOverride ?? prompt.model,
      system: systemPrompt,
      user: userPrompt,
      history,
      temperature: prompt.temperature,
      maxTokens,
      overloadFallback: OVERLOADED_MESSAGE,
      usage,
    });

    // 6. Costo del turno completo: extracción de intención/estado + respuesta.
    // Cada llamada se cobra al precio de su propio modelo (las extracciones corren en el
    // barato aunque el agente use uno caro), no todo al modelo del agente.
    const turnTokens = totalTokens(usage);
    const costCents = usageCostCents(usage, calculateCostCents);
    const cost = Math.ceil(costCents);

    // 7. Créditos: uso normal a tarifa de lista, prueba al costo real del modelo
    const creditsUsed = isTest
      ? testCreditsForCost(costCents)
      : turnTokens <= 2000
        ? CREDIT_COSTS.llm_simple
        : CREDIT_COSTS.llm_complex;

    // 8. Deducir créditos (también en prueba)
    const deduction = await deductCredits(userId, creditsUsed, {
      agentId,
      operation: isTest ? "test" : turnTokens <= 2000 ? "llm_simple" : "llm_complex",
    });
    const creditsRemaining = deduction.remaining;

    // 9. Actualizar job con resultados
    await getAdmin()
      .from("agent_jobs")
      .update({
        status: "completed",
        output: { text: response.text },
        tokens_used: turnTokens,
        cost_cents: cost,
        credit_cost: creditsUsed,
        completed_at: new Date().toISOString(),
      })
      .eq("id", job.id);

    // 10. Incrementar uso del agente (skip en test)
    if (!isTest) {
      await incrementAgentUsage(agentId);
    }

    // 11. CRM sync del ticket recién creado
    if (ticketCreated && ticket && !isTest) {
      try {
        const crmConfig = await getAgentCrmConfig(agentId);
        if (crmConfig?.enabled && crmConfig.syncTickets) {
          const contact = ticket.customer_contact ?? "";
          await pushTicketToCrm(userId, crmConfig.provider, {
            subject: `[${(ticket.ticket_type ?? "other").toUpperCase()}] ${(ticketState.problemSummary ?? "").slice(0, 100)}`,
            description: ticketState.problemSummary ?? ticket.customer_message,
            priority: ticket.ticket_type === "urgency" ? "high" : "medium",
            contactEmail: contact.includes("@") ? contact : undefined,
            contactPhone: contact.includes("@") ? undefined : contact || undefined,
          }, agentId);
        }
      } catch (crmError) {
        console.error("[runtime] CRM sync error (ticket):", crmError);
      }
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

    return {
      output: response.text,
      tokens: turnTokens,
      cost,
      creditsUsed,
      creditsRemaining,
      ticketCreated,
      ticketType,
      ticketRef,
      eventCreated,
      jobId: job.id,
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
