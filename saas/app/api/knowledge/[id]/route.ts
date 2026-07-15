import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import { getDoc, deleteDoc, updateOcrStatus } from "@/lib/knowledge";
import { runOcrBuffer } from "@/lib/knowledge/ocr";
import { rawTextToOkf } from "@/lib/knowledge/okf";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const doc = await getDoc(id);
  if (!doc || doc.user_id !== user.id) {
    return NextResponse.json({ error: "Documento no encontrado" }, { status: 404 });
  }

  return NextResponse.json({ doc });
}

// POST: reintentar OCR
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const doc = await getDoc(id);
  if (!doc || doc.user_id !== user.id) {
    return NextResponse.json({ error: "Documento no encontrado" }, { status: 404 });
  }

  if (doc.ocr_status !== "error" && doc.ocr_status !== "failed") {
    // Permitir reintentar para docs pendientes o procesando también
    // (por si el usuario quiere re-intentar manualmente)
  }

  // Descargar archivo desde storage
  if (!doc.file_path) {
    return NextResponse.json({ error: "Documento sin file_path" }, { status: 400 });
  }

  // Verificar que el bucket existe
  const { data: buckets } = await getAdmin().storage.listBuckets();
  const docBucket = buckets?.find((b: { name: string }) => b.name === "documents");
  if (!docBucket) {
    return NextResponse.json({ error: "Bucket 'documents' no existe. Crealo desde Supabase Dashboard > Storage." }, { status: 500 });
  }

  const { data: fileData, error: dlError } = await getAdmin().storage
    .from("documents")
    .download(doc.file_path);

  if (dlError || !fileData) {
    console.error("[knowledge/ocr] Error descargando:", dlError?.message, "path:", doc.file_path);

    // Listar archivos para debug
    const folder = doc.file_path.split("/").slice(0, 2).join("/");
    const { data: files } = await getAdmin().storage.from("documents").list(folder);
    console.error("[knowledge/ocr] Archivos en storage:", files?.map((f: { name: string }) => f.name));

    return NextResponse.json({
      error: `Archivo no encontrado en storage. Path: ${doc.file_path}. Puede que el upload haya fallado.`,
      storagePath: doc.file_path,
      filesInFolder: files?.map((f: { name: string }) => f.name) || [],
    }, { status: 404 });
  }

  const buffer = Buffer.from(await fileData.arrayBuffer());

  // Marcar como procesando
  await updateOcrStatus(id, "processing");

  try {
    const result = await runOcrBuffer(buffer, doc.filename);

    if (!result.ok) {
      await updateOcrStatus(id, "error", undefined, { error: result.error });
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    const okfDoc = rawTextToOkf(result.text, doc.filename, doc.filename);
    await updateOcrStatus(id, "done", result.text, okfDoc as never);

    return NextResponse.json({ ok: true, text: result.text });
  } catch (err) {
    await updateOcrStatus(id, "error", undefined, { error: String(err) });
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const doc = await getDoc(id);
  if (!doc || doc.user_id !== user.id) {
    return NextResponse.json({ error: "Documento no encontrado" }, { status: 404 });
  }

  try {
    await deleteDoc(id);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error eliminando" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
