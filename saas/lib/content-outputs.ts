import { randomUUID } from "node:crypto";
import { getAdmin } from "@/lib/admin";
import { getAgentPrompt, initAgentPrompt, agentConfigToVars } from "@/lib/prompts";
import { runAgent } from "@/lib/runtime";
import { parseJsonResponse } from "@/lib/ai/llm";
import { getCreditBalance, deductCredits } from "@/lib/subscriptions";
import type { Agent } from "@/lib/agents";
import { formatsForPlatform, isFormatValidForPlatform, type Platform, type ContentFormat } from "@/lib/content-format";
import { getVideoProvider, type VideoProviderKey } from "@/lib/video-providers";
import {
  renderHtmlToImage,
  suggestAudioMood,
  type AudioMood,
} from "@/lib/video-providers/template-render";
import { renderCompositionToVideo } from "@/lib/video-providers/hyperframes-render";
import {
  parseCompositionOutput,
  validateComposition,
  ensureAudioElement,
  injectBackground,
  buildFallbackVideoComposition,
  buildFallbackImageCard,
  clampDuration,
  DEFAULT_COMPOSITION_DURATION_S,
  IMAGE_DIMENSIONS,
  PHOTO_ASSET_REF,
  type FallbackSpec,
} from "@/lib/video-providers/composition";
import { fetchStockPhoto, stockCreditLine } from "@/lib/video-providers/pexels";
import { getContentDraftById } from "@/lib/content-drafts";

export type ScriptScene = { number: number; visual: string; dialogue: string; on_screen_text: string };
export type ScriptContent = { hook: string; scenes: ScriptScene[] };
export type ContentOutputStatus = "draft" | "generating" | "published" | "failed";

// 'template' = renderer self-hosted (Playwright/ffmpeg, ver lib/video-providers/template-render.ts),
// no está en VideoProviderKey porque esa unión es solo para proveedores HTTP reales.
export type StoredVideoProvider = VideoProviderKey | "template";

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
  // HTML de la composición que renderiza el video (template_video) — lo escribe el modelo
  // o el fallback de composition.ts. null para el resto de los formatos.
  composition_html: string | null;
  caption: string | null;
  hashtags: string[];
  video_provider: StoredVideoProvider | null;
  provider_job_id: string | null;
  video_url: string | null;
  image_url: string | null;
  audio_mood: AudioMood | null;
  render_progress: number | null;
  // Foto de fondo (Pexels) que el worker baja a ./bg.jpg antes de renderizar. null = gradiente.
  background_url: string | null;
  background_kind: string | null;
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
  // post/video_script/template_image/template_video: sin proveedor externo, gratis.
  return 0;
}

/** Query para buscar la foto de fondo cuando el modelo no la declaró (fallback). Prefiere el
 *  rubro del negocio (da fotos temáticas); si no hay, usa las primeras palabras del mensaje. */
