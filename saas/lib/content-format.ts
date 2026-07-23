// Funciones puras del Content Agent: mapeo plataforma→formatos disponibles e
// instrucciones de generación, para las DOS etapas del wizard (libreto → salida por
// plataforma). CERO dependencias de runtime.ts, admin.ts, ni de content-drafts.ts /
// content-outputs.ts a propósito — esto es lo que runtime.ts importa para inyectar el
// bloque correspondiente al system prompt; si este archivo importara de vuelta algo que
// depende de runtime.ts (como generateDraft/generateOutput, que sí importan runAgent),
// se armaría un ciclo de imports.

export type Platform = "linkedin" | "twitter" | "tiktok" | "instagram" | "facebook";
export type ContentFormat =
  | "post"
  | "video_script"
  | "avatar_video"
  | "generative_clip"
  | "template_image"
  | "template_video";

export const ALL_PLATFORMS: Platform[] = ["linkedin", "twitter", "tiktok", "instagram", "facebook"];
export const ALL_FORMATS: ContentFormat[] = [
  "post",
  "video_script",
  "avatar_video",
  "generative_clip",
  "template_image",
  "template_video",
];

// LinkedIn y Twitter/X son texto: el entregable es un post (o una imagen con texto
// corto encima, gratis, self-hosted). TikTok/Instagram/Facebook son video — el LLM no
// genera video, así que ahí el entregable base siempre es un guion (video_script), que
// opcionalmente se manda a un proveedor externo pago (avatar_video vía HeyGen,
// generative_clip vía Kling) o se renderiza gratis self-hosted (template_video, mismo
// guion convertido en un slideshow animado con Playwright — ver
// lib/video-providers/template-render.ts). template_image también es gratis y sirve
// para cualquier plataforma, no solo las de video.
export const PLATFORM_FORMATS: Record<Platform, ContentFormat[]> = {
  linkedin: ["post", "template_image"],
  twitter: ["post", "template_image"],
  tiktok: ["video_script", "avatar_video", "generative_clip", "template_video", "template_image"],
  instagram: ["video_script", "avatar_video", "generative_clip", "template_video", "template_image"],
  facebook: ["video_script", "avatar_video", "generative_clip", "template_video", "template_image"],
};

export function isPlatform(v: string): v is Platform {
  return (ALL_PLATFORMS as string[]).includes(v);
}

export function isContentFormat(v: string): v is ContentFormat {
  return (ALL_FORMATS as string[]).includes(v);
}

export function formatsForPlatform(platform: Platform): ContentFormat[] {
  return PLATFORM_FORMATS[platform];
}

export function isFormatValidForPlatform(platform: Platform, format: ContentFormat): boolean {
  return PLATFORM_FORMATS[platform].includes(format);
}

const PLATFORM_LABEL: Record<Platform, string> = {
  linkedin: "LinkedIn",
  twitter: "Twitter/X",
  tiktok: "TikTok",
  instagram: "Instagram",
  facebook: "Facebook",
};

/**
 * Instrucciones de la ETAPA 1 (libreto): platform-agnóstico a propósito — el objetivo es
 * definir el mensaje central antes de pensar en ningún canal. Pide un JSON con
 * key_message/talking_points/hashtags/cta que después alimenta buildContentFormatInstructions
 * en la etapa 2, ya sea para un post o para un guion de video.
 */
export function buildDraftInstructions(objective: string): string {
  return `## Generá un libreto (etapa 1: el mensaje, todavía sin plataforma)

El objetivo del cliente es: ${objective}

Tu tarea acá NO es escribir un post ni un guion todavía — es definir el MENSAJE CENTRAL,
antes de pensar en ninguna plataforma específica. Ese mensaje se va a adaptar después a
LinkedIn, TikTok, o lo que el cliente elija, así que tiene que servir como base para
cualquiera de esos formatos, no estar ya escrito como un post.

Definí:
1. key_message: una frase que resume el mensaje central.
2. talking_points: 3 a 5 puntos concretos a cubrir (van a servir tanto para armar
   párrafos de un post como escenas de un guion de video — no los escribas como oraciones
   ya pulidas para redes, son la materia prima).
3. hashtags: 2 a 4 hashtags relevantes.
4. cta: un llamado a la acción corto (o "" si no aplica para este objetivo).

Devolvé SOLO un JSON válido (sin \`\`\`, sin texto alrededor) con esta estructura exacta:
{
  "key_message": "...",
  "talking_points": ["punto 1", "punto 2", "punto 3"],
  "hashtags": ["hashtag1", "hashtag2"],
  "cta": "..."
}`;
}

export type ApprovedDraftContext = {
  keyMessage: string;
  talkingPoints: string;
  hashtags: string;
  cta: string;
};

