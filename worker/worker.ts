import { randomUUID } from "node:crypto";
import { claimTurnJob, markDone, markFailed, reapStaleJobs } from "@/lib/queue/turnJobs";
import { processTurnJob } from "@/lib/queue/processTurn";
import { pollVideoGenerations, pollImageGenerations } from "@/lib/content-outputs";
import { pollPublishQueue } from "@/lib/social/publish";
import { contentEnabled } from "@/lib/features";

// Proceso persistente, SEPARADO del server web (`next start`) y pensado para correr en su
// propia instancia/VPS. Reemplaza el procesamiento síncrono de runAgent dentro del request
// del webhook: el webhook solo encola en `turn_jobs` y responde de inmediato; este loop
// reclama jobs a un ritmo controlado (WORKER_CONCURRENCY) para no saturar el LLM ni Postgres.
//
// Por qué vive en su propia carpeta (../worker) y no en saas/: el render de video
// (HyperFrames: Puppeteer + ffmpeg) satura todos los cores durante ~2 min. Si comparte host
// con Next, le roba CPU y las páginas se traban. Separándolo se puede desplegar y escalar el
// worker aparte del web. Reusa el código de saas/lib vía el alias `@/` (ver tsconfig.json),
// así no se duplica la lógica del agente.
//
// Tres cadencias distintas según el costo del trabajo:
//  - turn_jobs (chat): loop apretado por slot, ~1.5s — respuestas de WhatsApp/Telegram.
//  - imágenes (template_image): ~4s — un screenshot tarda 1-2s, no debe esperar detrás de un video.
//  - videos (template_video/HeyGen/Kling): ~20s — tardan minutos, no tiene sentido pollear rápido.

const WORKER_ID = `worker-${process.pid}-${randomUUID().slice(0, 8)}`;
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY) || 5;
const POLL_INTERVAL_MS = 1_500;
const REAP_INTERVAL_MS = 5 * 60_000;
// 6s (no 20s): un render tarda minutos, pero el poll rápido hace que el worker AGARRE la
// fila pronto y marque "iniciando" (render_progress=0), así la UI muestra que arrancó sin
// esperar. El guard anti-solape evita que se pisen mientras uno está en curso.
const VIDEO_POLL_INTERVAL_MS = 6_000;
const IMAGE_POLL_INTERVAL_MS = 4_000;
// Más espaciado que los otros: publicar no es interactivo (nadie mira la
// pantalla esperando) y cada tick puede pegarle a la API de Meta.
const PUBLISH_POLL_INTERVAL_MS = 15_000;

let shuttingDown = false;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runSlot(slotId: number): Promise<void> {
  const slotWorkerId = `${WORKER_ID}:${slotId}`;

  while (!shuttingDown) {
    const job = await claimTurnJob(slotWorkerId);

    if (!job) {
      await sleep(POLL_INTERVAL_MS);
      continue;
    }

    try {
      await processTurnJob(job);
      await markDone(job.id);
    } catch (err) {
      console.error(`[worker] Job ${job.id} (conversación ${job.conversation_id}) falló:`, err);
      await markFailed(job, err);
    }
  }
}

async function main(): Promise<void> {
  console.log(`[worker] ${WORKER_ID} arrancando con concurrencia ${CONCURRENCY}`);

  const reaper = setInterval(() => {
    reapStaleJobs().catch((err) => console.error("[worker] Error en reaper:", err));
  }, REAP_INTERVAL_MS);

  // Los tres loops de contenido no arrancan si el agente está desactivado: sin
  // esto el worker seguiría despertando cada pocos segundos a consultar tablas
  // que nadie escribe, y Playwright levantaría un navegador para nada.
  const contentOn = contentEnabled();
  if (!contentOn) {
    console.log("[worker] Agente de Contenido desactivado: no se levantan los polls de video, imagen ni publicación.");
  }

  const videoPoll = contentOn ? setInterval(() => {
    pollVideoGenerations().catch((err) => console.error("[worker] Error en poll de video:", err));
  }, VIDEO_POLL_INTERVAL_MS) : null;

  const imagePoll = contentOn ? setInterval(() => {
    pollImageGenerations().catch((err) => console.error("[worker] Error en poll de imagen:", err));
  }, IMAGE_POLL_INTERVAL_MS) : null;

  // Publicar un reel puede tardar minutos (Instagram procesa el video de su
  // lado), así que va en su propio intervalo y no atrás del de video.
  const publishPoll = contentOn ? setInterval(() => {
    pollPublishQueue().catch((err) => console.error("[worker] Error en poll de publicación:", err));
  }, PUBLISH_POLL_INTERVAL_MS) : null;

  const slots = Array.from({ length: CONCURRENCY }, (_, i) => runSlot(i));

  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    console.log(`[worker] ${signal} recibido: dejo de reclamar jobs nuevos, espero los en curso...`);
    shuttingDown = true;
    clearInterval(reaper);
    if (videoPoll) clearInterval(videoPoll);
    if (imagePoll) clearInterval(imagePoll);
    if (publishPoll) clearInterval(publishPoll);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  await Promise.all(slots);
  console.log("[worker] Todos los slots terminaron, saliendo.");
  process.exit(0);
}

main().catch((err) => {
  console.error("[worker] Error fatal:", err);
  process.exit(1);
});
