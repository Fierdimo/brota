// Renderer self-hosted (Playwright + ffmpeg-static) para template_image/template_video.
// NO implementa la interfaz VideoProvider (./types.ts) a propósito: esa interfaz es para
// APIs HTTP externas con start()/checkStatus() asíncronos (HeyGen, Kling) — acá no hay
// ningún servidor remoto que consultar, el trabajo lo hace este mismo proceso. Se invoca
// directo: renderTemplateImage() desde content-outputs.ts (síncrono, dentro de
// generateOutput) y renderTemplateVideo() desde pollVideoGenerations (en el worker, porque
// grabar la duración real del video sí tarda ~20-30s).
//
// El browser de Playwright es un singleton de módulo (mismo patrón que getAdmin() en
// lib/admin.ts) para no relanzar Chromium en cada render. Next.js/worker corren como
// procesos Node de larga duración (no serverless), así que el costo de mantenerlo vivo
// se paga una sola vez por proceso.

import { chromium, type Browser } from "playwright";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";

// Mismos valores que --brand/--brand-hover en app/globals.css — no se puede importar CSS
// del front desde este contexto de servidor, así que se copian a mano. Si cambia la
// marca ahí, actualizar acá también.
const BRAND = "#0e7a5f";
const BRAND_DARK = "#0b6350";
const BRAND_DEEP = "#0a3d2e";

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function hashtagText(tags: string[]): string {
  return tags.map((h) => escapeHtml(h.startsWith("#") ? h : `#${h}`)).join(" ");
}

let browserPromise: Promise<Browser> | null = null;

function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true });
  }
  return browserPromise;
}

// ── Imagen estática (formato feed 4:5) ─────────────────────────

export type TemplateImageInput = {
  headline: string;
  subtext: string;
  hashtags: string[];
};

const IMAGE_WIDTH = 1080;
const IMAGE_HEIGHT = 1350;

export async function renderTemplateImage(input: TemplateImageInput): Promise<Buffer> {
  const html = `<!doctype html>
<html><head><meta charset="utf-8" /><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: ${IMAGE_WIDTH}px;
    height: ${IMAGE_HEIGHT}px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-start;
    padding: 90px;
    background: radial-gradient(circle at 30% 20%, ${BRAND} 0%, ${BRAND_DARK} 45%, ${BRAND_DEEP} 100%);
    font-family: "Segoe UI", Arial, sans-serif;
    color: #fff;
  }
  .headline { font-size: 78px; font-weight: 800; line-height: 1.15; margin-bottom: 36px; }
  .subtext { font-size: 34px; font-weight: 400; opacity: 0.88; line-height: 1.35; margin-bottom: 60px; }
  .hashtags { font-size: 26px; opacity: 0.6; }
</style></head>
<body>
  <div class="headline">${escapeHtml(input.headline)}</div>
  ${input.subtext ? `<div class="subtext">${escapeHtml(input.subtext)}</div>` : ""}
  ${input.hashtags.length ? `<div class="hashtags">${hashtagText(input.hashtags)}</div>` : ""}
</body></html>`;

  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width: IMAGE_WIDTH, height: IMAGE_HEIGHT } });
  try {
    await page.setContent(html, { waitUntil: "load" });
    return await page.screenshot({ type: "png" });
  } finally {
    await page.close();
  }
}

// ── Video: slideshow animado a partir del mismo guion que usan avatar_video/
// generative_clip (hook + escenas) — ver ScriptContent en content-outputs.ts. Se define
// un tipo local en vez de importarlo para no crear un ciclo content-outputs.ts ↔
// template-render.ts; estructuralmente es el mismo shape, así que el caller puede pasar
// un ScriptContent tal cual.

export type TemplateVideoScene = { number: number; visual: string; dialogue: string; on_screen_text: string };
export type TemplateVideoScript = { hook: string; scenes: TemplateVideoScene[] };

// Estilos de audio de fondo — no todo negocio quiere la misma cama sonora (un estudio
// contable y una heladería no se venden igual). Cada mood es una pista real (no
// sintetizada) tomada de OpenGameArt.org bajo licencia CC0 (uso comercial permitido, sin
// atribución obligatoria) — ver assets/audio/moods/CREDITS.md para la fuente y licencia
// exacta de cada archivo. Se guardan recortadas a ~30s en el repo; muxWithAmbientAudio las
// loopea con ffmpeg hasta cubrir la duración real del video.
export type AudioMood = "ambient" | "upbeat" | "playful" | "minimal";
export const ALL_AUDIO_MOODS: AudioMood[] = ["ambient", "upbeat", "playful", "minimal"];

