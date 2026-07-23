import { getAdmin } from "@/lib/admin";
import type { KnowledgeDoc, OcrStatus, KnowledgeContext, OkfEntry } from "./types";

/**
 * Documentos del usuario.
 *
 * Sin opciones devuelve TODOS (los del negocio y los de cada campaña), que es
 * lo que necesita la pantalla de gestión para mostrarlos separados.
 *
 *   { onlyBusiness: true } → solo los del negocio (agent_id null)
 *   { agentId }            → los del negocio + los de esa campaña, que es
 *                            exactamente lo que el agente "ve" al responder
 *   { agentOnly: id }      → solo los propios de esa campaña
 */
export async function listDocs(
  userId: string,
  opts?: { agentId?: string; agentOnly?: string; onlyBusiness?: boolean }
): Promise<KnowledgeDoc[]> {
  let query = getAdmin()
    .from("knowledge_docs")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (opts?.onlyBusiness) {
    query = query.is("agent_id", null);
  } else if (opts?.agentOnly) {
    query = query.eq("agent_id", opts.agentOnly);
  } else if (opts?.agentId) {
    // Lo que realmente ve el agente: lo del negocio MÁS lo suyo.
    query = query.or(`agent_id.is.null,agent_id.eq.${opts.agentId}`);
  }

  const { data } = await query;
  return (data || []) as KnowledgeDoc[];
}

export async function getDoc(docId: string): Promise<KnowledgeDoc | null> {
  const { data } = await getAdmin()
    .from("knowledge_docs")
    .select("*")
    .eq("id", docId)
    .single();
  return data as KnowledgeDoc | null;
}

export async function createDoc(
  userId: string,
  doc: {
    business_id: string;
    /** Omitido o null = documento del negocio, visible para todos los agentes. */
    agent_id?: string | null;
    filename: string;
    file_type: string;
    file_size?: number;
    file_path: string;
  },
): Promise<KnowledgeDoc> {
  const { data, error } = await getAdmin()
    .from("knowledge_docs")
    .insert({
      user_id: userId,
      business_id: doc.business_id,
      agent_id: doc.agent_id || null,
      filename: doc.filename,
      file_type: doc.file_type,
      file_size: doc.file_size || null,
      file_path: doc.file_path,
      ocr_status: "pending",
    })
    .select()
    .single();
  if (error) throw error;
  return data as KnowledgeDoc;
}

export async function updateOcrStatus(
  docId: string,
  status: OcrStatus,
  ocrText?: string,
  okfContent?: Record<string, unknown>,
): Promise<void> {
  await getAdmin()
    .from("knowledge_docs")
    .update({
      ocr_status: status,
      ocr_text: ocrText || null,
      okf_content: okfContent || null,
    })
    .eq("id", docId);
}

export async function deleteDoc(docId: string): Promise<void> {
  const doc = await getDoc(docId);
  if (doc?.file_path) {
    const { error: storageError } = await getAdmin().storage
      .from("documents")
      .remove([doc.file_path]);
    if (storageError) {
      console.error("[knowledge] Error eliminando archivo del storage:", storageError.message);
    }
  }
  const { error: dbError } = await getAdmin().from("knowledge_docs").delete().eq("id", docId);
  if (dbError) {
    throw new Error(`Error eliminando registro: ${dbError.message}`);
  }
}
