// Contrato, parseo, validación y FALLBACK de las composiciones que escribe el Content
// Agent. La decisión de producto (ver 9-plan-agentes / conversación de migración): el LLM
// —un modelo de razonamiento, kimi-k2.6— genera el HTML/CSS+GSAP de cada pieza, para que
// el output tenga vida y variedad real (colores, layouts, motion distintos por pieza) en
// vez del slideshow de un solo color que hacía el renderer viejo.
//
// El riesgo de dejar que un LLM escriba el HTML que después renderiza un headless Chrome es
// que devuelva algo roto o que no siga el contrato de HyperFrames (sin timeline registrado,
// sin dimensiones, con `visibility` tocado a mano) → el render falla o se cuelga. Este
// módulo lo acota en tres capas:
//   1. Un contrato explícito y con ejemplo completo en el prompt (COMPOSITION_CONTRACT).
//   2. validateComposition(): chequea los marcadores obligatorios antes de gastar el render.
//   3. Un fallback paramétrico lindo (buildFallbackVideoComposition / ...ImageCard): si el
//      LLM se sale del contrato, la pieza igual sale — nunca se queda "generando".
//
// CERO imports de runtime/admin/content-outputs a propósito (mismo motivo que content-format.ts):
// esto lo consume el prompt y el renderer, no puede depender de ellos.

import type { Platform, ContentFormat } from "@/lib/content-format";
import { AUDIO_ASSET_REF } from "./hyperframes-render";

// ── Dimensiones por plataforma ─────────────────────────────────
// Video: vertical 9:16 (TikTok/Reels/Shorts). Imagen: feed 4:5 (el formato que más
// pantalla ocupa en el scroll de IG/LinkedIn sin que lo recorten).
export const VIDEO_DIMENSIONS = { width: 1080, height: 1920 };
export const IMAGE_DIMENSIONS = { width: 1080, height: 1350 };

// ── Marcadores de salida ───────────────────────────────────────
// El LLM devuelve la composición como bloques con marcadores en vez de un JSON con el HTML
// adentro: meter un documento HTML entero como string escapado en JSON es una fuente
// interminable de comillas y saltos de línea mal escapados. Los marcadores parsean con un
// split trivial y toleran que el modelo agregue texto alrededor.
const M = {
  html: "===HTML===",
  caption: "===CAPTION===",
  hashtags: "===HASHTAGS===",
  duration: "===DURATION===",
  photoQuery: "===PHOTO_QUERY===",
} as const;

// Duración del video, en segundos. El audio que inyectamos y la parte visual TIENEN que durar
// lo mismo: HyperFrames toma la duración del elemento temporizado más largo, así que si el
// audio dura más que la animación, el video queda con segundos finales sin texto (el bug de
// "30s de video pero el texto solo 10s"). Por eso el modelo declara su duración y la usamos
// tanto para el audio como para el registro.
export const DEFAULT_COMPOSITION_DURATION_S = 15;
const MIN_DURATION_S = 8;
const MAX_DURATION_S = 25;

export function clampDuration(seconds: number | null | undefined): number {
  if (!seconds || !Number.isFinite(seconds)) return DEFAULT_COMPOSITION_DURATION_S;
  return Math.max(MIN_DURATION_S, Math.min(MAX_DURATION_S, Math.round(seconds)));
}

export type ParsedComposition = {
  html: string;
  caption: string;
  hashtags: string[];
  /** Duración declarada por el modelo (===DURATION===), o null si no la puso. */
  durationSeconds: number | null;
  /** Keywords para buscar la foto de fondo (===PHOTO_QUERY===), o "" si no las puso. */
  photoQuery: string;
};

function sectionBetween(raw: string, start: string, nextMarkers: string[]): string {
  const i = raw.indexOf(start);
  if (i === -1) return "";
  const from = i + start.length;
  let end = raw.length;
  for (const nm of nextMarkers) {
    const j = raw.indexOf(nm, from);
    if (j !== -1 && j < end) end = j;
  }
  return raw.slice(from, end).trim();
}

