import { NextResponse } from "next/server";
import { contentEnabled, CONTENT_DISABLED_MESSAGE } from "@/lib/features";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import {
  generateDraft,
  getContentDraftsByAgent,
  updateContentDraft,
  deleteContentDraft,
  type ContentDraftStatus,
} from "@/lib/content-drafts";

type Params = { params: Promise<{ id: string }> };

// GET: listar libretos de este agente
// query: ?status=draft|approved  ?limit=50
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
  const status = searchParams.get("status") as ContentDraftStatus | null;
  const limit = searchParams.get("limit") ? Number(searchParams.get("limit")) : 50;

  const drafts = await getContentDraftsByAgent(id, { status: status || undefined, limit });
  return NextResponse.json({ drafts });
}

// POST: generar un libreto nuevo (etapa 1 del wizard)
// body: { objective }
// Sin dry-run: es una sola llamada LLM sin proveedor externo, el costo ya lo cobra
// runAgent internamente — nada que estimar antes como con el video.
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

  const { objective } = (await req.json()) as { objective?: string };
  if (!objective || !objective.trim()) {
    return NextResponse.json({ error: "objective requerido" }, { status: 400 });
  }

  try {
    const result = await generateDraft({ agent, userId: user.id, objective: objective.trim() });
    return NextResponse.json({
      draft: result.draft,
      tokens: result.tokens,
      cost: result.cost,
      credits_used: result.creditsUsed,
      credits_remaining: result.creditsRemaining,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error generando el libreto" },
      { status: 500 }
    );
  }
}

// PUT: editar el libreto y/o aprobarlo
// body: { draft_id, key_message?, talking_points?, hashtags?, cta?, status? }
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
  const { draft_id, ...updates } = payload as { draft_id: string } & Record<string, unknown>;
  if (!draft_id) return NextResponse.json({ error: "draft_id requerido" }, { status: 400 });

  try {
    const draft = await updateContentDraft(draft_id, id, user.id, updates);
    return NextResponse.json({ draft });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error" },
      { status: 500 }
    );
  }
}

// DELETE: eliminar un libreto (cascada a sus salidas)
// body: { draft_id }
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

  const { draft_id } = (await req.json()) as { draft_id: string };
  if (!draft_id) return NextResponse.json({ error: "draft_id requerido" }, { status: 400 });

  await deleteContentDraft(draft_id, id, user.id);
  return NextResponse.json({ ok: true });
}
