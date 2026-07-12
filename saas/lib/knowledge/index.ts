import { createClient } from "@/lib/supabase/server";
import type { KnowledgeDoc, OcrStatus, KnowledgeContext, OkfEntry } from "./types";

export async function listDocs(userId: string, areaId?: string): Promise<KnowledgeDoc[]> {
  const supabase = await createClient();
  let query = supabase
    .from("knowledge_docs")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (areaId) query = query.eq("area_id", areaId);

  const { data } = await query;
  return (data || []) as KnowledgeDoc[];
}

export async function getDoc(docId: string): Promise<KnowledgeDoc | null> {
  const supabase = await createClient();
  const { data } = await supabase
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
  const supabase = await createClient();
  const { data } = await supabase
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
  return data as KnowledgeDoc;
}

export async function updateOcrStatus(
  docId: string,
  status: OcrStatus,
  ocrText?: string,
  okfContent?: Record<string, unknown>,
): Promise<void> {
  const supabase = await createClient();
  await supabase
    .from("knowledge_docs")
    .update({
      ocr_status: status,
      ocr_text: ocrText || null,
      okf_content: okfContent || null,
    })
    .eq("id", docId);
}

export async function deleteDoc(docId: string): Promise<void> {
  const supabase = await createClient();
  await supabase.from("knowledge_docs").delete().eq("id", docId);
}
