import { NextResponse } from "next/server";
import { contentEnabled, CONTENT_DISABLED_MESSAGE } from "@/lib/features";
import { authenticate } from "@/lib/api-keys";
import { generateDraft, getContentDraftsByAgent, type ContentDraftStatus } from "@/lib/content-drafts";
import { getContentOutputsByAgent, type ContentOutputStatus } from "@/lib/content-outputs";
import type { Agent } from "@/lib/agents";

/**
 * API pública del agente de Contenido.
 *
 * Antes la única superficie pública era `/api/v1/agent`, que es de chat: para un
 * agente de Contenido las claves solo ofrecían "enviar mensajes" y "leer
 * conversaciones", ninguna de las dos su trabajo real. Generar libretos y
 * piezas solo se podía desde la UI con sesión de navegador.
 */

function notContent() {
  return NextResponse.json(
    { error: "Este endpoint es solo para agentes de tipo contenido. Para agentes conversacionales usá /api/v1/agent" },
    { status: 400 },
  );
}

// POST: generar un libreto a partir de un objetivo.
// body: { objective }
export async function POST(req: Request) {
  if (!contentEnabled()) {
    return NextResponse.json({ error: CONTENT_DISABLED_MESSAGE }, { status: 403 });
  }
  try {
    const result = await authenticate(req, "generate_content");
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const { agent } = result.auth;
    if (agent.type !== "content") return notContent();

    const { objective } = (await req.json().catch(() => ({}))) as { objective?: string };
    if (!objective?.trim()) {
      return NextResponse.json({ error: "objective requerido" }, { status: 400 });
    }

    // `generateDraft` cobra los créditos internamente, igual que desde la UI:
    // una pieza generada por API no puede salir gratis.
    const draft = await generateDraft({
      agent: agent as unknown as Agent,
      userId: agent.user_id,
      objective: objective.trim(),
    });

    return NextResponse.json({
      draft: draft.draft,
      usage: {
        tokens: draft.tokens,
        cost: draft.cost,
        credits_used: draft.creditsUsed,
        credits_remaining: draft.creditsRemaining,
      },
    });
  } catch (error) {
    console.error("[content-api] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error generando el libreto" },
      { status: 500 },
    );
  }
}

// GET: listar libretos y, opcionalmente, las piezas generadas.
// query: ?status=draft|approved  ?limit=50  ?include=outputs  ?draft_id=<uuid>
export async function GET(req: Request) {
  if (!contentEnabled()) {
    return NextResponse.json({ error: CONTENT_DISABLED_MESSAGE }, { status: 403 });
  }
  try {
    const result = await authenticate(req, "read_content");
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const { agent } = result.auth;
    if (agent.type !== "content") return notContent();

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") as ContentDraftStatus | null;
    const draftId = searchParams.get("draft_id");
    const limitParam = Number(searchParams.get("limit"));
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 100) : 50;

    const drafts = await getContentDraftsByAgent(agent.id, {
      status: status ?? undefined,
      limit,
    });

    if (searchParams.get("include") !== "outputs" && !draftId) {
      return NextResponse.json({ drafts });
    }

    const outputs = await getContentOutputsByAgent(agent.id, {
      draftId: draftId ?? undefined,
      status: (searchParams.get("output_status") as ContentOutputStatus | null) ?? undefined,
      limit,
    });

    return NextResponse.json({ drafts, outputs });
  } catch (error) {
    console.error("[content-api] Error:", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
