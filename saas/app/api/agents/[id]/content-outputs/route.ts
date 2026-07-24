import { NextResponse } from "next/server";
import { contentEnabled, CONTENT_DISABLED_MESSAGE } from "@/lib/features";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import { ALL_PLATFORMS, isPlatform, isContentFormat, isFormatValidForPlatform, type ContentFormat } from "@/lib/content-format";
import { isAudioMood } from "@/lib/video-providers/template-render";
import {
  generateOutput,
  createCompositionPlaceholder,
  estimateGenerationCost,
  getContentOutputsByAgent,
  updateContentOutput,
  deleteContentOutput,
  type ContentOutputStatus,
} from "@/lib/content-outputs";

type Params = { params: Promise<{ id: string }> };

// GET: listar salidas de este agente
// query: ?draft_id=  ?status=draft|generating|published|failed  ?platform=  ?limit=50
export async function GET(req: Request, { params }: Params) {
  if (!contentEnabled()) {
    return NextResponse.json({ error: CONTENT_DISABLED_MESSAGE }, { status: 403 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const { searchParams } = new URL(req.url);
  const draftId = searchParams.get("draft_id");
  const status = searchParams.get("status") as ContentOutputStatus | null;
  const platform = searchParams.get("platform");
  const limit = searchParams.get("limit") ? Number(searchParams.get("limit")) : 50;

  const outputs = await getContentOutputsByAgent(id, {
    draftId: draftId || undefined,
    status: status || undefined,
    platform: platform && isPlatform(platform) ? platform : undefined,
    limit,
  });

  return NextResponse.json({ outputs });
}

// POST: generar una salida nueva a partir de un libreto aprobado (etapa 2 del wizard)
// body: { draft_id, platform, format, duration_seconds?, scheduled_for?, confirm? }
// confirm=false hace un dry-run: solo devuelve el costo estimado en créditos sin generar
// nada, para que la UI lo muestre antes de que el usuario confirme (solo aplica a
// avatar_video/generative_clip — post/video_script no tienen costo de proveedor externo).
export async function POST(req: Request, { params }: Params) {
  if (!contentEnabled()) {
    return NextResponse.json({ error: CONTENT_DISABLED_MESSAGE }, { status: 403 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (agent.type !== "content") {
    return NextResponse.json({ error: "Este agente no es de tipo contenido" }, { status: 400 });
  }
  if (agent.status !== "active") {
    return NextResponse.json({ error: "El agente debe estar activo para generar contenido" }, { status: 403 });
  }

  const body = await req.json();
  const { draft_id, platform, format, duration_seconds, scheduled_for, confirm, audio_mood } = body as {
    draft_id?: string;
    platform?: string;
    format?: string;
    duration_seconds?: number;
    scheduled_for?: string;
    confirm?: boolean;
    audio_mood?: string;
  };

  if (!draft_id) {
    return NextResponse.json({ error: "draft_id requerido" }, { status: 400 });
  }
  if (!platform || !isPlatform(platform)) {
    return NextResponse.json({ error: `Plataforma inválida. Válidas: ${ALL_PLATFORMS.join(", ")}` }, { status: 400 });
  }
  if (!format || !isContentFormat(format)) {
    return NextResponse.json({ error: "Formato inválido" }, { status: 400 });
  }
  if (!isFormatValidForPlatform(platform, format)) {
    return NextResponse.json({ error: `El formato "${format}" no está disponible para "${platform}"` }, { status: 400 });
  }
  if (audio_mood && audio_mood !== "auto" && !isAudioMood(audio_mood)) {
    return NextResponse.json({ error: "Estilo de audio inválido" }, { status: 400 });
  }

  const enabledPlatforms = (agent.config.platforms as string[]) || [];
  if (!enabledPlatforms.includes(platform)) {
    return NextResponse.json({ error: "Esta plataforma no está habilitada en la configuración del agente" }, { status: 400 });
  }

  if (confirm === false) {
    return NextResponse.json({ estimated_credits: estimateGenerationCost(format as ContentFormat, duration_seconds) });
  }

  try {
    // Composición (template_video/template_image): el request solo crea el placeholder (rápido)
    // y el worker genera el HTML (LLM lento, ~20s) + renderiza. Así la fila aparece al instante
    // y la UI muestra "En cola → Iniciando → Renderizando" sin esperar al LLM.
    if (format === "template_video" || format === "template_image") {
      const { output } = await createCompositionPlaceholder({
        agent,
        userId: user.id,
        draftId: draft_id,
        platform,
        format,
        scheduledFor: scheduled_for || null,
        audioMood: audio_mood && isAudioMood(audio_mood) ? audio_mood : "auto",
      });
      return NextResponse.json({ output });
    }

    const result = await generateOutput({
      agent,
      userId: user.id,
      draftId: draft_id,
      platform,
      format,
      durationSeconds: duration_seconds,
      scheduledFor: scheduled_for || null,
    });

    return NextResponse.json({
      output: result.output,
      tokens: result.tokens,
      cost: result.cost,
      credits_used: result.creditsUsed,
      credits_remaining: result.creditsRemaining,
      video_credits_charged: result.videoCreditsCharged,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error generando la salida" },
      { status: 500 }
    );
  }
}

// PUT: editar texto y/o cambiar estado
// body: { output_id, body?, caption?, hashtags?, scheduled_for?, status? }
export async function PUT(req: Request, { params }: Params) {
  if (!contentEnabled()) {
    return NextResponse.json({ error: CONTENT_DISABLED_MESSAGE }, { status: 403 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const payload = await req.json();
  const { output_id, ...updates } = payload as { output_id: string } & Record<string, unknown>;
  if (!output_id) return NextResponse.json({ error: "output_id requerido" }, { status: 400 });

  try {
    const output = await updateContentOutput(output_id, id, user.id, updates);
    return NextResponse.json({ output });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error" },
      { status: 500 }
    );
  }
}

// DELETE: eliminar una salida
// body: { output_id }
export async function DELETE(req: Request, { params }: Params) {
  if (!contentEnabled()) {
    return NextResponse.json({ error: CONTENT_DISABLED_MESSAGE }, { status: 403 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const { output_id } = (await req.json()) as { output_id: string };
  if (!output_id) return NextResponse.json({ error: "output_id requerido" }, { status: 400 });

  await deleteContentOutput(output_id, id, user.id);
  return NextResponse.json({ ok: true });
}