export function isAudioMood(v: string): v is AudioMood {
  return (ALL_AUDIO_MOODS as string[]).includes(v);
}

// Volumen de mezcla por mood: "minimal" se pide bien de fondo (no competir con el
// mensaje), "upbeat"/"playful" un poco más presentes.
const MOOD_VOLUME: Record<AudioMood, number> = {
  ambient: 0.35,
  upbeat: 0.4,
  playful: 0.4,
  minimal: 0.15,
};

function moodTrackPath(mood: AudioMood): string {
  return path.join(process.cwd(), "assets", "audio", "moods", `${mood}.mp3`);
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
 * Heurística por palabras clave sobre el business_type que el dueño escribió al
 * configurar el agente (texto libre, no un enum) — es una sugerencia por defecto, no una
 * clasificación exacta; por eso el wizard igual deja elegir el mood a mano.
 */
export function suggestAudioMood(businessType: string | null | undefined): AudioMood {
  const t = (businessType || "").toLowerCase();
  if (PLAYFUL_KEYWORDS.some((k) => t.includes(k))) return "playful";
  if (UPBEAT_KEYWORDS.some((k) => t.includes(k))) return "upbeat";
  if (MINIMAL_KEYWORDS.some((k) => t.includes(k))) return "minimal";
  return "ambient";
}

const VIDEO_WIDTH = 1080;
const VIDEO_HEIGHT = 1920; // vertical 9:16, igual que HeyGen/Kling

function pct(seconds: number, total: number): string {
  return Math.min(100, Math.max(0, (seconds / total) * 100)).toFixed(2);
}

// Capas, de atrás para adelante:
//  1. .bg — el degradé de marca, con un Ken Burns (zoom lento) a lo largo de todo el
//     video, no por escena — así hay movimiento constante de fondo.
//  2. .shapes-layer — círculos translúcidos que flotan en loop infinito, independientes
//     del guion (no tiene sentido "ilustrar" contenido arbitrario del cliente con íconos
//     específicos; formas genéricas en movimiento sirven para cualquier guion).
//  3. .slide — el texto de cada escena, ya no tiene fondo propio (se ve el degradé +
//     formas detrás) y en vez de un fade in/out plano entra con transformY+scale — un
//     "pop" con movimiento, no solo opacidad.
export async function renderTemplateVideo(
  script: TemplateVideoScript,
  durationSeconds: number,
  mood: AudioMood = "ambient"
): Promise<Buffer> {
  const slideTexts = [script.hook, ...script.scenes.map((s) => s.on_screen_text || s.dialogue)].filter(Boolean);
  const n = slideTexts.length || 1;
  const perSlide = durationSeconds / n;
  const fade = Math.min(0.4, perSlide * 0.2);

  const keyframes = slideTexts
    .map((_, i) => {
      const start = i * perSlide;
      const end = (i + 1) * perSlide;
      const p0 = pct(start, durationSeconds);
      const p1 = pct(start + fade, durationSeconds);
      const p2 = pct(end - fade, durationSeconds);
      const p3 = pct(end, durationSeconds);
      return `@keyframes slide${i} {
        0% { opacity: 0; transform: translateY(50px) scale(0.94); }
        ${p0}% { opacity: 0; transform: translateY(50px) scale(0.94); }
        ${p1}% { opacity: 1; transform: translateY(0) scale(1); }
        ${p2}% { opacity: 1; transform: translateY(0) scale(1); }
        ${p3}% { opacity: 0; transform: translateY(-50px) scale(0.94); }
        100% { opacity: 0; transform: translateY(-50px) scale(0.94); }
      }`;
    })
    .join("\n");

  const slidesHtml = slideTexts
    .map(
      (text, i) => `<div class="slide" style="animation: slide${i} ${durationSeconds}s linear forwards;">
        <div class="slide-text">${escapeHtml(text)}</div>
      </div>`
    )
    .join("\n");

  const html = `<!doctype html>
<html><head><meta charset="utf-8" /><style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${VIDEO_WIDTH}px; height: ${VIDEO_HEIGHT}px; overflow: hidden; background: ${BRAND_DEEP}; position: relative; }

  .bg {
    position: absolute; inset: -6%;
    background: radial-gradient(circle at 30% 20%, ${BRAND} 0%, ${BRAND_DARK} 45%, ${BRAND_DEEP} 100%);
    animation: bgZoom ${durationSeconds}s ease-in-out forwards;
  }
  @keyframes bgZoom { from { transform: scale(1); } to { transform: scale(1.18); } }

  .shapes-layer { position: absolute; inset: 0; overflow: hidden; }
  .shape { position: absolute; border-radius: 50%; background: #ffffff; filter: blur(1px); }
  .shape-a { width: 460px; height: 460px; opacity: 0.10; top: -140px; left: -120px; animation: floatA 16s ease-in-out infinite; }
  .shape-b { width: 320px; height: 320px; opacity: 0.08; bottom: -100px; right: -80px; animation: floatB 13s ease-in-out infinite; }
  .shape-c { width: 220px; height: 220px; opacity: 0.12; top: 55%; right: 8%; animation: floatC 11s ease-in-out infinite; }
  .shape-d { width: 150px; height: 150px; opacity: 0.10; top: 15%; left: 12%; animation: floatD 9s ease-in-out infinite; }
  @keyframes floatA { 0%, 100% { transform: translate(0, 0) scale(1); } 50% { transform: translate(70px, 90px) scale(1.12); } }
  @keyframes floatB { 0%, 100% { transform: translate(0, 0) scale(1); } 50% { transform: translate(-60px, -70px) scale(1.15); } }
  @keyframes floatC { 0%, 100% { transform: translate(0, 0) rotate(0deg); } 50% { transform: translate(-50px, 60px) rotate(20deg); } }
  @keyframes floatD { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(40px, -50px); } }

  .slide {
    position: absolute; inset: 0;
    display: flex; align-items: center; justify-content: center;
    padding: 140px 120px;
    opacity: 0;
  }
  .slide-text {
    font-family: "Segoe UI", Arial, sans-serif;
    font-size: 64px; font-weight: 800; color: #fff; text-align: center; line-height: 1.3;
    text-shadow: 0 6px 24px rgba(0,0,0,0.35);
  }
  ${keyframes}
</style></head>
<body>
  <div class="bg"></div>
  <div class="shapes-layer">
    <div class="shape shape-a"></div>
    <div class="shape shape-b"></div>
    <div class="shape shape-c"></div>
    <div class="shape shape-d"></div>
  </div>
  ${slidesHtml}
</body></html>`;

  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width: VIDEO_WIDTH, height: VIDEO_HEIGHT } });
  const dir = await mkdtemp(path.join(tmpdir(), "brota-video-"));
  const webmPath = path.join(dir, "video.webm");
  const mp4Path = path.join(dir, "video.mp4");

  try {
    await page.setContent(html, { waitUntil: "load" });
    await page.screencast.start({ path: webmPath, size: { width: VIDEO_WIDTH, height: VIDEO_HEIGHT } });
    await page.waitForTimeout(durationSeconds * 1000 + 300);
    await page.screencast.stop();

    await muxWithAmbientAudio(webmPath, mp4Path, durationSeconds, mood);
    return await readFile(mp4Path);
  } finally {
    await page.close();
    await rm(dir, { recursive: true, force: true });
  }
}

