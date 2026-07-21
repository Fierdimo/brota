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
    return `${context}## Formato de salida para ${label} (imagen con texto)

El entregable es el TEXTO que va a ir superpuesto sobre una imagen generada
automáticamente (fondo con degradé de marca, sin foto real) — no un post largo ni un
guion. Tiene que ser corto y legible a simple vista, como un cartel.

1. headline: la idea central en máximo 8 palabras. Es lo más grande en la imagen.
2. subtext: una línea de apoyo, máximo 15 palabras (o "" si el headline alcanza solo).
3. hashtags: 2 a 4 hashtags relevantes.

Devolvé SOLO un JSON válido (sin \`\`\`, sin texto alrededor) con esta estructura exacta:
{
  "headline": "...",
  "subtext": "...",
  "hashtags": ["hashtag1", "hashtag2"]
}`;
  }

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
