import { getAdmin } from "@/lib/admin";
import type { OkfDocument } from "./types";
import { okfToContext, mergeOkfDocuments } from "./okf";

/**
 * Contexto de conocimiento para un agente.
 *
 * El cambio central del modelo nuevo está acá. Antes, con `{ agentId }`, esto
 * filtraba `eq("agent_id", agentId)`: el agente veía SOLO sus propios
 * documentos, y lo del negocio no le llegaba salvo que se subiera de nuevo por
 * cada agente. Con agentes ilimitados eso significaba resubir el menú, la lista
 * de precios y las políticas a cada campaña nueva.
 *
 * Ahora el agente ve las dos cosas:
 *   · docs con `agent_id is null` → conocimiento DEL NEGOCIO, para todos
 *   · docs con `agent_id = este`  → conocimiento DE ESTA CAMPAÑA
 *
 * Los específicos van después de los globales al fusionar, para que en un
 * conflicto gane lo de la campaña (ej.: el precio general dice $10 pero la
 * promo 2x1 dice $6).
 */
export async function buildKnowledgeContext(
  userId: string,
  opts?: { agentId?: string; onlyBusiness?: boolean },
): Promise<string> {
  const base = () =>
    getAdmin()
      .from("knowledge_docs")
      .select("okf_content, agent_id")
      .eq("user_id", userId)
      .eq("ocr_status", "done")
      .not("okf_content", "is", null);

  // Conocimiento del negocio: lo ve todo agente.
  const { data: globalDocs } = await base().is("agent_id", null);

  // Conocimiento de esta campaña, si se pidió para un agente concreto.
  let agentDocs: { okf_content: unknown }[] = [];
  if (opts?.agentId && !opts.onlyBusiness) {
    const { data } = await base().eq("agent_id", opts.agentId);
    agentDocs = data ?? [];
  }

  const docs = [...(globalDocs ?? []), ...agentDocs]
    .map((d) => d.okf_content as OkfDocument | null)
    .filter((d): d is OkfDocument => d !== null);

  if (docs.length === 0) return "";

  return okfToContext(mergeOkfDocuments(docs));
}

export function injectIntoSystemPrompt(
  systemPrompt: string,
  knowledgeContext: string,
): string {
  if (!knowledgeContext.trim()) return systemPrompt;

  return `${systemPrompt}

CONOCIMIENTO DEL NEGOCIO (documentación proporcionada por el cliente):
${knowledgeContext}

Usa este conocimiento para contextualizar tus respuestas. Refiérete a servicios,
precios, horarios y datos específicos de este negocio cuando sea relevante.`;
}

/**
 * El encargo específico de esta campaña.
 *
 * Va DESPUÉS del conocimiento del negocio a propósito: si el agente es "LeadGen
 * promo 2x1", lo que diga el brief tiene que poder pisar lo general.
 */
export function injectBriefIntoSystemPrompt(
  systemPrompt: string,
  brief: string,
): string {
  if (!brief.trim()) return systemPrompt;

  return `${systemPrompt}

ESTA CAMPAÑA EN PARTICULAR:
${brief.trim()}

Es el encargo concreto de este agente. Cuando choque con la información general
del negocio, mandá vos: lo de acá es más específico y más reciente.`;
}
