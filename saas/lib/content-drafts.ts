import { getAdmin } from "@/lib/admin";
import { getAgentPrompt, initAgentPrompt, agentConfigToVars } from "@/lib/prompts";
import { runAgent } from "@/lib/runtime";
import { parseJsonResponse } from "@/lib/ai/llm";
import type { Agent } from "@/lib/agents";

export type ContentDraftStatus = "draft" | "approved";

export type ContentDraft = {
  id: string;
  agent_id: string;
  user_id: string;
  job_id: string | null;
  objective: string;
  key_message: string | null;
  talking_points: string[];
  hashtags: string[];
  cta: string | null;
  status: ContentDraftStatus;
  created_at: string;
  updated_at: string;
};

type ParsedDraft = { key_message?: string; talking_points?: string[]; hashtags?: string[]; cta?: string };

/** Nunca tira: si el LLM no devolvió el JSON esperado, degrada guardando el objetivo tal
 * cual como key_message en vez de perder la generación (el crédito ya se cobró vía runAgent). */
export function parseDraftOutput(
  raw: string,
  objective: string
): { key_message: string; talking_points: string[]; hashtags: string[]; cta: string | null } {
  const parsed = parseJsonResponse<ParsedDraft>(raw);
  if (parsed?.key_message && Array.isArray(parsed.talking_points) && parsed.talking_points.length > 0) {
    return {
      key_message: parsed.key_message,
      talking_points: parsed.talking_points,
      hashtags: parsed.hashtags ?? [],
      cta: parsed.cta || null,
    };
  }

  console.error("[content-drafts] LLM no devolvió el JSON esperado, guardando el objetivo tal cual:", raw.slice(0, 200));
  return { key_message: objective, talking_points: [], hashtags: [], cta: null };
}

export async function generateDraft(params: {
  agent: Agent;
  userId: string;
  objective: string;
}): Promise<{ draft: ContentDraft; tokens: number; cost: number; creditsUsed: number; creditsRemaining: number }> {
  const { agent, userId, objective } = params;

  if (!(await getAgentPrompt(agent.id))) {
    await initAgentPrompt(agent.id, agent.type);
  }

  const today = new Date().toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" });

  const vars: Record<string, string> = {
    business_name: "",
    business_type: "",
    city: "",
    ...agentConfigToVars(agent.config),
    stage: "draft",
    objective,
    // Alias: el user_prompt_template congelado por agente ("...tema: {{topic}}...")
    // sigue funcionando para agentes creados antes de este cambio sin tener que tocar
    // templates existentes — la instrucción real viaja por el system prompt inyectado.
    topic: objective,
    date: today,
  };

  const result = await runAgent(agent.id, userId, "content", vars);
  const parsed = parseDraftOutput(result.output, objective);

  const { data, error } = await getAdmin()
    .from("content_drafts")
    .insert({
      agent_id: agent.id,
      user_id: userId,
      job_id: result.jobId ?? null,
      objective,
      key_message: parsed.key_message,
      talking_points: parsed.talking_points,
      hashtags: parsed.hashtags,
      cta: parsed.cta,
      status: "draft",
    })
    .select()
    .single();

  if (error) throw error;

  return {
    draft: data as ContentDraft,
    tokens: result.tokens,
    cost: result.cost,
    creditsUsed: result.creditsUsed,
    creditsRemaining: result.creditsRemaining,
  };
}

// ── CRUD ──────────────────────────────────────────────────────

export async function getContentDraftsByAgent(
  agentId: string,
  options?: { status?: ContentDraftStatus; limit?: number }
): Promise<ContentDraft[]> {
  let query = getAdmin()
    .from("content_drafts")
    .select("*")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false });

  if (options?.status) query = query.eq("status", options.status);
  if (options?.limit) query = query.limit(options.limit);

  const { data } = await query;
  return (data as ContentDraft[]) || [];
}

export async function getContentDraftById(draftId: string, agentId: string, userId: string): Promise<ContentDraft | null> {
  const { data } = await getAdmin()
    .from("content_drafts")
    .select("*")
    .eq("id", draftId)
    .eq("agent_id", agentId)
    .eq("user_id", userId)
    .maybeSingle();

  return (data as ContentDraft) ?? null;
}

export async function updateContentDraft(
  draftId: string,
  agentId: string,
  userId: string,
  updates: Partial<Pick<ContentDraft, "key_message" | "talking_points" | "hashtags" | "cta" | "status">>
): Promise<ContentDraft> {
  const { data, error } = await getAdmin()
    .from("content_drafts")
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", draftId)
    .eq("agent_id", agentId)
    .eq("user_id", userId)
    .select()
    .single();

  if (error) throw error;
  return data as ContentDraft;
}

export async function deleteContentDraft(draftId: string, agentId: string, userId: string): Promise<void> {
  // ON DELETE CASCADE en content_outputs.draft_id se encarga de sus salidas.
  const { error } = await getAdmin()
    .from("content_drafts")
    .delete()
    .eq("id", draftId)
    .eq("agent_id", agentId)
    .eq("user_id", userId);

  if (error) throw error;
}
