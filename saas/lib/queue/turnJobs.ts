import { getAdmin } from "@/lib/admin";
import type { RunAgentResult } from "@/lib/runtime";
import type { Conversation } from "@/lib/conversations";

export type TurnJobDelivery =
  | { channel: "whatsapp"; to: string; credentials: { phone_number_id: string; access_token: string }; platformProvided: boolean }
  | { channel: "telegram"; to: string; botToken: string };

export type TurnJobPayload = {
  type: string;
  vars: Record<string, string>;
  userMessage?: string;
  conversation: Conversation;
  delivery: TurnJobDelivery;
};

export type TurnJob = {
  id: string;
  conversation_id: string;
  agent_id: string;
  user_id: string;
  channel: string;
  payload: TurnJobPayload;
  result: RunAgentResult | null;
  status: "queued" | "processing" | "done" | "failed";
  attempts: number;
  max_attempts: number;
  last_error: string | null;
};

const BASE_BACKOFF_MS = 5_000;
const MAX_BACKOFF_MS = 5 * 60_000;

export async function enqueueTurnJob(params: {
  conversationId: string;
  agentId: string;
  userId: string;
  channel: string;
  payload: TurnJobPayload;
}): Promise<void> {
  const { error } = await getAdmin()
    .from("turn_jobs")
    .insert({
      conversation_id: params.conversationId,
      agent_id: params.agentId,
      user_id: params.userId,
      channel: params.channel,
      payload: params.payload,
    });

  if (error) console.error("[turnJobs] Error encolando job:", error);
}

export async function claimTurnJob(workerId: string): Promise<TurnJob | null> {
  const { data, error } = await getAdmin().rpc("claim_turn_job", { p_worker: workerId });

  if (error) {
    console.error("[turnJobs] Error reclamando job:", error);
    return null;
  }

  // Cuando claim_turn_job() no encuentra nada, hace RETURN NULL de un tipo compuesto
  // (public.turn_jobs) — PostgREST no lo serializa como JSON null, sino como un objeto
  // con TODOS los campos en null. `data` es truthy igual, así que hay que chequear un
  // campo NOT NULL de la tabla (id) para saber si de verdad hay un job.
  const job = data as TurnJob | null;
  if (!job?.id) return null;
  return job;
}

export async function checkpointResult(jobId: string, result: RunAgentResult): Promise<void> {
  const { error } = await getAdmin()
    .from("turn_jobs")
    .update({ result, updated_at: new Date().toISOString() })
    .eq("id", jobId);

  if (error) console.error("[turnJobs] Error guardando checkpoint:", error);
}

export async function markDone(jobId: string): Promise<void> {
  const { error } = await getAdmin()
    .from("turn_jobs")
    .update({ status: "done", updated_at: new Date().toISOString() })
    .eq("id", jobId);

  if (error) console.error("[turnJobs] Error marcando job como done:", error);
}

export async function markFailed(job: Pick<TurnJob, "id" | "attempts" | "max_attempts">, err: unknown): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  const terminal = job.attempts >= job.max_attempts;

  const update: Record<string, unknown> = {
    last_error: message,
    updated_at: new Date().toISOString(),
  };

  if (terminal) {
    update.status = "failed";
  } else {
    const backoffMs = Math.min(BASE_BACKOFF_MS * 2 ** (job.attempts - 1), MAX_BACKOFF_MS);
    update.status = "queued";
    update.run_after = new Date(Date.now() + backoffMs).toISOString();
    update.locked_at = null;
    update.locked_by = null;
  }

  const { error } = await getAdmin().from("turn_jobs").update(update).eq("id", job.id);
  if (error) console.error("[turnJobs] Error marcando job como failed:", error);
}

export async function reapStaleJobs(): Promise<void> {
  const { error } = await getAdmin().rpc("reap_stale_turn_jobs", {});
  if (error) console.error("[turnJobs] Error en reaper:", error);
}
