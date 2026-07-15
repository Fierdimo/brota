import { getAdmin } from "@/lib/admin";
import type { OkfDocument, OkfEntry } from "./types";
import { okfToContext, mergeOkfDocuments } from "./okf";

export async function buildKnowledgeContext(
  userId: string,
  opts?: { areaId?: string; agentId?: string },
): Promise<string> {
  let query = getAdmin()
    .from("knowledge_docs")
    .select("okf_content")
    .eq("user_id", userId)
    .eq("ocr_status", "done")
    .not("okf_content", "is", null);

  if (opts?.agentId) {
    // Solo docs ASOCIADOS a este agente específico
    query = query.eq("agent_id", opts.agentId);
  } else if (opts?.areaId) {
    query = query.eq("area_id", opts.areaId);
  }

  const { data } = await query;
  if (!data || data.length === 0) return "";

  const docs = data
    .map((d) => d.okf_content as OkfDocument | null)
    .filter((d): d is OkfDocument => d !== null);

  if (docs.length === 0) return "";

  const merged = mergeOkfDocuments(docs);
  const context = okfToContext(merged);

  return context;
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
