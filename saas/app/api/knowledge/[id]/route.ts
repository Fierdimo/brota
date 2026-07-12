import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getDoc, deleteDoc } from "@/lib/knowledge";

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

  await deleteDoc(id);
  return NextResponse.json({ ok: true });
}
