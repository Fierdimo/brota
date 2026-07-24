/**
 * Contrato común para publicar en redes.
 *
 * Mismo patrón que `video-providers`: el resto del sistema conoce solo esta
 * interfaz, así que sumar TikTok o LinkedIn es un archivo más acá y no un cambio
 * estructural. La cola (`lib/social/publish.ts`) no sabe nada de Meta.
 */

export type SocialPlatform = "facebook" | "instagram" | "tiktok" | "linkedin" | "twitter";

/** Lo que hay que publicar, ya resuelto: sin ids de base ni detalles nuestros. */
export type PublishRequest = {
  /** Token del proveedor, ya descifrado. */
  accessToken: string;
  /** Id de la cuenta en el proveedor: Page id, IG user id, etc. */
  externalId: string;
  /** Texto del post. En Instagram es el caption. */
  text: string;
  /**
   * URL pública del video o la imagen. Meta la descarga por su cuenta, así que
   * tiene que ser accesible sin autenticación — por eso los renders van al
   * bucket público de Supabase.
   */
  mediaUrl?: string | null;
  mediaKind?: "image" | "video" | null;
};

export type PublishResult =
  /** `externalId` es el id del post en la red: sirve para linkearlo después. */
  | { ok: true; externalId: string }
  /**
   * `retryable` separa "la red se cayó" de "el token está revocado". Reintentar
   * lo segundo no arregla nada y quema cuota de la API.
   */
  | { ok: false; error: string; retryable: boolean };

export interface SocialPublisher {
  readonly platform: SocialPlatform;
  /** Formatos que acepta. Publicar un video donde solo entra texto falla del lado del proveedor. */
  readonly accepts: { text: boolean; image: boolean; video: boolean };
  publish(req: PublishRequest): Promise<PublishResult>;
}

/**
 * Errores de Meta que NO se arreglan reintentando.
 *
 * 190 = token inválido o expirado; 200/10 = falta el permiso o el rol en la
 * Página; 803 = el objeto no existe. Reintentar cualquiera de esos es gastar
 * cuota para recibir el mismo error, y encima retrasa el aviso al usuario de que
 * tiene que reconectar la cuenta.
 */
export const META_FATAL_CODES = new Set([190, 200, 10, 803, 100]);