// Pista real (assets/audio/moods/<mood>.mp3, ver CREDITS.md) loopeada con
// `-stream_loop -1` hasta cubrir el video entero — el archivo guardado dura ~30s pero el
// video puede durar más o menos, así que se loopea en vez de asumir una duración fija.
// `-shortest` corta la salida al largo del video (input 0), no al de la pista looppeada
// (que de otro modo sería "infinita").
function muxWithAmbientAudio(
  videoPath: string,
  outputPath: string,
  durationSeconds: number,
  mood: AudioMood
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) {
      reject(new Error("ffmpeg-static no está disponible en esta plataforma"));
      return;
    }

    const volume = MOOD_VOLUME[mood];
    const fadeSeconds = 1.5;
    const fadeOutStart = Math.max(fadeSeconds, durationSeconds - fadeSeconds);
    const filterComplex =
      `[1:a]volume=${volume},` +
      `afade=t=in:st=0:d=${fadeSeconds},afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeSeconds}[aout]`;

    const proc = spawn(ffmpegPath, [
      "-y",
      "-i", videoPath,
      "-stream_loop", "-1", "-i", moodTrackPath(mood),
      "-filter_complex", filterComplex,
      "-map", "0:v",
      "-map", "[aout]",
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "23",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-b:a", "128k",
      "-shortest",
      "-movflags", "faststart",
      outputPath,
    ]);
    let stderr = "";
    proc.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg salió con código ${code}: ${stderr.slice(-500)}`));
    });
  });
}