/** Nunca tira: si faltan marcadores devuelve strings vacíos y el caller decide el fallback. */
export function parseCompositionOutput(raw: string): ParsedComposition {
  const all = [M.html, M.caption, M.hashtags, M.duration, M.photoQuery];
  const othersOf = (self: string) => all.filter((m) => m !== self);

  let html = sectionBetween(raw, M.html, othersOf(M.html));
  // Defensa: el modelo a veces envuelve el HTML en ```html … ``` a pesar del contrato.
  html = html.replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/i, "").trim();

  const caption = sectionBetween(raw, M.caption, othersOf(M.caption));
  const hashtagsRaw = sectionBetween(raw, M.hashtags, othersOf(M.hashtags));
  const hashtags = hashtagsRaw
    .split(/[,\s]+/)
    .map((h) => h.replace(/^#/, "").trim())
    .filter(Boolean);

  const durationRaw = sectionBetween(raw, M.duration, othersOf(M.duration));
  const durationMatch = durationRaw.match(/\d+/);
  const durationSeconds = durationMatch ? parseInt(durationMatch[0], 10) : null;

  const photoQuery = sectionBetween(raw, M.photoQuery, othersOf(M.photoQuery)).replace(/[\r\n]+/g, " ").trim();

  return { html, caption, hashtags, durationSeconds, photoQuery };
}

// ── Validación del contrato ────────────────────────────────────
// Chequeos baratos que atrapan el 99% de las salidas rotas SIN levantar un browser. No
// intenta validar que el HTML sea semánticamente perfecto (para eso está el render y su
// fallback), solo que estén las piezas sin las cuales HyperFrames no renderiza nada.

export type CompositionKind = "video" | "image";

export function validateComposition(html: string, kind: CompositionKind): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!html || html.length < 200) errors.push("HTML vacío o demasiado corto");
  if (!/<html[\s>]/i.test(html)) errors.push("Falta <html>");
  if (!/<\/body>\s*<\/html>/i.test(html.replace(/\s+$/g, "") + "")) {
    if (!/<\/html>/i.test(html)) errors.push("Falta </html> de cierre");
  }

  if (kind === "video") {
    // Contrato HyperFrames: sin timeline registrado no hay seek → no hay render.
    if (!/window\.__timelines/.test(html)) errors.push("No registra window.__timelines (timeline GSAP obligatorio)");
    if (!/gsap\.timeline/.test(html)) errors.push("No crea una timeline GSAP");
    if (!/data-composition-id/.test(html)) errors.push("Falta <meta data-composition-id>");
    if (!/gsap\.min\.js/.test(html)) errors.push("No incluye el script local de gsap (./gsap.min.js)");
    // Peligro de contrato: HyperFrames maneja visibility de los .clip. Si el modelo pone
    // visibility en un script se pelea con el runtime. No lo bloqueamos, pero lo anotamos.
  }

  // Recursos remotos: el render corre offline (projectDir servido local). Cualquier http(s)
  // en src/href que no sea gsap va a fallar la descarga o colgar el frame.
  const remote = [...html.matchAll(/(?:src|href)\s*=\s*["'](https?:\/\/[^"']+)["']/gi)]
    .map((m) => m[1])
    .filter((u) => !/gsap/.test(u));
  if (remote.length > 0) errors.push(`Referencia recursos remotos (no permitido en render offline): ${remote[0]}`);

  return { ok: errors.length === 0, errors };
}

// ── Inyección de audio ─────────────────────────────────────────
// El audio lo controlamos nosotros (mood elegido en el wizard), no el LLM: es más
// confiable y ya teníamos la feature. Si la composición no trae un <audio>, le insertamos
// uno antes de </body> apuntando al ./audio.mp3 que hyperframes-render copió al projectDir.
export function ensureAudioElement(html: string, durationSeconds: number): string {
  if (/<audio[\s>]/i.test(html)) return html; // el LLM ya puso uno; respetamos
  const audioTag =
    `<audio data-start="0" data-duration="${durationSeconds}" data-track-index="9" ` +
    `data-volume="0.35" src="${AUDIO_ASSET_REF}"></audio>`;
  if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${audioTag}\n</body>`);
  return html + audioTag;
}

// ── Fallback determinista ──────────────────────────────────────
// Cuatro temas para que el fallback tampoco sea monocromático. Se elige por hash estable
// del mensaje (mismo libreto → mismo tema, sin Math.random que además rompería el render
// determinista de HyperFrames).
type Theme = { a: string; b: string; c: string; accent: string; ink: string };
const THEMES: Theme[] = [
  { a: "#0e7a5f", b: "#0b6350", c: "#0a3d2e", accent: "#8ff0d0", ink: "#ffffff" }, // marca (verde)
  { a: "#1e3a8a", b: "#1e40af", c: "#0f172a", accent: "#93c5fd", ink: "#ffffff" }, // azul noche
  { a: "#7c2d12", b: "#9a3412", c: "#431407", accent: "#fdba74", ink: "#fff7ed" }, // terracota
  { a: "#4c1d95", b: "#5b21b6", c: "#2e1065", accent: "#c4b5fd", ink: "#faf5ff" }, // violeta
];

function stableIndex(seed: string, mod: number): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h % mod;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export type FallbackSpec = {
  keyMessage: string;
  talkingPoints: string[];
  hashtags: string[];
  cta: string;
  businessName: string;
};

// Íconos line-art (SVG inline, sin recursos externos) para darle "imagen" a cada slide sin
// depender de fotos remotas que el render offline no podría bajar. Se rota por slide.
const ICONS: string[] = [
  '<polyline points="3 17 9 11 13 15 21 7"/><polyline points="15 7 21 7 21 13"/>', // crecimiento
  '<path d="M20 6 9 17l-5-5"/>', // check
  '<path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5z"/>', // chat
  '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 16 14"/>', // reloj
  '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>', // destello
];

function iconSvg(i: number, color: string): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[i % ICONS.length]}</svg>`;
}

