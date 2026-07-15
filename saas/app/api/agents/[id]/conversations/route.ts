import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import { getAdmin } from "@/lib/admin";

type Params = { params: Promise<{ id: string }> };

// GET: listar conversaciones del agente
export async function GET(req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const url = new URL(req.url);
  const limit = parseInt(url.searchParams.get("limit") || "50");
  const offset = parseInt(url.searchParams.get("offset") || "0");

  const { data } = await getAdmin()
    .from("conversations")
    .select(`
      id, channel, channel_id, memory, created_at, updated_at,
      messages:messages(id, role, content, created_at)
    `)
    .eq("agent_id", id)
    .order("updated_at", { ascending: false })
    .range(offset, offset + limit - 1);

  // Ordenar mensajes dentro de cada conversación
  const conversations = (data || []).map((c: Record<string, unknown>) => ({
    ...c,
    messages: Array.isArray(c.messages)
      ? c.messages.sort(
          (a: Record<string, unknown>, b: Record<string, unknown>) =>
            new Date(a.created_at as string).getTime() -
            new Date(b.created_at as string).getTime()
        )
      : [],
  }));

  return NextResponse.json({ conversations });
}

// DELETE: eliminar una conversación
export async function DELETE(req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const body = await req.json();
  const { conversation_id } = body as { conversation_id: string };

  // Verificar que la conversación pertenece al agente
  const { error } = await getAdmin()
    .from("conversations")
    .delete()
    .eq("id", conversation_id)
    .eq("agent_id", id)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
