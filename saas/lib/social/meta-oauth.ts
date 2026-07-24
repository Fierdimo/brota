import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * OAuth de Meta (Facebook Login) para publicar en Páginas e Instagram.
 *
 * Un solo consentimiento cubre las dos cosas: Instagram se alcanza a través de
 * la Página que tiene ligada, así que pedir ambos permisos acá evita mandar al
 * usuario por dos flujos distintos.
 */

const GRAPH = "https://graph.facebook.com/v21.0";
const DIALOG = "https://www.facebook.com/v21.0/dialog/oauth";

/**
 * Permisos que se piden.
 *
 * `pages_show_list` no está en la doc de publicación pero hace falta igual: sin
 * él, `/me/accounts` no devuelve nada y no habría Páginas para elegir.
 */
export const META_SCOPES = [
  "pages_show_list",
  "pages_manage_posts",
  "pages_read_engagement",
  "instagram_basic",
  "instagram_content_publish",
];

export function metaConfigured(): boolean {
  return !!(process.env.META_APP_ID && process.env.META_APP_SECRET);
}

function redirectUri(): string {
  const base = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${base}/api/social/meta/callback`;
}

// ── state firmado ────────────────────────────────────────────

/**
 * El `state` va firmado y con vencimiento, no es el id del usuario a secas.
 *
 * Un `state` predecible deja pasar un ataque de vinculación de cuentas: quien
 * conozca el id de una víctima puede armar la URL del callback y terminar
 * conectando SU Facebook a la cuenta de ella. Con HMAC eso no se puede fabricar
 * sin el secreto, y el vencimiento corto acota la ventana de reuso si la URL se
 * filtra (queda en el historial del browser y en los logs del server).
 */
const STATE_TTL_MS = 10 * 60 * 1000;

function stateSecret(): string {
  const s = process.env.META_APP_SECRET;
  if (!s) throw new Error("META_APP_SECRET no configurada");
  return s;
}

export function signState(userId: string): string {
  const payload = `${userId}.${Date.now()}.${randomBytes(8).toString("hex")}`;
  const mac = createHmac("sha256", stateSecret()).update(payload).digest("base64url");
  return `${Buffer.from(payload).toString("base64url")}.${mac}`;
}

/** Devuelve el userId si el state es auténtico y no venció; si no, null. */
export function verifyState(state: string | null): string | null {
  if (!state) return null;

  const [payloadB64, mac] = state.split(".");
  if (!payloadB64 || !mac) return null;

  let payload: string;
  try {
    payload = Buffer.from(payloadB64, "base64url").toString("utf8");
  } catch {
    return null;
  }

  const esperado = createHmac("sha256", stateSecret()).update(payload).digest("base64url");
  // Comparación en tiempo constante: comparar con === filtra, por el tiempo que
  // tarda, cuántos caracteres del prefijo acertó quien lo intenta.
  const a = Buffer.from(mac);
  const b = Buffer.from(esperado);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  const [userId, ts] = payload.split(".");
  if (!userId || !ts) return null;
  if (Date.now() - Number(ts) > STATE_TTL_MS) return null;

  return userId;
}

// ── flujo ────────────────────────────────────────────────────

export function authUrl(userId: string): string {
  const params = new URLSearchParams({
    client_id: process.env.META_APP_ID!,
    redirect_uri: redirectUri(),
    state: signState(userId),
    scope: META_SCOPES.join(","),
    response_type: "code",
  });
  return `${DIALOG}?${params}`;
}

type TokenResponse = { access_token?: string; expires_in?: number; error?: { message?: string } };

/**
 * Canjea el código por un token de usuario de LARGA duración.
 *
 * Son dos pasos porque el token que devuelve el canje dura ~1 hora. Los tokens
 * de Página que se derivan de uno de larga duración no vencen, así que este
 * segundo intercambio es lo que hace que el cliente no tenga que reconectar cada
 * hora.
 */
export async function exchangeCode(
  code: string
): Promise<{ ok: true; token: string; expiresAt: string | null } | { ok: false; error: string }> {
  const corto = await fetch(
    `${GRAPH}/oauth/access_token?` +
      new URLSearchParams({
        client_id: process.env.META_APP_ID!,
        client_secret: process.env.META_APP_SECRET!,
        redirect_uri: redirectUri(),
        code,
      })
  );
  const cortoBody = (await corto.json().catch(() => ({}))) as TokenResponse;
  if (!corto.ok || !cortoBody.access_token) {
    return { ok: false, error: cortoBody.error?.message || "No se pudo canjear el código" };
  }

  const largo = await fetch(
    `${GRAPH}/oauth/access_token?` +
      new URLSearchParams({
        grant_type: "fb_exchange_token",
        client_id: process.env.META_APP_ID!,
        client_secret: process.env.META_APP_SECRET!,
        fb_exchange_token: cortoBody.access_token,
      })
  );
  const largoBody = (await largo.json().catch(() => ({}))) as TokenResponse;
  if (!largo.ok || !largoBody.access_token) {
    return { ok: false, error: largoBody.error?.message || "No se pudo extender el token" };
  }

  return {
    ok: true,
    token: largoBody.access_token,
    expiresAt: largoBody.expires_in
      ? new Date(Date.now() + largoBody.expires_in * 1000).toISOString()
      : null,
  };
}

export type CuentaDescubierta = {
  platform: "facebook" | "instagram";
  externalId: string;
  displayName: string;
  accessToken: string;
};

/**
 * Lista las Páginas del usuario y, por cada una, su Instagram si lo tiene.
 *
 * El token que se guarda es el de la PÁGINA, no el del usuario: es el que sirve
 * para publicar, y no vence cuando deriva de un token de usuario de larga
 * duración. Instagram se publica con el token de su Página.
 */
export async function descubrirCuentas(
  userToken: string
): Promise<{ ok: true; cuentas: CuentaDescubierta[] } | { ok: false; error: string }> {
  const res = await fetch(
    `${GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(userToken)}`
  );
  const body = (await res.json().catch(() => ({}))) as {
    data?: {
      id: string;
      name: string;
      access_token: string;
      instagram_business_account?: { id: string; username?: string };
    }[];
    error?: { message?: string };
  };

  if (!res.ok) return { ok: false, error: body.error?.message || "No se pudieron leer las Páginas" };

  const cuentas: CuentaDescubierta[] = [];
  for (const page of body.data ?? []) {
    cuentas.push({
      platform: "facebook",
      externalId: page.id,
      displayName: page.name,
      accessToken: page.access_token,
    });

    // Solo las Páginas con un Instagram profesional ligado devuelven esto.
    if (page.instagram_business_account) {
      cuentas.push({
        platform: "instagram",
        externalId: page.instagram_business_account.id,
        displayName: page.instagram_business_account.username
          ? `@${page.instagram_business_account.username}`
          : `Instagram de ${page.name}`,
        // A propósito el token de la Página: Instagram se publica con él.
        accessToken: page.access_token,
      });
    }
  }

  return { ok: true, cuentas };
}
