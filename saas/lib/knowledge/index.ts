import { getAdmin } from "@/lib/admin";
import type { KnowledgeDoc, OcrStatus, KnowledgeContext, OkfEntry } from "./types";

export async function listDocs(
  userId: string,
  opts?: { areaId?: string; agentId?: string; onlyShared?: boolean }
): Promise<KnowledgeDoc[]> {
  let query = getAdmin()
    .from("knowledge_docs")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (opts?.agentId) {
    query = query.eq("agent_id", opts.agentId);
  } else if (opts?.onlyShared) {
    query = query.is("agent_id", null);
  } else if (opts?.areaId) {
    query = query.eq("area_id", opts.areaId);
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
    area_id?: string;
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
      area_id: doc.area_id || null,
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
