import { NextResponse } from "next/server";
import { contentEnabled, CONTENT_DISABLED_MESSAGE } from "@/lib/features";
import { getAdmin } from "@/lib/admin";
import { encrypt } from "@/lib/crypto";
import { exchangeCode, descubrirCuentas, verifyState } from "@/lib/social/meta-oauth";

/**
 * Vuelta del OAuth de Meta.
 *
 * Guarda un `social_accounts` por Página y otro por el Instagram que tenga
 * ligado. Se descubren todas y se guardan todas en vez de hacer elegir una: el
 * usuario ya eligió al aceptar el permiso, y volver a preguntarle acá sería
 * pedirle dos veces lo mismo. Después elige a cuál publica, por pieza.
 */
export async function GET(req: Request) {
  if (!contentEnabled()) {
    return NextResponse.json({ error: CONTENT_DISABLED_MESSAGE }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const volver = (motivo: string) =>
    NextResponse.redirect(new URL(`/negocio?social=${motivo}`, req.url));

  if (searchParams.get("error")) {
    // El usuario canceló en la pantalla de Meta: no es un fallo.
    return volver("cancelado");
  }

  const code = searchParams.get("code");
  // El state va firmado: si no valida, alguien fabricó la vuelta.
  const userId = verifyState(searchParams.get("state"));
  if (!code || !userId) return volver("state_invalido");

  const token = await exchangeCode(code);
  if (!token.ok) {
    console.error("[meta-oauth] Canje falló:", token.error);
    return volver("token");
  }

  const descubiertas = await descubrirCuentas(token.token);
  if (!descubiertas.ok) {
    console.error("[meta-oauth] No se pudieron listar las Páginas:", descubiertas.error);
    return volver("paginas");
  }
  if (descubiertas.cuentas.length === 0) {
    // Sin Páginas no hay dónde publicar, y el motivo casi siempre es que el
    // usuario no administra ninguna o no la marcó al dar el permiso.
    return volver("sin_paginas");
  }

  const { data: business } = await getAdmin()
    .from("businesses")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!business) return volver("sin_negocio");

  const filas = descubiertas.cuentas.map((c) => ({
    user_id: userId,
    business_id: business.id,
    platform: c.platform,
    external_id: c.externalId,
    display_name: c.displayName,
    access_token: encrypt(c.accessToken),
    expires_at: token.expiresAt,
    scopes: [],
    // Reconectar tiene que poder RESUCITAR una cuenta que había quedado en
    // error: si no, arreglar un token revocado sería imposible sin borrarla
    // primero a mano.
    status: "connected",
    updated_at: new Date().toISOString(),
  }));

  const { error } = await getAdmin()
    .from("social_accounts")
    .upsert(filas, { onConflict: "business_id,platform,external_id" });

  if (error) {
    console.error("[meta-oauth] No se pudieron guardar las cuentas:", error.message);
    return volver("guardar");
  }

  return volver("conectado");
}
