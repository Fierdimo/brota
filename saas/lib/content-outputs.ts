import { getAdmin } from "@/lib/admin";
import { getAgentPrompt, initAgentPrompt, agentConfigToVars } from "@/lib/prompts";
import { runAgent } from "@/lib/runtime";
import { parseJsonResponse } from "@/lib/ai/llm";
import { getCreditBalance, deductCredits } from "@/lib/subscriptions";
import type { Agent } from "@/lib/agents";
import { formatsForPlatform, isFormatValidForPlatform, type Platform, type ContentFormat } from "@/lib/content-format";
import { getVideoProvider, type VideoProviderKey } from "@/lib/video-providers";
import { getContentDraftById } from "@/lib/content-drafts";

export type ScriptScene = { number: number; visual: string; dialogue: string; on_screen_text: string };
export type ScriptContent = { hook: string; scenes: ScriptScene[] };
export type ContentOutputStatus = "draft" | "generating" | "published" | "failed";

export type ContentOutput = {
  id: string;
  draft_id: string;
  agent_id: string;
  user_id: string;
  job_id: string | null;
  platform: Platform;
  format: ContentFormat;
  body: string;
  script_scenes: ScriptContent | null;
  caption: string | null;
  hashtags: string[];
  video_provider: VideoProviderKey | null;
  provider_job_id: string | null;
  video_url: string | null;
  video_duration_s: number | null;
  video_credits_cost: number | null;
  video_error: string | null;
  scheduled_for: string | null;
  status: ContentOutputStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

const DEFAULT_VIDEO_DURATION_S = 30;
const VIDEO_CONTENT_BUCKET = "content-videos";

// ── Parseo de la salida del LLM a columnas de la tabla ─────────

type ParsedPost = { body?: string; hashtags?: string[] };
type ParsedScript = { hook?: string; scenes?: ScriptScene[]; caption?: string; hashtags?: string[] };

export function renderScriptAsText(script: ScriptContent): string {
  const lines = [`HOOK: ${script.hook}`, ""];
  for (const s of script.scenes) {
    lines.push(`Escena ${s.number}:`);
    lines.push(`  Se ve: ${s.visual}`);
    lines.push(`  Se dice: ${s.dialogue}`);
    if (s.on_screen_text) lines.push(`  Texto en pantalla: ${s.on_screen_text}`);
    lines.push("");
  }
  return lines.join("\n").trim();
}

/** Nunca tira: si el LLM no devolvió el JSON esperado, degrada a guardar el texto crudo. */
export function parseLlmOutput(
  raw: string,
  format: ContentFormat
): { body: string; script_scenes: ScriptContent | null; caption: string | null; hashtags: string[] } {
  if (format === "post") {
    const parsed = parseJsonResponse<ParsedPost>(raw);
    if (parsed?.body) {
      return { body: parsed.body, script_scenes: null, caption: null, hashtags: parsed.hashtags ?? [] };
    }
  } else {
    const parsed = parseJsonResponse<ParsedScript>(raw);
    if (parsed?.hook && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
      const script: ScriptContent = { hook: parsed.hook, scenes: parsed.scenes };
      return {
        body: renderScriptAsText(script),
        script_scenes: script,
        caption: parsed.caption ?? null,
        hashtags: parsed.hashtags ?? [],
      };
    }
  }

  console.error("[content-outputs] LLM no devolvió el JSON esperado, guardando texto crudo:", raw.slice(0, 200));
  return { body: raw, script_scenes: null, caption: null, hashtags: [] };
}

/** Texto a hablar por el avatar: hook + diálogo de cada escena, sin las acotaciones visuales. */
export function scriptToAvatarText(script: ScriptContent): string {
  return [script.hook, ...script.scenes.map((s) => s.dialogue)].filter(Boolean).join(" ");
}

/** Prompt visual para video generativo: hook + descripción visual de cada escena, sin diálogo. */
export function scriptToVisualPrompt(script: ScriptContent): string {
  return [script.hook, ...script.scenes.map((s) => s.visual)].filter(Boolean).join(". ");
}

// ── Estimación de costo (sin red, para mostrar antes de confirmar) ─────

export function estimateGenerationCost(format: ContentFormat, durationSeconds = DEFAULT_VIDEO_DURATION_S): number {
  if (format === "avatar_video") return getVideoProvider("heygen").estimateCredits(durationSeconds);
  if (format === "generative_clip") return getVideoProvider("kling").estimateCredits(durationSeconds);
  return 0;
}

// ── Generación (etapa 2 del wizard: a partir de un draft ya aprobado) ─────

export async function generateOutput(params: {
  agent: Agent;
  userId: string;
  draftId: string;
  platform: Platform;
  format: ContentFormat;
  durationSeconds?: number;
  scheduledFor?: string | null;
}): Promise<{
  output: ContentOutput;
  tokens: number;
  cost: number;
  creditsUsed: number;
  creditsRemaining: number;
  videoCreditsCharged: number;
}> {
  const { agent, userId, draftId, platform, format, scheduledFor } = params;

  if (!isFormatValidForPlatform(platform, format)) {
    throw new Error(`El formato "${format}" no está disponible para la plataforma "${platform}"`);
  }

  const draft = await getContentDraftById(draftId, agent.id, userId);
  if (!draft) throw new Error("Libreto no encontrado");
  if (draft.status !== "approved") {
    throw new Error("El libreto todavía no está aprobado — aprobalo antes de generar una salida.");
  }

  if (!(await getAgentPrompt(agent.id))) {
    await initAgentPrompt(agent.id, agent.type);
  }

  const duration = params.durationSeconds || DEFAULT_VIDEO_DURATION_S;
  const today = new Date().toLocaleDateString("es-CO", { year: "numeric", month: "long", day: "numeric" });

  const vars: Record<string, string> = {
    business_name: "",
    business_type: "",
    city: "",
    ...agentConfigToVars(agent.config),
    stage: "output",
    platform,
    format,
    key_message: draft.key_message || draft.objective,
    talking_points: draft.talking_points.join("; "),
    hashtags: draft.hashtags.join(", "),
    cta: draft.cta || "",
    // Alias, mismo motivo que en content-drafts.ts.
    topic: draft.key_message || draft.objective,
    date: today,
  };

  const result = await runAgent(agent.id, userId, "content", vars);
  const parsed = parseLlmOutput(result.output, format);

  const isExternalVideo = format === "avatar_video" || format === "generative_clip";
  let videoCreditsCharged = 0;
  let providerJobId: string | null = null;
  let videoProviderKey: VideoProviderKey | null = null;

  if (isExternalVideo) {
    if (!parsed.script_scenes) {
      throw new Error("El agente no devolvió un guion válido, no se puede generar el video. Reintentá.");
    }

    videoProviderKey = format === "avatar_video" ? "heygen" : "kling";
    const provider = getVideoProvider(videoProviderKey);
    const estimatedCredits = provider.estimateCredits(duration);

    const balance = await getCreditBalance(userId, agent.type);
    if (balance.remaining < estimatedCredits) {
      throw new Error(
        `Sin créditos suficientes para generar este video. Necesitás ~${estimatedCredits} créditos, ` +
        `tenés ${balance.remaining}.`
      );
    }

    const script = format === "avatar_video"
      ? scriptToAvatarText(parsed.script_scenes)
      : scriptToVisualPrompt(parsed.script_scenes);

    const job = await provider.start({ script, durationSeconds: duration });
    providerJobId = job.providerJobId;

    const deduction = await deductCredits(userId, estimatedCredits, agent.type);
    if (!deduction.success) {
      console.error(`[content-outputs] No se pudo descontar créditos de video para user ${userId}:`, deduction.error);
    }
    videoCreditsCharged = estimatedCredits;
  }

  const { data, error } = await getAdmin()
    .from("content_outputs")
    .insert({
      draft_id: draftId,
      agent_id: agent.id,
      user_id: userId,
      job_id: result.jobId ?? null,
      platform,
      format,
      body: parsed.body,
      script_scenes: parsed.script_scenes,
      caption: parsed.caption,
      hashtags: parsed.hashtags,
      video_provider: videoProviderKey,
      provider_job_id: providerJobId,
      video_duration_s: isExternalVideo ? duration : null,
      video_credits_cost: isExternalVideo ? videoCreditsCharged : null,
      scheduled_for: scheduledFor || null,
      status: isExternalVideo ? "generating" : "draft",
    })
    .select()
    .single();

  if (error) throw error;

  return {
    output: data as ContentOutput,
    tokens: result.tokens,
    cost: result.cost,
    creditsUsed: result.creditsUsed,
    creditsRemaining: result.creditsRemaining,
    videoCreditsCharged,
  };
}

// ── Polling de generaciones en curso (llamado desde saas/worker.ts) ─────

async function downloadAndStoreVideo(sourceUrl: string, userId: string, outputId: string): Promise<string> {
  const res = await fetch(sourceUrl);
  if (!res.ok) throw new Error(`No se pudo descargar el video generado (${res.status})`);
  const buffer = Buffer.from(await res.arrayBuffer());

  const path = `${userId}/${outputId}.mp4`;
  const { error } = await getAdmin()
    .storage.from(VIDEO_CONTENT_BUCKET)
    .upload(path, buffer, { contentType: "video/mp4", upsert: true });
  if (error) throw error;

  const { data } = getAdmin().storage.from(VIDEO_CONTENT_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function pollVideoGenerations(): Promise<void> {
  const { data: pending } = await getAdmin()
    .from("content_outputs")
    .select("*")
    .eq("status", "generating");

  if (!pending || pending.length === 0) return;

  for (const row of pending as ContentOutput[]) {
    if (!row.video_provider || !row.provider_job_id) continue;

    try {
      const provider = getVideoProvider(row.video_provider);
      const status = await provider.checkStatus(row.provider_job_id);

      if (status.status === "pending") continue;

      if (status.status === "failed") {
        await getAdmin()
          .from("content_outputs")
          .update({ status: "failed", video_error: status.error, updated_at: new Date().toISOString() })
          .eq("id", row.id);
        continue;
      }

      const storedUrl = await downloadAndStoreVideo(status.videoUrl, row.user_id, row.id);
      await getAdmin()
        .from("content_outputs")
        .update({ status: "draft", video_url: storedUrl, updated_at: new Date().toISOString() })
        .eq("id", row.id);
    } catch (err) {
      console.error(`[content-outputs] Error consultando estado del video ${row.id}:`, err);
    }
  }
}

// ── CRUD ──────────────────────────────────────────────────────

export async function getContentOutputsByAgent(
  agentId: string,
  options?: { draftId?: string; status?: ContentOutputStatus; platform?: Platform; limit?: number }
): Promise<ContentOutput[]> {
  let query = getAdmin()
    .from("content_outputs")
    .select("*")
    .eq("agent_id", agentId)
    .order("created_at", { ascending: false });

  if (options?.draftId) query = query.eq("draft_id", options.draftId);
  if (options?.status) query = query.eq("status", options.status);
  if (options?.platform) query = query.eq("platform", options.platform);
  if (options?.limit) query = query.limit(options.limit);

  const { data } = await query;
  return (data as ContentOutput[]) || [];
}

export async function updateContentOutput(
  outputId: string,
  agentId: string,
  userId: string,
  updates: Partial<Pick<ContentOutput, "body" | "caption" | "hashtags" | "scheduled_for" | "status">>
): Promise<ContentOutput> {
  const updateData: Record<string, unknown> = { ...updates, updated_at: new Date().toISOString() };
  if (updates.status === "published") updateData.published_at = new Date().toISOString();

  const { data, error } = await getAdmin()
    .from("content_outputs")
    .update(updateData)
    .eq("id", outputId)
    .eq("agent_id", agentId)
    .eq("user_id", userId)
    .select()
    .single();

  if (error) throw error;
  return data as ContentOutput;
}

export async function deleteContentOutput(outputId: string, agentId: string, userId: string): Promise<void> {
  const { error } = await getAdmin()
    .from("content_outputs")
    .delete()
    .eq("id", outputId)
    .eq("agent_id", agentId)
    .eq("user_id", userId);

  if (error) throw error;
}
