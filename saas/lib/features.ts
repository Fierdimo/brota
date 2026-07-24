/**
 * Interruptores de funcionalidad.
 *
 * Un solo lugar donde se decide qué está habilitado. La alternativa —chequear
 * `process.env` en cada ruta— se pudre: alguien agrega un endpoint nuevo, se
 * olvida del chequeo, y la función queda accesible por una puerta lateral.
 */

/**
 * El agente de Contenido y todo lo que cuelga de él: generación de piezas,
 * render de video/imagen y publicación en redes.
 *
 * **Apagado por defecto.** Es la parte más pesada del producto (más código que
 * LeadGen y Soporte juntos) y la única que depende de aprobaciones de terceros:
 * los proveedores de video se cobran por pieza, y publicar exige Business
 * Verification y App Review de Meta. Se apagó para concentrar el esfuerzo en
 * los dos agentes que se pueden vender sin esperar a nadie.
 *
 * El código NO se borró: queda entero, esperando que se retome. Para
 * reactivarlo alcanza con `CONTENT_AGENT_ENABLED=true`.
 *
 * Ojo: apagar el flag no aliviana el deploy. Playwright (un navegador entero) y
 * GSAP siguen instalados porque el código que los usa sigue ahí. Si el objetivo
 * también era achicar la imagen, eso exige borrar, no apagar.
 */
export function contentEnabled(): boolean {
  return process.env.CONTENT_AGENT_ENABLED === "true";
}

/** Mensaje único, para que todas las puertas cerradas digan lo mismo. */
export const CONTENT_DISABLED_MESSAGE =
  "El agente de Contenido está desactivado en esta versión.";
