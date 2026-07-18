import { randomUUID } from "node:crypto";
import { claimTurnJob, markDone, markFailed, reapStaleJobs } from "@/lib/queue/turnJobs";
import { processTurnJob } from "@/lib/queue/processTurn";
import { pollVideoGenerations } from "@/lib/content-outputs";

// Proceso persistente separado del server web (`next start`). Reemplaza el
// procesamiento síncrono de runAgent dentro del request del webhook: el webhook solo
// encola en `turn_jobs` y responde de inmediato; este loop reclama jobs a un ritmo
// controlado (WORKER_CONCURRENCY) para no saturar el LLM ni Postgres cuando llegan
// muchos eventos a la vez. Se corre con `npm run worker` (tsx, sin build step).
//
// También hace polling de generaciones de video en curso (Content Agent → HeyGen/Kling):
// esos jobs tardan minutos, no segundos, así que no encajan en el loop de turn_jobs
// (pensado para turnos de chat) — un segundo intervalo, más espaciado, alcanza.

const WORKER_ID = `worker-${process.pid}-${randomUUID().slice(0, 8)}`;
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY) || 5;
const POLL_INTERVAL_MS = 1_500;
const REAP_INTERVAL_MS = 5 * 60_000;
const VIDEO_POLL_INTERVAL_MS = 20_000;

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

  const videoPoll = setInterval(() => {
    pollVideoGenerations().catch((err) => console.error("[worker] Error en poll de video:", err));
  }, VIDEO_POLL_INTERVAL_MS);

  const slots = Array.from({ length: CONCURRENCY }, (_, i) => runSlot(i));

  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    console.log(`[worker] ${signal} recibido: dejo de reclamar jobs nuevos, espero los en curso...`);
    shuttingDown = true;
    clearInterval(reaper);
    clearInterval(videoPoll);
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
