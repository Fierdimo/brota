import { getAdmin } from "@/lib/admin";
import { getAgentPrompt, renderTemplate } from "@/lib/prompts";
import { incrementAgentUsage } from "@/lib/agents";
import { buildKnowledgeContext, injectIntoSystemPrompt } from "@/lib/knowledge/inject";
import { deductCredits, getCreditBalance, CREDIT_COSTS, type OperationType } from "@/lib/subscriptions";
import { shouldEscalateToHuman, createEscalationTicket, notifyOwnerOfTicket } from "@/lib/support-tickets";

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
  options?: { isTest?: boolean; conversationId?: string }
): Promise<{ output: string; tokens: number; cost: number; creditsUsed: number; creditsRemaining: number }> {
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

    // 10. Detectar escalación a humano (solo para agente de soporte)
    let ticketCreated = false;
    if (type === "support" && !isTest && shouldEscalateToHuman(response.text)) {
      try {
        const ticket = await createEscalationTicket({
          agentId,
          userId,
          customerMessage: userMessage || "",
          agentResponse: response.text,
        });
        await notifyOwnerOfTicket(ticket);
        ticketCreated = true;
      } catch (ticketError) {
        console.error("[runtime] Error creando ticket de escalación:", ticketError);
      }
    }

    // 11. Incrementar uso del agente (skip en test)
    if (!isTest) {
      await incrementAgentUsage(agentId);
    }

    return {
      output: response.text,
      tokens: totalTokens,
      cost,
      creditsUsed,
      creditsRemaining,
      ticketCreated,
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

async function callLLM(
  model: string,
  systemPrompt: string,
  userPrompt: string,
  temperature: number,
  maxTokens?: number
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

  const res = await fetch("https://api.moonshot.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`LLM API error ${res.status}: ${err}`);
  }

  const data = await res.json();
  const choice = data.choices?.[0];
  if (!choice?.message?.content) throw new Error("Respuesta vacía del LLM");

  return {
    text: choice.message.content,
    inputTokens: data.usage?.prompt_tokens || 0,
    outputTokens: data.usage?.completion_tokens || 0,
  };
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