function derivePhotoQuery(businessType: string, keyMessage: string): string {
  const bt = businessType.trim();
  if (bt) return bt;
  return keyMessage.trim().split(/\s+/).slice(0, 4).join(" ");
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
  audioMood?: AudioMood | "auto" | null;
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

  const isExternalVideo = format === "avatar_video" || format === "generative_clip";
  const isTemplateVideo = format === "template_video";
  const isTemplateImage = format === "template_image";
  const isComposition = isTemplateVideo || isTemplateImage;

  // Dos familias de parseo:
  //  - Composición (template_video/template_image): el modelo escribe el HTML de la pieza.
  //    Se valida; si no cumple el contrato, se cae a un fallback lindo (nunca se cuelga).
  //  - Guion (post/video_script/avatar_video/generative_clip): sigue el JSON de siempre.
  let body: string;
  let scriptScenes: ScriptContent | null = null;
  let caption: string | null = null;
  let hashtags: string[] = [];
  let compositionHtml: string | null = null;
  // Duración del video de composición. El audio se inyecta con ESTA duración para que dure
  // lo mismo que la parte visual (si no, HyperFrames estira el video al largo del audio y
  // quedan segundos finales sin texto). El fallback usa su duración fija; el LLM la declara.
  let compositionDuration = DEFAULT_COMPOSITION_DURATION_S;
  let backgroundUrl: string | null = null;

  if (isComposition) {
    const fallbackSpec: FallbackSpec = {
      keyMessage: draft.key_message || draft.objective,
      talkingPoints: draft.talking_points,
      hashtags: draft.hashtags,
      cta: draft.cta || "",
      businessName: typeof agent.config.business_name === "string" ? agent.config.business_name : "",
    };
    const parsed = parseCompositionOutput(result.output);
    const check = validateComposition(parsed.html, isTemplateVideo ? "video" : "image");
    const usingFallback = !check.ok;
    if (usingFallback) {
      console.error(`[content-outputs] Composición ${format} inválida, usando fallback:`, check.errors.join("; "));
    }

    if (isTemplateVideo) {
      compositionDuration = usingFallback ? DEFAULT_COMPOSITION_DURATION_S : clampDuration(parsed.durationSeconds);

      // Foto de fondo (Pexels). Query: la que declara el modelo, o derivada del rubro/mensaje
      // para el fallback. Se busca en español (Pexels soporta locale). Si no hay foto (sin key,
      // sin resultado), el fondo es el gradiente — la composición se arma igual.
      const businessType = typeof agent.config.business_type === "string" ? agent.config.business_type : "";
      const query = (!usingFallback && parsed.photoQuery) ? parsed.photoQuery : derivePhotoQuery(businessType, fallbackSpec.keyMessage);
      const photo = await fetchStockPhoto(query, { locale: "es-ES" });
      backgroundUrl = photo?.url ?? null;
      const photoFile = photo ? PHOTO_ASSET_REF : null;

      compositionHtml = usingFallback
        ? buildFallbackVideoComposition(fallbackSpec, compositionDuration, photoFile)
        : injectBackground(parsed.html, photoFile);

      caption = usingFallback ? (draft.cta || null) : (parsed.caption || null);
      hashtags = (!usingFallback && parsed.hashtags.length) ? parsed.hashtags : draft.hashtags;
      if (photo) {
        caption = [caption, stockCreditLine({ kind: "photo", ...photo })].filter(Boolean).join("\n");
      }
    } else {
      // template_image: sin foto de fondo (mantiene su tarjeta de diseño).
      compositionHtml = usingFallback
        ? buildFallbackImageCard({ headline: fallbackSpec.keyMessage, subtext: fallbackSpec.talkingPoints[0] || "", hashtags: fallbackSpec.hashtags })
        : parsed.html;
      caption = usingFallback ? (draft.cta || null) : (parsed.caption || null);
      hashtags = (!usingFallback && parsed.hashtags.length) ? parsed.hashtags : draft.hashtags;
    }
    body = caption || fallbackSpec.keyMessage;
  } else {
    const parsed = parseLlmOutput(result.output, format);
    body = parsed.body;
    scriptScenes = parsed.script_scenes;
    caption = parsed.caption;
    hashtags = parsed.hashtags;
  }

  let videoCreditsCharged = 0;
  let providerJobId: string | null = null;
  let videoProviderKey: StoredVideoProvider | null = null;
  let imageUrl: string | null = null;
  let audioMood: AudioMood | null = null;
  let outputStatus: ContentOutputStatus = "draft";

  if (isExternalVideo) {
    if (!scriptScenes) {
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
      ? scriptToAvatarText(scriptScenes)
      : scriptToVisualPrompt(scriptScenes);

    const job = await provider.start({ script, durationSeconds: duration });
    providerJobId = job.providerJobId;

    const deduction = await deductCredits(userId, estimatedCredits, agent.type);
    if (!deduction.success) {
      console.error(`[content-outputs] No se pudo descontar créditos de video para user ${userId}:`, deduction.error);
    }
    videoCreditsCharged = estimatedCredits;
    outputStatus = "generating";
  } else if (isTemplateVideo) {
    // Gratis y self-hosted: no hay provider.start() que llamar. La composición ya quedó en
    // compositionHtml — pollVideoGenerations (el worker) la renderiza con HyperFrames.
    videoProviderKey = "template";
    outputStatus = "generating";
    // "auto"/sin elegir: se sugiere según business_type (heurística, no exacta — por eso
    // el wizard igual deja elegir a mano). Se resuelve y se guarda ACÁ, no en el worker,
    // porque para entonces ya no tenemos el config del agente a mano tan fácilmente.
    audioMood =
      params.audioMood && params.audioMood !== "auto"
        ? params.audioMood
        : suggestAudioMood(typeof agent.config.business_type === "string" ? agent.config.business_type : "");
    // El elemento <audio src="./audio.mp3"> se inserta ahora, con el mood ya resuelto, para
    // que el worker solo tenga que copiar la pista al projectDir y renderizar. La duración
    // del audio = la de la parte visual, para que el video no quede estirado con un final
    // sin texto.
    compositionHtml = ensureAudioElement(compositionHtml!, compositionDuration);
  } else if (isTemplateImage) {
    // El screenshot se movió al worker (pollImageGenerations) para no lanzar Chromium ni
    // consumir CPU en el proceso web que sirve las páginas. Se marca generating; el worker
    // lo rasteriza y setea image_url. La composición ya quedó en compositionHtml.
    outputStatus = "generating";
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
      body,
      script_scenes: scriptScenes,
      composition_html: compositionHtml,
      caption,
      hashtags,
      video_provider: videoProviderKey,
      provider_job_id: providerJobId,
      image_url: imageUrl,
      audio_mood: audioMood,
      background_url: backgroundUrl,
      background_kind: backgroundUrl ? "photo" : null,
      video_duration_s: isTemplateVideo ? compositionDuration : isExternalVideo ? duration : null,
      video_credits_cost: isExternalVideo || isTemplateVideo ? videoCreditsCharged : null,
      scheduled_for: scheduledFor || null,
      status: outputStatus,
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

// ── Polling de generaciones en curso (llamado desde ../worker/worker.ts) ─────

async function uploadVideoBuffer(buffer: Buffer, userId: string, outputId: string): Promise<string> {
  const path = `${userId}/${outputId}.mp4`;
  const { error } = await getAdmin()
    .storage.from(VIDEO_CONTENT_BUCKET)
    .upload(path, buffer, { contentType: "video/mp4", upsert: true });
  if (error) throw error;

  const { data } = getAdmin().storage.from(VIDEO_CONTENT_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

// Mismo bucket que los videos (content-videos): no amerita un bucket aparte solo por el
// tipo de archivo, y la ruta ya está separada por user_id.
async function uploadImageBuffer(buffer: Buffer, userId: string): Promise<string> {
  const path = `${userId}/${randomUUID()}.png`;
  const { error } = await getAdmin()
    .storage.from(VIDEO_CONTENT_BUCKET)
    .upload(path, buffer, { contentType: "image/png", upsert: true });
  if (error) throw error;

  const { data } = getAdmin().storage.from(VIDEO_CONTENT_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

async function downloadAndStoreVideo(sourceUrl: string, userId: string, outputId: string): Promise<string> {
  const res = await fetch(sourceUrl);
  if (!res.ok) throw new Error(`No se pudo descargar el video generado (${res.status})`);
  const buffer = Buffer.from(await res.arrayBuffer());
  return uploadVideoBuffer(buffer, userId, outputId);
}

// Guard anti-solape: un render de video bloquea el tick ~2 min, pero el setInterval del
// worker vuelve a disparar cada 20s. Sin esto, esos ticks solapados reagarran la MISMA fila
// `generating` (todavía no terminó) y lanzan renders duplicados en paralelo: cada uno arranca
// su progreso en ~5% y todos escriben sobre la misma fila → el % rebota (5%↔30%) y, peleándose
// la CPU, ninguno avanza. El guard hace que solo corra un pase a la vez.
let videoPollInFlight = false;

export async function pollVideoGenerations(): Promise<void> {
  if (videoPollInFlight) return;
  videoPollInFlight = true;
  try {
    const { data: pending } = await getAdmin()
      .from("content_outputs")
      .select("*")
      .eq("status", "generating");

    if (!pending || pending.length === 0) return;

    for (const row of pending as ContentOutput[]) {
      if (!row.video_provider) continue;

      try {
      // Self-hosted: no hay HTTP que consultar, el render+conversión ocurre acá mismo
      // (por eso tarda: bloquea este tick del poll hasta terminar — ver nota de
      // capacidad en el plan, aceptable a la escala actual).
      if (row.video_provider === "template") {
        if (!row.composition_html) {
          await getAdmin()
            .from("content_outputs")
            .update({
              status: "failed",
              video_error: "Falta la composición para renderizar el video",
              updated_at: new Date().toISOString(),
            })
            .eq("id", row.id);
          continue;
        }

        // Marca "iniciando" apenas se agarra la fila (antes del render pesado, que además
        // tarda unos segundos de setup antes de reportar el primer %). render_progress pasa
        // de null (en cola) a 0 (arrancó) → la UI muestra que el proceso empezó AHORA.
        await getAdmin()
          .from("content_outputs")
          .update({ render_progress: 0, updated_at: new Date().toISOString() })
          .eq("id", row.id);

        // Progreso persistido con throttle: HyperFrames dispara el callback por frame
        // (cientos de veces); escribir en cada uno martillaría Postgres. Solo se guarda
        // cuando el porcentaje avanzó >= 3 puntos. La UI hace polling cada 5s y lo lee.
        let lastWrittenProgress = -10;
        const buffer = await renderCompositionToVideo(row.composition_html, {
          audioMood: row.audio_mood,
          backgroundPhotoUrl: row.background_url,
          onProgress: (percent) => {
            if (percent < lastWrittenProgress + 3) return;
            lastWrittenProgress = percent;
            void getAdmin()
              .from("content_outputs")
              .update({ render_progress: percent, updated_at: new Date().toISOString() })
              .eq("id", row.id)
              .then(undefined, () => {}); // fire-and-forget: un fallo de progreso no debe cortar el render
          },
        });
        const storedUrl = await uploadVideoBuffer(buffer, row.user_id, row.id);
        await getAdmin()
          .from("content_outputs")
          .update({ status: "draft", video_url: storedUrl, render_progress: 100, updated_at: new Date().toISOString() })
          .eq("id", row.id);
        continue;
      }

      if (!row.provider_job_id) continue;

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
        console.error(`[content-outputs] Error procesando video ${row.id}:`, err);
      }
    }
  } finally {
    videoPollInFlight = false;
  }
}

// ── Render de imágenes (template_image) en el worker ───────────
// Loop separado y rápido: el screenshot de una tarjeta tarda ~1-2s, no minutos como un
// video. Si compartiera el tick de pollVideoGenerations, una imagen podría quedar atrás de
// un video de 2 min. Por eso el worker lo corre en su propio intervalo corto (~4s).
//
// El guard evita que dos ticks se pisen si llega un lote de imágenes (un render lento
// dejaría al setInterval encolando ticks sobre las mismas filas).
let imagePollInFlight = false;

export async function pollImageGenerations(): Promise<void> {
  if (imagePollInFlight) return;
  imagePollInFlight = true;
  try {
    const { data: pending } = await getAdmin()
      .from("content_outputs")
      .select("*")
      .eq("status", "generating")
      .eq("format", "template_image");

    if (!pending || pending.length === 0) return;

    for (const row of pending as ContentOutput[]) {
      try {
        if (!row.composition_html) {
          await getAdmin()
            .from("content_outputs")
            .update({ status: "failed", video_error: "Falta la composición de la imagen", updated_at: new Date().toISOString() })
            .eq("id", row.id);
          continue;
        }
        const buffer = await renderHtmlToImage(row.composition_html, IMAGE_DIMENSIONS);
        const url = await uploadImageBuffer(buffer, row.user_id);
        await getAdmin()
          .from("content_outputs")
          .update({ status: "draft", image_url: url, render_progress: 100, updated_at: new Date().toISOString() })
          .eq("id", row.id);
      } catch (err) {
        console.error(`[content-outputs] Error procesando imagen ${row.id}:`, err);
        await getAdmin()
          .from("content_outputs")
          .update({ status: "failed", video_error: "No se pudo generar la imagen", updated_at: new Date().toISOString() })
          .eq("id", row.id);
      }
    }
  } finally {
    imagePollInFlight = false;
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
