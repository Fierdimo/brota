import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";

type Params = { params: Promise<{ id: string }> };

/**
 * Desconecta una cuenta.
 *
 * Se borra la fila en vez de marcarla inactiva: lo que hay que sacar de encima
 * es el TOKEN, y dejarlo guardado "por si acaso" es exactamente lo que el
 * usuario está pidiendo que no pase cuando aprieta desconectar.
 *
 * Las piezas ya publicadas conservan su `published_external_id` porque
 * `content_outputs.social_account_id` es `on delete set null`: se pierde a qué
 * cuenta apuntaba, no el registro de que se publicó.
 */
export async function DELETE(_req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;

  const { error } = await getAdmin()
    .from("social_accounts")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