function draftContextBlock(draft?: ApprovedDraftContext): string {
  if (!draft) return "";
  return `## Libreto ya aprobado por el cliente — adaptalo, no inventes contenido nuevo

Mensaje central: ${draft.keyMessage}
Puntos a cubrir: ${draft.talkingPoints}
Hashtags sugeridos: ${draft.hashtags}
Llamado a la acción: ${draft.cta || "(sin CTA específico)"}

`;
}

/**
 * Instrucciones de la ETAPA 2 (salida por plataforma), inyectadas al system prompt por
 * runtime.ts, condicionadas por plataforma/formato en código — no por lo que tenga
 * guardado cada agente en su template (agent_prompts.system_prompt es una copia por
 * agente hecha al crearlo, no una referencia viva a DEFAULT_PROMPTS), así funciona igual
 * para agentes creados antes o después de este cambio.
 *
 * `draft`, si viene, antepone el libreto ya aprobado (etapa 1) para que el LLM lo adapte
 * en vez de inventar contenido nuevo — es el caso normal del wizard. Sin `draft` el bloque
 * queda igual que antes (usado por los tests existentes con la firma de 2 argumentos).
 *
 * video_script, avatar_video, generative_clip y template_video piden EXACTAMENTE el
 * mismo guion al LLM — la diferencia entre esos cuatro formatos ocurre después, en
 * código (content-outputs.ts decide si el guion se guarda tal cual, se manda a un
 * proveedor externo pago, o se renderiza gratis self-hosted). Solo template_image pide
 * una forma de JSON distinta (más corta, pensada para texto ENCIMA de una imagen, no
 * un post ni una escena de video).
 */
export function buildContentFormatInstructions(
  platform: Platform,
  format: ContentFormat,
  draft?: ApprovedDraftContext
): string {
  const label = PLATFORM_LABEL[platform];
  const context = draftContextBlock(draft);

  if (format === "post") {
    const limitNote =
      platform === "twitter"
        ? "Twitter/X: hasta 280 caracteres, directo, sin relleno."
        : "LinkedIn: hasta ~3000 caracteres, tono profesional, párrafos cortos, cerrar con una pregunta o llamado a la acción si aplica.";

    return `${context}## Formato de salida para ${label} (post de texto)

Esta plataforma es de texto, no de video: el entregable es un post completo, listo para
publicar tal cual, no un resumen ni una idea.

${limitNote}

Devolvé SOLO un JSON válido (sin \`\`\`, sin texto alrededor) con esta estructura exacta:
{
  "body": "el post completo, listo para copiar y pegar",
  "hashtags": ["hashtag1", "hashtag2"]
}`;
  }

  if (format === "template_image") {
    return `${context}${buildImageCardInstructions(label)}`;
  }

  if (format === "template_video") {
    return `${context}${buildVideoCompositionInstructions(label)}`;
  }

  // video_script / avatar_video / generative_clip: siguen pidiendo un GUION (no una
  // composición). template_video se separó arriba porque ahora se renderiza self-hosted a
  // partir de una composición HTML que escribe el propio modelo, no de este guion.
  return `${context}## Formato de salida para ${label} (guion de video)

Esta plataforma es de video, no de texto. Vos sos un modelo de lenguaje: NO podés
generar un video. Tu entregable NO es un post — es un GUION que se va a usar para
producir el video (filmado por una persona, o generado por un proveedor externo a
partir de este guion).

El guion tiene que tener:
1. Un HOOK inicial (primeros 1-3 segundos): lo que engancha antes de que el espectador
   se vaya.
2. Escenas numeradas. Cada escena describe QUÉ SE VE (acción, plano, lugar) y QUÉ SE DICE
   (diálogo o narración), y sugiere el texto en pantalla si aporta.
3. Duración total sugerida acorde a la plataforma: 15-60 segundos.
4. Un caption corto APARTE del guion, para el pie del video (no lo grita nadie a cámara).

Devolvé SOLO un JSON válido (sin \`\`\`, sin texto alrededor) con esta estructura exacta:
{
  "hook": "qué se ve/dice en los primeros segundos",
  "scenes": [
    { "number": 1, "visual": "qué se ve en esta escena", "dialogue": "qué se dice o narra", "on_screen_text": "texto sugerido en pantalla, o \\"\\" si no aplica" }
  ],
  "caption": "caption corto para el pie del video, con gancho y llamado a la acción",
  "hashtags": ["hashtag1", "hashtag2"]
}`;
}

// ── Contratos de composición (el modelo escribe el HTML/CSS que se renderiza) ──────
// template_video y template_image dejaron de pedir un JSON de texto: ahora el modelo
// —kimi-k2.6, un modelo de razonamiento— escribe directamente la pieza como HTML/CSS
// (+ GSAP en el caso del video). Así cada pieza puede tener su propio color, layout y
// motion en vez del slideshow de un solo color que hacía el renderer viejo. El parseo,
// la validación y el fallback viven en lib/video-providers/composition.ts.

/**
 * Salida por MARCADORES (no JSON): meter un documento HTML entero dentro de un string
 * JSON escapado es una fuente inagotable de comillas rotas. Los marcadores parsean con un
 * split y toleran texto alrededor.
 */
