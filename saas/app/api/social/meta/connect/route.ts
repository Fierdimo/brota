import { NextResponse } from "next/server";
import { contentEnabled, CONTENT_DISABLED_MESSAGE } from "@/lib/features";
import { createClient } from "@/lib/supabase/server";
import { authUrl, metaConfigured } from "@/lib/social/meta-oauth";

/**
 * Arranca el OAuth de Meta.
 *
 * Redirige en vez de devolver la URL en JSON: el botón de la UI es un link
 * común, así que no hace falta que el cliente sepa armar nada ni manejar el
 * redirect a mano.
 */
export async function GET(req: Request) {
  if (!contentEnabled()) {
    return NextResponse.json({ error: CONTENT_DISABLED_MESSAGE }, { status: 403 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url));

  if (!metaConfigured()) {
    return NextResponse.redirect(new URL("/negocio?social=sin_configurar", req.url));
  }

  return NextResponse.redirect(authUrl(user.id));
}
