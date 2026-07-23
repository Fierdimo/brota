import { runAgent } from "@/lib/runtime";
import { saveMessage } from "@/lib/conversations";
import { sendWhatsAppMessage } from "@/lib/channels/whatsapp";
import { sendTelegramMessage } from "@/lib/channels/telegram";
import { deductCredits } from "@/lib/subscriptions";
import { checkpointResult, type TurnJob } from "@/lib/queue/turnJobs";

// Costo extra en créditos por usar el número de WhatsApp provisto por la plataforma
// (cubre costos de la API de Meta + margen). Antes vivía en el webhook; se mueve acá
// porque el descuento ahora ocurre después de la entrega, no al recibir el mensaje.
const PLATFORM_WHATSAPP_CREDIT_COST = 200;

/**
 * Procesa un turno reclamado de `turn_jobs`. Si el job ya tiene `result` (reintento
 * tras un fallo en la entrega, no en el LLM), lo reusa en vez de volver a llamar a
 * runAgent — evita doble llamada al LLM, doble descuento de créditos y doble envío.
 */
export async function processTurnJob(job: TurnJob): Promise<void> {
  const { payload } = job;
  const { conversation, delivery } = payload;

  let result = job.result;

  if (!result) {
    result = await runAgent(
      job.agent_id,
      job.user_id,
      payload.type,
      payload.vars,
      payload.userMessage,
      { conversationId: job.conversation_id, conversation }
    );
    await checkpointResult(job.id, result);
  }

  await saveMessage(job.conversation_id, "assistant", result.output);

  if (delivery.channel === "whatsapp") {
    await sendWhatsAppMessage(delivery.to, result.output, delivery.credentials);
    if (delivery.platformProvided) {
      await deductCredits(job.user_id, PLATFORM_WHATSAPP_CREDIT_COST, { agentId: job.agent_id, operation: "whatsapp_send" });
    }
  } else {
    await sendTelegramMessage(delivery.to, result.output, delivery.botToken);
  }
}
