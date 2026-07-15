import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import { getAdmin } from "@/lib/admin";

type Params = { params: Promise<{ id: string }> };

// GET: listar documentos del agente
export async function GET(_req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Docs del agente (agent_id = id) + docs compartidos del usuario (agent_id IS NULL)
  const { data } = await getAdmin()
    .from("knowledge_docs")
    .select("id, filename, file_type, file_size, ocr_status, agent_id, created_at")
    .eq("user_id", user.id)
    .or(`agent_id.eq.${id},agent_id.is.null`)
    .order("created_at", { ascending: false });

  return NextResponse.json({ documents: data || [] });
}

// POST: asociar un doc existente al agente
export async function POST(req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const body = await req.json();
  const { document_id } = body as { document_id: string };

  if (!document_id) {
    return NextResponse.json({ error: "document_id requerido" }, { status: 400 });
  }

  // Verificar que el doc pertenece al usuario
  const { data: doc } = await getAdmin()
    .from("knowledge_docs")
    .select("id, user_id")
    .eq("id", document_id)
    .single();

  if (!doc || doc.user_id !== user.id) {
    return NextResponse.json({ error: "Documento no encontrado" }, { status: 404 });
  }

  // Asociar al agente
  const { error } = await getAdmin()
    .from("knowledge_docs")
    .update({ agent_id: id })
    .eq("id", document_id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

// DELETE: desasociar un doc del agente (vuelve a ser compartido)
export async function DELETE(req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const body = await req.json();
  const { document_id } = body as { document_id: string };

  // Solo desasociar si el doc pertenece a este agente
  const { error } = await getAdmin()
    .from("knowledge_docs")
    .update({ agent_id: null })
    .eq("id", document_id)
    .eq("agent_id", id)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
