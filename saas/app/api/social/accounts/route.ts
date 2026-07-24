import { NextResponse } from "next/server";
import { contentEnabled, CONTENT_DISABLED_MESSAGE } from "@/lib/features";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import { PUBLISHABLE_PLATFORMS } from "@/lib/social";

/**
 * Cuentas de redes conectadas al negocio.
 *
 * Nunca devuelve los tokens: son credenciales que permiten publicar en nombre
 * del cliente y la UI no necesita verlos para nada.
 */
export async function GET() {
  if (!contentEnabled()) {
    return NextResponse.json({ error: CONTENT_DISABLED_MESSAGE }, { status: 403 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data, error } = await getAdmin()
    .from("social_accounts")
    .select("id, platform, external_id, display_name, status, expires_at, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    accounts: data ?? [],
    // La UI necesita saber qué se puede conectar hoy: el esquema contempla
    // TikTok y LinkedIn, pero ofrecerlos sin publicador sería prometer algo que
    // todavía no existe.
    publishable: PUBLISHABLE_PLATFORMS,
    configured: !!process.env.META_APP_ID,
  });
}
