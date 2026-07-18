// Contrato común para proveedores de generación de video externos. Cada proveedor real
// (heygen.ts, kling.ts) implementa esto; content-pieces.ts solo conoce esta interfaz,
// nunca los detalles de la API de cada uno — agregar un proveedor nuevo es un archivo
// más acá, no un cambio estructural en el resto del sistema.

export type VideoProviderKey = "heygen" | "kling";

export type VideoGenRequest = {
  /** Para heygen: el texto que va a decir el avatar. Para kling: la descripción visual del clip. */
  script: string;
  durationSeconds: number;
};

export type VideoGenJob = {
  providerJobId: string;
};

export type VideoGenStatus =
  | { status: "pending" }
  | { status: "done"; videoUrl: string }
  | { status: "failed"; error: string };

export interface VideoProvider {
  readonly key: VideoProviderKey;
  start(req: VideoGenRequest): Promise<VideoGenJob>;
  checkStatus(providerJobId: string): Promise<VideoGenStatus>;
  /** Costo real del proveedor + margen, en créditos. No hace ninguna llamada de red. */
  estimateCredits(durationSeconds: number): number;
}

// Tarifa conservadora de venta de créditos (paquete de mayor volumen, saas/lib/plans.ts
// TOKEN_PACKS "tokens_100k": $70 / 100.000 = $0.0007/crédito). Usar la tarifa más barata
// que el cliente puede conseguir asegura que el margen se sostenga incluso para el
// comprador más grande.
export const USD_PER_CREDIT = 0.0007;

// Margen sobre el costo real del proveedor. Valor de arranque, no definitivo — a ajustar
// por el dueño del producto con datos reales de uso y de cuánto cuesta cada proveedor en
// la práctica (los precios publicados de HeyGen/Kling son de julio 2026 y cambian).
export const VIDEO_MARGIN_MULTIPLIER = 1.4;

export function usdToCredits(usd: number): number {
  return Math.ceil((usd * VIDEO_MARGIN_MULTIPLIER) / USD_PER_CREDIT);
}