export function buildVideoCompositionInstructions(label: string): string {
  return `## Formato de salida para ${label} (VIDEO vertical, lo escribís vos como HTML)

Vas a ENTREGAR el video como una composición HTML+CSS+GSAP que un motor headless renderiza
a MP4. No es un guion ni un JSON: es el documento HTML completo de la pieza, y tenés
libertad creativa total sobre color, tipografía, layout y animación — aprovechala para que
cada pieza se sienta distinta y con vida (NO uses siempre el mismo color ni solo fades).

Reglas OBLIGATORIAS del motor (si faltan, no renderiza):
1. Lienzo vertical 1080×1920. Incluí <meta data-composition-id="promo" data-width="1080" data-height="1920">.
2. Cargá GSAP con <script src="./gsap.min.js"></script> (ruta local exacta — NO uses un CDN).
3. Cada bloque de texto/elemento temporizado va con class="clip" y arranca en visibility:hidden.
   El motor prende/apaga la visibilidad según data-start/data-duration — vos NUNCA toques visibility.
4. Poné data-start (segundo en que aparece) y data-duration (cuánto dura) en cada .clip, y data-track-index (entero, mayor = más al frente).
5. Creá UNA timeline pausada y registrala así (la clave DEBE ser "promo"):
   var tl = gsap.timeline({paused:true}); ... window.__timelines = window.__timelines || {}; window.__timelines["promo"] = tl;
6. Animá SOLO propiedades visuales (opacity, transform, color) con la timeline.
7. Prohibido cualquier recurso remoto (imágenes, fuentes, videos por http). Solo CSS y ./gsap.min.js. Usá formas/SVG y fuentes del sistema (Arial/Helvetica).

FONDO — lo pone el sistema, vos NO:
- Detrás de tu contenido, el sistema compone automáticamente una FOTO real relacionada con el
  tema, con un degradé oscuro encima para que el texto se lea. Vos diseñás solo el PRIMER PLANO.
- Por eso NO pintes un fondo opaco a pantalla completa (nada de body/#stage con background sólido
  que tape la foto). Dejá el fondo transparente; podés usar tu propio degradé sutil semi-transparente si querés.
- Declará en ===PHOTO_QUERY=== 2 a 4 palabras (en español) que describan la foto de fondo ideal
  para este tema (ej: "oficina contable", "restaurante comida", "gente entrenando gimnasio").

DURACIÓN — muy importante:
- Elegí una duración total de 10 a 18 segundos y declála en el bloque ===DURATION=== (solo el número, en segundos).
- Tu timeline (las animaciones) tiene que cubrir EXACTAMENTE esa duración de punta a punta.
  El último elemento debe seguir en pantalla hasta el final: NO dejes segundos finales vacíos
  (un video que dura 15s con el texto terminando en el 8 se ve roto).

Enriquecé lo visual (que no sea solo texto sobre un color):
- Incluí gráficos SVG INLINE (íconos line-art, formas, ilustraciones simples) relacionados con
  el mensaje — el SVG va dentro del HTML, no es un recurso remoto, así que sí se puede.
- Animalos junto con el texto (que entren con scale/rotación/trazo).
- Usá easing real (power3.out, back.out), un color de acento, textura de fondo (patrón de
  puntos/líneas con CSS), y jerarquía tipográfica (kicker chico + titular grande).

Devolvé EXACTAMENTE estos cinco bloques, en este orden, con estos marcadores literales:

===HTML===
<!doctype html> ... </html>   (el documento completo, primer plano sobre fondo transparente)
===DURATION===
14
===PHOTO_QUERY===
oficina contable
===CAPTION===
caption corto para el pie del video, con gancho y CTA
===HASHTAGS===
hashtag1, hashtag2, hashtag3`;
}

export function buildImageCardInstructions(label: string): string {
  return `## Formato de salida para ${label} (IMAGEN, la escribís vos como HTML)

Vas a ENTREGAR una tarjeta gráfica como HTML+CSS que se captura a PNG. Tenés libertad
creativa total sobre color, tipografía y layout — que se vea como un buen post de diseño,
no un cartel plano de un solo color. NO se anima (es una imagen fija), así que no uses GSAP.

Reglas OBLIGATORIAS:
1. Lienzo 1080×1350 (formato feed 4:5). El <body> debe medir exactamente ese tamaño.
2. Todo el estilo inline o en un <style> — cero recursos remotos (sin imágenes/fuentes por http). Fuentes del sistema.
3. Texto corto y legible a simple vista: un titular grande (máx ~8 palabras) y a lo sumo una línea de apoyo.

Devolvé EXACTAMENTE estos tres bloques, con estos marcadores literales:

===HTML===
<!doctype html> ... </html>
===CAPTION===
una línea de apoyo/caption para el pie (puede ir vacía)
===HASHTAGS===
hashtag1, hashtag2`;
}
