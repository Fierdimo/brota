// Renderer de video basado en HyperFrames (@hyperframes/producer): HTML + GSAP → MP4.
// Reemplaza al slideshow artesanal de Playwright (template-render.ts) por un motor real
// de composición seekable: el agente de Content escribe una composición y este módulo la
// renderiza frame a frame y la codifica con ffmpeg. Corre en el worker (pollVideoGenerations),
// no en el request: un render de "high quality" tarda ~1-2 min, no encaja en un HTTP handler.
//
// Deps: puppeteer (baja su propio Chromium, no depende de Playwright) + ffmpeg/ffprobe.
// No hay ffmpeg en el sistema en prod, así que apuntamos el engine a los binarios que ya
// empaquetamos (ffmpeg-static / ffprobe-static) vía las env vars que lee
// @hyperframes/parsers/ff-binaries.

import { createRequire } from "node:module";
import { mkdtemp, writeFile, copyFile, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { AudioMood } from "./template-render";

const require = createRequire(import.meta.url);

// Raíz de saas resuelta desde la UBICACIÓN de este módulo, no desde process.cwd(): el worker
// corre desde ../worker, así que cwd ya no es saas/ y cualquier ruta basada en cwd (como los
// assets de audio) apuntaría al lugar equivocado. Este archivo vive en saas/lib/video-providers,
// así que ../.. es saas/.
const SAAS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// Resolución de binarios: idempotente y perezosa. No se pisa un override explícito del
// entorno (prod puede querer un ffmpeg del sistema con más codecs).
function ensureFfmpegBinaries(): void {
  if (!process.env.HYPERFRAMES_FFMPEG_PATH) {
    const ffmpegStatic = require("ffmpeg-static") as string | null;
    if (ffmpegStatic) process.env.HYPERFRAMES_FFMPEG_PATH = ffmpegStatic;
  }
  if (!process.env.HYPERFRAMES_FFPROBE_PATH) {
    const ffprobeStatic = require("ffprobe-static") as { path: string } | null;
    if (ffprobeStatic?.path) process.env.HYPERFRAMES_FFPROBE_PATH = ffprobeStatic.path;
  }
}

function gsapPath(): string {
  return require.resolve("gsap/dist/gsap.min.js");
}

function moodTrackPath(mood: AudioMood): string {
  return path.join(SAAS_ROOT, "assets", "audio", "moods", `${mood}.mp3`);
}

// Nombres de archivo que el HTML de la composición referencia con rutas relativas. El
// engine sirve el projectDir como raíz web, así que `./gsap.min.js` y `./audio.mp3`
// resuelven a estos archivos.
const GSAP_FILE = "gsap.min.js";
const AUDIO_FILE = "audio.mp3";
const BG_PHOTO_FILE = "bg.jpg"; // debe coincidir con PHOTO_ASSET_REF en composition.ts
const ENTRY_FILE = "index.html";

export const AUDIO_ASSET_REF = `./${AUDIO_FILE}`;

/** Baja una URL a un archivo local. No tira: si falla, loguea y sigue (se renderiza sin foto). */
async function downloadTo(url: string, dest: string): Promise<void> {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.error(`[hyperframes-render] no se pudo bajar el fondo (${res.status}): ${url}`);
      return;
    }
    await writeFile(dest, Buffer.from(await res.arrayBuffer()));
  } catch (err) {
    console.error(`[hyperframes-render] error bajando el fondo ${url}:`, err);
  }
}

/**
 * Renderiza una composición HyperFrames (HTML completo con timeline GSAP registrado en
 * window.__timelines) a un MP4 y devuelve el buffer. `audioMood`, si viene, copia la
 * pista correspondiente como ./audio.mp3 en el projectDir para que un `<audio src>` de la
 * composición la levante (el HTML tiene que incluir ese elemento — ver el contrato del
 * prompt; si no lo incluye, el video sale sin música, no falla).
 */
export async function renderCompositionToVideo(
  html: string,
  opts: {
    audioMood?: AudioMood | null;
    /** Foto de fondo (Pexels): se baja a ./bg.jpg en el projectDir para que la composición
     *  la use como recurso local. Si falla la descarga, se renderiza sin foto (no rompe). */
    backgroundPhotoUrl?: string | null;
    /** Avance del render 0-100. HyperFrames lo reporta frame a frame; el caller decide
     *  cada cuánto persistirlo (ver el throttle en pollVideoGenerations). */
    onProgress?: (percent: number, stage: string) => void;
  } = {}
): Promise<Buffer> {
  ensureFfmpegBinaries();
  // Import perezoso: @hyperframes/producer arrastra puppeteer y es pesado — no queremos
  // pagarlo al importar este módulo desde el request web, solo en el worker que renderiza.
  const { createRenderJob, executeRenderJob } = await import("@hyperframes/producer");

  const dir = await mkdtemp(path.join(tmpdir(), "hf-render-"));
  const outPath = path.join(dir, "out.mp4");
  try {
    await writeFile(path.join(dir, ENTRY_FILE), html);
    await copyFile(gsapPath(), path.join(dir, GSAP_FILE));

    if (opts.audioMood) {
      const track = moodTrackPath(opts.audioMood);
      if (existsSync(track)) await copyFile(track, path.join(dir, AUDIO_FILE));
    }

    if (opts.backgroundPhotoUrl) {
      await downloadTo(opts.backgroundPhotoUrl, path.join(dir, BG_PHOTO_FILE));
    }

    // best-effort: si el mix de audio falla (pista faltante/corrupta), degrada a video sin
    // música en vez de bloquear todo el render con un RenderQualityError. Un problema de
    // cama sonora no debe dejar la pieza colgada en "generando".
    const job = createRenderJob({ fps: 30, quality: "high", format: "mp4", strictness: "best-effort" });
    // job.progress ya viene en escala 0-100 (ver boundedProgress en el orquestador), NO 0-1.
    await executeRenderJob(job, dir, outPath, opts.onProgress
      ? (j) => opts.onProgress!(Math.max(0, Math.min(100, Math.round(j.progress ?? 0))), j.status)
      : undefined);
    return await readFile(outPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
