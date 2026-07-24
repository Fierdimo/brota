import { META_FATAL_CODES, type PublishRequest, type PublishResult, type SocialPublisher } from "./types";

/**
 * Publicación en Facebook Pages e Instagram.
 *
 * Están juntos porque comparten la Graph API y el mismo OAuth: con Facebook
 * Login se obtienen los dos, y separarlos habría duplicado el manejo de errores
 * y de tokens sin ganar nada.
 *
 * Documentación verificada (julio 2026):
 *   https://developers.facebook.com/docs/pages-api/posts
 *   https://developers.facebook.com/docs/instagram-platform/content-publishing/
 */

const GRAPH = "https://graph.facebook.com/v21.0";

type GraphError = { error?: { message?: string; code?: number; error_subcode?: number } };

async function graph(
  path: string,
  params: Record<string, string>
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string; retryable: boolean }> {
  let res: Response;
  try {
    res = await fetch(`${GRAPH}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params),
    });
  } catch (e) {
    // No llegamos a hablar con Meta: eso sí se reintenta.
    return { ok: false, error: e instanceof Error ? e.message : "Error de red", retryable: true };
  }

  const body = (await res.json().catch(() => ({}))) as GraphError & Record<string, unknown>;

  if (!res.ok) {
    const code = body.error?.code;
    const msg = body.error?.message || `Graph API respondió ${res.status}`;
    // 5xx y 429 son transitorios; los códigos de token/permiso, no.
    const retryable =
      !(code && META_FATAL_CODES.has(code)) && (res.status >= 500 || res.status === 429);
    return { ok: false, error: msg, retryable };
  }

  return { ok: true, data: body };
}

// ── Facebook Page ────────────────────────────────────────────

export const facebookPublisher: SocialPublisher = {
  platform: "facebook",
  accepts: { text: true, image: true, video: true },

  async publish(req: PublishRequest): Promise<PublishResult> {
    const { accessToken, externalId, text, mediaUrl, mediaKind } = req;

    // Cada tipo va a un endpoint distinto y el campo del texto cambia de nombre:
    // `message` en posts y fotos, `description` en videos.
    const [path, extra] =
      mediaKind === "video" && mediaUrl
        ? [`/${externalId}/videos`, { file_url: mediaUrl, description: text }]
        : mediaKind === "image" && mediaUrl
          ? [`/${externalId}/photos`, { url: mediaUrl, message: text }]
          : [`/${externalId}/feed`, { message: text }];

    const r = await graph(path, { ...extra, access_token: accessToken });
    if (!r.ok) return { ok: false, error: r.error, retryable: r.retryable };

    const id = (r.data.id ?? r.data.post_id) as string | undefined;
    return id
      ? { ok: true, externalId: id }
      : { ok: false, error: "Meta no devolvió el id del post", retryable: false };
  },
};

// ── Instagram ────────────────────────────────────────────────

export const instagramPublisher: SocialPublisher = {
  platform: "instagram",
  // Instagram no permite publicar solo texto: siempre necesita una imagen o un video.
  accepts: { text: false, image: true, video: true },

  async publish(req: PublishRequest): Promise<PublishResult> {
    const { accessToken, externalId, text, mediaUrl, mediaKind } = req;

    if (!mediaUrl) {
      return {
        ok: false,
        error: "Instagram no acepta publicaciones sin imagen ni video.",
        retryable: false,
      };
    }

    // Paso 1: contenedor. Meta descarga el asset por su cuenta desde `mediaUrl`,
    // así que tiene que estar en una URL pública sin autenticación.
    const container = await graph(`/${externalId}/media`, {
      ...(mediaKind === "video"
        ? { media_type: "REELS", video_url: mediaUrl }
        : { image_url: mediaUrl }),
      caption: text,
      access_token: accessToken,
    });
    if (!container.ok) return { ok: false, error: container.error, retryable: container.retryable };

    const creationId = container.data.id as string | undefined;
    if (!creationId) {
      return { ok: false, error: "Instagram no devolvió el id del contenedor", retryable: false };
    }

    // Los videos se procesan del lado de Meta: publicar antes de que termine
    // devuelve error. Se espera a que el contenedor quede FINISHED.
    if (mediaKind === "video") {
      const listo = await esperarContenedor(creationId, accessToken);
      if (!listo.ok) return listo;
    }

    // Paso 2: publicar el contenedor.
    const pub = await graph(`/${externalId}/media_publish`, {
      creation_id: creationId,
      access_token: accessToken,
    });
    if (!pub.ok) return { ok: false, error: pub.error, retryable: pub.retryable };

    const id = pub.data.id as string | undefined;
    return id
      ? { ok: true, externalId: id }
      : { ok: false, error: "Instagram no devolvió el id de la publicación", retryable: false };
  },
};

/**
 * Espera a que Instagram termine de procesar un contenedor de video.
 *
 * Se consulta en vez de dormir un rato fijo: un reel corto puede estar listo en
 * segundos y uno largo tardar minutos, y un sleep fijo o falla con los largos o
 * pierde tiempo con los cortos.
 */
async function esperarContenedor(
  creationId: string,
  accessToken: string,
  maxIntentos = 20
): Promise<{ ok: true } | { ok: false; error: string; retryable: boolean }> {
  for (let i = 0; i < maxIntentos; i++) {
    await new Promise((r) => setTimeout(r, 3000));

    const res = await fetch(
      `${GRAPH}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(accessToken)}`
    ).catch(() => null);
    if (!res) continue; // fallo de red puntual: se reintenta en la próxima vuelta

    const body = (await res.json().catch(() => ({}))) as { status_code?: string; status?: string };
    if (body.status_code === "FINISHED") return { ok: true };
    if (body.status_code === "ERROR") {
      return { ok: false, error: body.status || "Instagram no pudo procesar el video", retryable: false };
    }
  }

  // Se agotó la espera: el contenedor puede seguir procesándose, así que
  // reintentar el turno entero es razonable.
  return { ok: false, error: "Instagram tardó demasiado en procesar el video", retryable: true };
}
