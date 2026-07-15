import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import { listDocs, createDoc, updateOcrStatus } from "@/lib/knowledge";
import { runOcrBuffer } from "@/lib/knowledge/ocr";
import { rawTextToOkf } from "@/lib/knowledge/okf";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(request.url);
  const area_id = url.searchParams.get("area_id") || undefined;

  const docs = await listDocs(user.id, { areaId: area_id });
  return NextResponse.json({ docs });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const form = await request.formData();
  const file = form.get("file") as File | null;
  const area_id = form.get("area_id") as string | null;

  if (!file) {
    return NextResponse.json({ error: "No se envió ningún archivo" }, { status: 400 });
  }

  const MAX_SIZE = 50 * 1024 * 1024; // 50 MB
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: "Archivo muy grande (máx 50 MB)" }, { status: 400 });
  }

  const SUPPORTED = [
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/tiff",
    "image/bmp",
  ];
  if (!SUPPORTED.includes(file.type)) {
    return NextResponse.json(
      { error: `Formato no soportado: ${file.type}. Usa PDF, PNG, JPG, TIFF o BMP.` },
      { status: 400 },
    );
  }

  // Guardar metadata en DB
  const buffer = Buffer.from(await file.arrayBuffer());
  const filePath = `knowledge/${user.id}/${Date.now()}-${file.name}`;

  // Verificar que el bucket existe
  const { data: buckets } = await getAdmin().storage.listBuckets();
  const docBucket = buckets?.find((b: { name: string }) => b.name === "documents");
  if (!docBucket) {
    return NextResponse.json({ error: "Bucket 'documents' no existe. Crealo desde Supabase Dashboard > Storage." }, { status: 500 });
  }

  // Subir a Supabase Storage
  const { error: uploadError } = await getAdmin().storage
    .from("documents")
    .upload(filePath, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json({ error: `Error al subir: ${uploadError.message}` }, { status: 500 });
  }

  // Crear registro en DB
  const doc = await createDoc(user.id, {
    area_id: area_id || undefined,
    filename: file.name,
    file_type: file.type,
    file_size: file.size,
    file_path: filePath,
  });

  // OCR asíncrono (no bloqueamos la respuesta)
  processOcr(doc.id, buffer, file.name).catch(console.error);

  return NextResponse.json({ doc, message: "Documento subido. OCR en proceso..." });
}

async function processOcr(docId: string, buffer: Buffer, filename: string) {
  try {
    await updateOcrStatus(docId, "processing");

    const result = await runOcrBuffer(buffer, filename);

    if (!result.ok) {
      await updateOcrStatus(docId, "error", result.error);
      return;
    }

    const okfDoc = rawTextToOkf(result.text, filename, filename);
    await updateOcrStatus(docId, "done", result.text, okfDoc as never);
  } catch (err) {
    await updateOcrStatus(docId, "error", String(err));
  }
}
