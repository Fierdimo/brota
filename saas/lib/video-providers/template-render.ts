// Screenshot self-hosted (Playwright) para template_image + heurística de audio mood.
//
// El video dejó de vivir acá: template_video ahora se renderiza con HyperFrames
// (lib/video-providers/hyperframes-render.ts) a partir de una composición HTML+GSAP que
// escribe el propio modelo. Lo que queda es (1) capturar a PNG el HTML de una tarjeta de
// imagen (el modelo también la escribe ahora — ver lib/video-providers/composition.ts) y
// (2) la heurística de mood de audio, que sigue eligiendo la cama sonora del video según
// el rubro del negocio.
//
// El browser de Playwright es un singleton de módulo para no relanzar Chromium en cada
// captura (Next/worker son procesos de larga duración).

import { chromium, type Browser } from "playwright";

let browserPromise: Promise<Browser> | null = null;

function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true });
  }
  return browserPromise;
}

/**
 * Captura un documento HTML completo a PNG en las dimensiones dadas. El HTML lo escribe el
 * Content Agent (o el fallback de composition.ts); acá solo se rasteriza. `clip` fuerza el
 * tamaño exacto aunque el body mida distinto, así el PNG siempre sale con el aspecto pedido.
 */
export async function renderHtmlToImage(
  html: string,
  dims: { width: number; height: number }
): Promise<Buffer> {
  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: dims });
  try {
    await page.setContent(html, { waitUntil: "load" });
    return await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: dims.width, height: dims.height } });
  } finally {
    await page.close();
  }
}

// ── Audio mood (cama sonora del video) ─────────────────────────
// Cada mood es una pista real CC0 en assets/audio/moods/<mood>.mp3 (ver CREDITS.md).
// hyperframes-render la copia al projectDir y la composición la levanta con un <audio>.
export type AudioMood = "ambient" | "upbeat" | "playful" | "minimal";
export const ALL_AUDIO_MOODS: AudioMood[] = ["ambient", "upbeat", "playful", "minimal"];

export function isAudioMood(v: string): v is AudioMood {
  return (ALL_AUDIO_MOODS as string[]).includes(v);
}

const UPBEAT_KEYWORDS = [
  "restaurant", "comida", "food", "gimnas", "fitness", "deporte", "bar", "cerveza",
  "moda", "ropa", "tienda", "retail", "ecommerce", "e-commerce", "belleza", "spa", "peluquer", "salon",
];
const PLAYFUL_KEYWORDS = [
  "niñ", "kids", "juguet", "helad", "dulce", "candy", "fiesta", "cumplea", "juego", "divers", "entreten",
];
const MINIMAL_KEYWORDS = ["tech", "software", "saas", " app", "startup", "desarroll"];

/**
 * Heurística por palabras clave sobre el business_type (texto libre) — sugerencia por
 * defecto, no clasificación exacta; por eso el wizard igual deja elegir el mood a mano.
 */
export function suggestAudioMood(businessType: string | null | undefined): AudioMood {
  const t = (businessType || "").toLowerCase();
  if (PLAYFUL_KEYWORDS.some((k) => t.includes(k))) return "playful";
  if (UPBEAT_KEYWORDS.some((k) => t.includes(k))) return "upbeat";
  if (MINIMAL_KEYWORDS.some((k) => t.includes(k))) return "minimal";
  return "ambient";
}
