import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import { listDocs, createDoc, updateOcrStatus, checkDocLimit } from "@/lib/knowledge";
import { getBusiness } from "@/lib/business";
import { runOcrBuffer } from "@/lib/knowledge/ocr";
import { rawTextToOkf } from "@/lib/knowledge/okf";

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // ?scope=business  → solo los del negocio
  // ?agent_id=<id>   → solo los propios de esa campaña
  // sin nada         → todos, para la pantalla que los muestra separados
  const url = new URL(request.url);
  const scope = url.searchParams.get("scope");
  const agentId = url.searchParams.get("agent_id") || undefined;

  const docs = await listDocs(user.id, {
    onlyBusiness: scope === "business",
    agentOnly: agentId,
  });

  // El límite es por alcance: cuando se piden los de un agente, cuenta los del
  // agente; si no, los del negocio (agent_id null).
  const limit = await checkDocLimit(user.id, agentId ?? null);
  return NextResponse.json({ docs, used: limit.used, limit: limit.limit });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const form = await request.formData();
  const file = form.get("file") as File | null;
  // Sin agent_id el documento es DEL NEGOCIO y lo ven todos los agentes. Ese es
  // el default a propósito: el caso común es "esto vale para todo mi negocio".
  const agentId = (form.get("agent_id") as string | null) || null;

  // Todo documento cuelga del negocio, así que tiene que existir uno.
  const business = await getBusiness(user.id);
  if (!business) {
    return NextResponse.json(
      { error: "Configurá tu negocio antes de subir documentos." },
      { status: 400 }
    );
  }

  if (!file) {
    return NextResponse.json({ error: "No se envió ningún archivo" }, { status: 400 });
  }

  // Antes de subir nada ni disparar el OCR (que cuesta): ¿queda cupo en este
  // alcance? El del negocio y el de la campaña cuentan por separado.
  const cupo = await checkDocLimit(user.id, agentId);
  if (!cupo.allowed) {
    return NextResponse.json(
      {
        error: agentId
          ? `Llegaste al máximo de ${cupo.limit} documentos para esta campaña. Borrá alguno para subir otro.`
          : `Llegaste al máximo de ${cupo.limit} documentos del negocio. Borrá alguno para subir otro.`,
      },
      { status: 400 },
    );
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
    business_id: business.id,
    agent_id: agentId,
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