// ── Fondo (foto de stock o gradiente) ──────────────────────────
// El worker baja la foto de Pexels a este nombre en el projectDir; la composición la usa
// como recurso LOCAL (el render es offline). Si no hay foto, el fondo es un gradiente + textura.
export const PHOTO_ASSET_REF = "./bg.jpg";

/**
 * Capa de fondo, SIEMPRE presente detrás del contenido:
 *  - con foto: <img> a pantalla completa + degradé oscuro encima (para que el texto se lea).
 *  - sin foto: gradiente de marca + textura de puntos + glow (el look anterior).
 * z-index 0/1; el contenido va con z-index >= 10.
 */
function buildBackgroundLayer(photoFile: string | null, t: Theme): string {
  if (photoFile) {
    return `<img id="hf-bg" src="${photoFile}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0"/>
    <div id="hf-ov" style="position:absolute;inset:0;z-index:1;background:linear-gradient(180deg,rgba(0,0,0,.30) 0%,rgba(0,0,0,.45) 45%,rgba(0,0,0,.75) 100%)"></div>`;
  }
  return `<div id="hf-bg" style="position:absolute;inset:-10%;z-index:0;background:linear-gradient(135deg,${t.a} 0%,${t.b} 50%,${t.c} 100%)"></div>
    <div id="hf-dots" style="position:absolute;inset:0;z-index:0;opacity:.5;background-image:radial-gradient(rgba(255,255,255,.14) 3px,transparent 3px);background-size:60px 60px"></div>
    <div id="hf-glow" style="position:absolute;width:900px;height:900px;border-radius:50%;top:-200px;right:-200px;z-index:0;background:radial-gradient(circle,rgba(255,255,255,.22),transparent 65%)"></div>`;
}

/**
 * Inserta la capa de fondo detrás del contenido de una composición del LLM. El contrato le
 * pide al modelo NO pintar un fondo opaco (deja el canvas transparente); acá se fuerza igual
 * `html,body,#stage` transparentes y se empuja el contenido (.clip) por encima del overlay,
 * por si el modelo desobedece. Elige el tema por hash estable (para el caso sin foto).
 */
