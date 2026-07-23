// Cliente de Pexels (fotos de stock libres, licencia de uso comercial sin atribución
// obligatoria) para enriquecer los videos de contenido con una foto real de fondo.
//
// Diseño defensivo: NUNCA tira. Si falta PEXELS_API_KEY, no hay resultados, o la API falla,
// devuelve null y el caller sigue sin foto (el video igual se renderiza). Una foto es un
// "nice to have", no debe poder romper la generación.
//
// La descarga del binario ocurre en el worker (hyperframes-render), justo antes de renderizar,
// para que la composición la use como archivo local ./photo.jpg (el render es offline).

const PEXELS_SEARCH_URL = "https://api.pexels.com/v1/search";
const PEXELS_VIDEO_SEARCH_URL = "https://api.pexels.com/videos/search";

export type StockPhoto = {
  url: string; // URL directa al JPG (versión vertical)
  photographer: string;
  photographerUrl: string;
  alt: string;
};

// Un fondo de stock, foto o video. Los videos dan mucha más vida que una foto fija; por eso
// el pipeline prefiere video y sólo cae a foto si no hay clip vertical usable.
export type StockBackground =
  | ({ kind: "photo" } & StockPhoto)
  | ({ kind: "video"; url: string; photographer: string; photographerUrl: string; alt: string; durationSeconds: number });

type PexelsPhoto = {
  photographer: string;
  photographer_url: string;
  alt: string | null;
  src: { portrait?: string; large2x?: string; large?: string; original?: string };
};

/**
 * Busca una foto vertical para `query`. `locale` permite buscar en español (es-ES) — Pexels
 * lo soporta — así no hace falta traducir las keywords del libreto.
 */
export async function fetchStockPhoto(
  query: string,
  opts: { locale?: string } = {}
): Promise<StockPhoto | null> {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey) return null; // sin key configurada, simplemente no se usan fotos
  const q = query.trim();
  if (!q) return null;

  try {
    const params = new URLSearchParams({
      query: q,
      orientation: "portrait", // 9:16 para los videos verticales
      per_page: "1",
      size: "large",
    });
    if (opts.locale) params.set("locale", opts.locale);

    const res = await fetch(`${PEXELS_SEARCH_URL}?${params}`, {
      headers: { Authorization: apiKey },
    });
    if (!res.ok) {
      console.error(`[pexels] búsqueda falló (${res.status}) para "${q}"`);
      return null;
    }
    const data = (await res.json()) as { photos?: PexelsPhoto[] };
    const photo = data.photos?.[0];
    if (!photo) return null;

    // portrait ya viene recortada 9:16-ish; large2x es más grande pero horizontal. Preferimos
    // portrait para el encuadre vertical, con caídas por si acaso.
    const url = photo.src.portrait || photo.src.large2x || photo.src.large || photo.src.original;
    if (!url) return null;

    return {
      url,
      photographer: photo.photographer,
      photographerUrl: photo.photographer_url,
      alt: photo.alt || q,
    };
  } catch (err) {
    console.error(`[pexels] error buscando "${q}":`, err);
    return null;
  }
}

type PexelsVideoFile = { quality: string; file_type: string; width: number; height: number; link: string };
type PexelsVideo = {
  duration: number;
  user: { name: string; url: string };
  video_files: PexelsVideoFile[];
};

/**
 * Busca un CLIP vertical para `query`, con duración >= `minDurationS` (para cubrir el video
 * sin loopear) y resolución acotada (evita 4K: el download y la extracción de frames se
 * disparan). Devuelve null si no hay nada usable.
 */
export async function fetchStockVideo(
  query: string,
  opts: { locale?: string; minDurationS?: number } = {}
): Promise<Extract<StockBackground, { kind: "video" }> | null> {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey) return null;
  const q = query.trim();
  if (!q) return null;
  const minDur = opts.minDurationS ?? 8;

  try {
    const params = new URLSearchParams({ query: q, orientation: "portrait", per_page: "10", size: "medium" });
    if (opts.locale) params.set("locale", opts.locale);

    const res = await fetch(`${PEXELS_VIDEO_SEARCH_URL}?${params}`, { headers: { Authorization: apiKey } });
    if (!res.ok) {
      console.error(`[pexels] búsqueda de video falló (${res.status}) para "${q}"`);
      return null;
    }
    const data = (await res.json()) as { videos?: PexelsVideo[] };
    const videos = (data.videos ?? []).filter((v) => v.duration >= minDur);

    // Elegir: el primer clip (ya vienen por relevancia) con un mp4 vertical de altura
    // <= 1920 (nada de 4K). Se prefiere la mayor resolución dentro de ese tope.
    for (const v of videos) {
      const usable = v.video_files
        .filter((f) => f.file_type === "video/mp4" && f.height >= f.width && f.height <= 1920)
        .sort((a, b) => b.height - a.height)[0];
      if (usable) {
        return {
          kind: "video",
          url: usable.link,
          photographer: v.user?.name ?? "Pexels",
          photographerUrl: v.user?.url ?? "https://www.pexels.com",
          alt: q,
          durationSeconds: v.duration,
        };
      }
    }
    return null;
  } catch (err) {
    console.error(`[pexels] error buscando video "${q}":`, err);
    return null;
  }
}

/**
 * Fondo de stock para un video: prefiere un CLIP (más vida) y cae a FOTO si no hay clip
 * vertical usable. Null si no hay ni key ni resultados (el video se hace sin fondo de stock).
 */
export async function fetchStockBackground(
  query: string,
  opts: { locale?: string; minDurationS?: number } = {}
): Promise<StockBackground | null> {
  const video = await fetchStockVideo(query, opts);
  if (video) return video;
  const photo = await fetchStockPhoto(query, opts);
  return photo ? { kind: "photo", ...photo } : null;
}

/** Línea de crédito para el caption. Pexels no obliga atribución, pero es buena práctica. */
export function stockCreditLine(bg: StockBackground): string {
  const kind = bg.kind === "video" ? "Video" : "Foto";
  return `${kind === "Video" ? "🎬" : "📷"} ${kind}: ${bg.photographer} / Pexels`;
}