export function injectBackground(html: string, photoFile: string | null): string {
  const t = THEMES[stableIndex(html.slice(0, 200), THEMES.length)];
  const layer = buildBackgroundLayer(photoFile, t);
  const css = `<style>html,body,#stage{background:transparent !important}#stage>.clip,#stage>div.clip{z-index:10}</style>`;
  let out = html.includes("</head>") ? html.replace("</head>", `${css}</head>`) : `${css}${html}`;
  // Insertar la capa como primer hijo del #stage (o del body si no hay #stage).
  if (/<div[^>]*id=["']stage["'][^>]*>/i.test(out)) {
    out = out.replace(/(<div[^>]*id=["']stage["'][^>]*>)/i, `$1\n${layer}`);
  } else if (/<body[^>]*>/i.test(out)) {
    out = out.replace(/(<body[^>]*>)/i, `$1\n${layer}`);
  }
  return out;
}

/**
 * Composición de respaldo: un slideshow vertical con tema de color, textura de puntos, un
 * ícono SVG por slide, glow animado, y texto que entra con easing real (no fade plano).
 * Cumple el contrato de HyperFrames al pie, así que si el LLM falla, esto SIEMPRE renderiza.
 */
export function buildFallbackVideoComposition(
  spec: FallbackSpec,
  durationSeconds = DEFAULT_COMPOSITION_DURATION_S,
  photoFile: string | null = null
): string {
  const t = THEMES[stableIndex(spec.keyMessage || spec.businessName, THEMES.length)];
  const { width: W, height: H } = VIDEO_DIMENSIONS;

  const slides = [
    { kicker: spec.businessName || "", text: spec.keyMessage },
    ...spec.talkingPoints.slice(0, 3).map((p) => ({ kicker: "", text: p })),
    ...(spec.cta ? [{ kicker: "", text: spec.cta }] : []),
  ].filter((s) => s.text);

  const n = slides.length || 1;
  const per = durationSeconds / n;

  const slideDivs = slides
    .map(
      (s, i) => `
    <div id="s${i}" class="clip" data-start="${(i * per).toFixed(2)}" data-duration="${per.toFixed(2)}" data-track-index="2"
         style="display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:130px 100px;z-index:10">
      <div class="icon">${iconSvg(i, t.accent)}</div>
      ${s.kicker ? `<div class="kicker">${escapeHtml(s.kicker)}</div>` : ""}
      <div class="headline">${escapeHtml(s.text)}</div>
      <div class="bar"></div>
    </div>`
    )
    .join("\n");

  const tweens = slides
    .map((s, i) => {
      const t0 = i * per;
      // El tween del kicker solo si el slide tiene kicker: emitirlo igual hace que GSAP
      // avise "target not found" y ensucia el log (además de no hacer nada).
      const kickerTween = s.kicker
        ? `tl.fromTo("#s${i} .kicker",{opacity:0,y:40},{opacity:1,y:0,duration:0.6,ease:"power3.out"},${(t0 + 0.25).toFixed(2)});`
        : "";
      return `
      tl.fromTo("#s${i} .icon",{opacity:0,scale:0.5,rotate:-12},{opacity:1,scale:1,rotate:0,duration:0.7,ease:"back.out(1.7)"},${(t0 + 0.1).toFixed(2)});
      ${kickerTween}
      tl.fromTo("#s${i} .headline",{opacity:0,y:60},{opacity:1,y:0,duration:0.8,ease:"power3.out"},${(t0 + 0.4).toFixed(2)});
      tl.fromTo("#s${i} .bar",{scaleX:0},{scaleX:1,duration:0.7,ease:"power2.out"},${(t0 + 0.6).toFixed(2)});
      tl.to("#s${i}",{opacity:0,duration:0.4,ease:"power1.in"},${(t0 + per - 0.4).toFixed(2)});`;
    })
    .join("\n");

  return `<!doctype html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=${W}, height=${H}"/>
<meta data-composition-id="promo" data-width="${W}" data-height="${H}"/>
<script src="./gsap.min.js"></script>
<style>
  *{margin:0;padding:0;box-sizing:border-box;font-family:Arial,Helvetica,sans-serif}
  html,body{width:${W}px;height:${H}px;overflow:hidden;background:${t.c}}
  #stage{position:relative;width:${W}px;height:${H}px;overflow:hidden}
  .clip{position:absolute;inset:0;visibility:hidden}
  .icon{width:150px;height:150px;margin-bottom:48px}
  .icon svg{width:100%;height:100%}
  .kicker{font-size:34px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:${t.accent};margin-bottom:26px}
  .headline{font-size:88px;font-weight:900;line-height:1.1;color:${t.ink};text-shadow:0 8px 30px rgba(0,0,0,.35)}
  .bar{width:170px;height:10px;border-radius:5px;background:${t.accent};margin-top:42px;transform-origin:left center}
</style></head>
<body>
  <div id="stage">
    ${buildBackgroundLayer(photoFile, t)}
    ${slideDivs}
  </div>
  <script>
    var tl = gsap.timeline({paused:true});
    gsap.to("#hf-bg",{scale:1.15,duration:${durationSeconds},ease:"none"},0);
    ${photoFile ? "" : `gsap.to("#hf-glow",{x:-120,y:160,duration:${durationSeconds},ease:"sine.inOut",yoyo:true,repeat:1},0);`}
    ${tweens}
    window.__timelines = window.__timelines || {};
    window.__timelines["promo"] = tl;
  </script>
</body></html>`;
}

/** Tarjeta estática de respaldo para template_image (se screenshotea, no se anima). */
export function buildFallbackImageCard(spec: { headline: string; subtext: string; hashtags: string[] }): string {
  const t = THEMES[stableIndex(spec.headline, THEMES.length)];
  const { width: W, height: H } = IMAGE_DIMENSIONS;
  const tags = spec.hashtags.map((h) => `#${escapeHtml(h.replace(/^#/, ""))}`).join(" ");
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:${W}px;height:${H}px;display:flex;flex-direction:column;justify-content:center;
       padding:100px;font-family:Arial,Helvetica,sans-serif;color:${t.ink};
       background:radial-gradient(circle at 28% 18%,${t.a} 0%,${t.b} 46%,${t.c} 100%)}
  .headline{font-size:84px;font-weight:900;line-height:1.12;margin-bottom:34px;text-shadow:0 6px 24px rgba(0,0,0,.3)}
  .subtext{font-size:36px;font-weight:400;opacity:.9;line-height:1.35;margin-bottom:56px}
  .bar{width:150px;height:12px;border-radius:6px;background:${t.accent};margin-bottom:40px}
  .tags{font-size:27px;opacity:.65;color:${t.accent}}
</style></head><body>
  <div class="bar"></div>
  <div class="headline">${escapeHtml(spec.headline)}</div>
  ${spec.subtext ? `<div class="subtext">${escapeHtml(spec.subtext)}</div>` : ""}
  ${tags ? `<div class="tags">${tags}</div>` : ""}
</body></html>`;
}
