import { getAdmin } from "@/lib/admin";
import { decrypt } from "@/lib/crypto";
import { deductCredits, CREDIT_COSTS } from "@/lib/subscriptions";
import { getPublisher } from "./index";

/**
 * Cola de publicación en redes.
 *
 * Mismo patrón que `pollVideoGenerations`: filas en un estado pendiente que el
 * worker levanta. No va en el request web porque publicar un reel puede tardar
 * minutos — Instagram procesa el video de su lado antes de dejar publicarlo.
 *
 * El estado vive en `content_outputs.publish_status`, no en una tabla aparte: la
 * pieza y su publicación son la misma cosa desde el punto de vista del usuario,
 * y separarlas obligaba a un join para responder "¿esto ya se publicó?".
 */

export type PublishStatus = "unpublished" | "queued" | "publishing" | "published" | "failed";

/** Encola una pieza ya generada para publicarse. */
export async function queueForPublish(
  outputId: string,
  userId: string,
  socialAccountId: string
): Promise<{ ok: boolean; error?: string }> {
  const { data: account } = await getAdmin()
    .from("social_accounts")
    .select("id, platform, status, user_id")
    .eq("id", socialAccountId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!account) return { ok: false, error: "Cuenta no encontrada" };
  if (account.status !== "connected") {
    return { ok: false, error: `La cuenta de ${account.platform} necesita reconectarse.` };
  }
  if (!getPublisher(account.platform)) {
    return { ok: false, error: `Todavía no se puede publicar en ${account.platform}.` };
  }

  const { error } = await getAdmin()
    .from("content_outputs")
    .update({
      social_account_id: socialAccountId,
      publish_status: "queued",
      publish_error: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", outputId)
    .eq("user_id", userId);

  return error ? { ok: false, error: error.message } : { ok: true };
}

// Guard anti-solape, igual que en pollVideoGenerations: publicar un reel bloquea
// el tick varios minutos y el intervalo del worker vuelve a disparar mientras
// tanto. Sin esto, dos ticks agarran la misma fila y se publica dos veces.
let publishInFlight = false;

export async function pollPublishQueue(): Promise<void> {
  if (publishInFlight) return;
  publishInFlight = true;

  try {
    const { data: pendientes } = await getAdmin()
      .from("content_outputs")
      .select("id, user_id, agent_id, body, caption, hashtags, video_url, image_url, social_account_id, scheduled_for")
      .eq("publish_status", "queued")
      .not("social_account_id", "is", null);

    if (!pendientes || pendientes.length === 0) return;

    const ahora = Date.now();

    for (const row of pendientes) {
      // Programadas para más adelante: se saltean, no se pierden.
      if (row.scheduled_for && new Date(row.scheduled_for).getTime() > ahora) continue;

      // Marcar ANTES de publicar. Si el proceso muere en el medio, la fila queda
      // en `publishing` y no se reintenta sola: preferimos una publicación que
      // haya que destrabar a mano antes que uno duplicado en la cuenta del
      // cliente, que no se puede deshacer.
      await getAdmin()
        .from("content_outputs")
        .update({ publish_status: "publishing", updated_at: new Date().toISOString() })
        .eq("id", row.id)
        .eq("publish_status", "queued");

      try {
        await publicarUna(row as OutputRow);
      } catch (e) {
        await marcarFallo(row.id, e instanceof Error ? e.message : "Error inesperado");
      }
    }
  } finally {
    publishInFlight = false;
  }
}

type OutputRow = {
  id: string;
  user_id: string;
  agent_id: string;
  body: string;
  caption: string | null;
  hashtags: string[] | null;
  video_url: string | null;
  image_url: string | null;
  social_account_id: string;
};

async function publicarUna(row: OutputRow): Promise<void> {
  const { data: account } = await getAdmin()
    .from("social_accounts")
    .select("platform, external_id, access_token, status")
    .eq("id", row.social_account_id)
    .maybeSingle();

  if (!account) return marcarFallo(row.id, "La cuenta conectada ya no existe");
  if (account.status !== "connected") {
    return marcarFallo(row.id, `La cuenta de ${account.platform} necesita reconectarse`);
  }

  const publisher = getPublisher(account.platform);
  if (!publisher) return marcarFallo(row.id, `Sin publicador para ${account.platform}`);

  const mediaUrl = row.video_url || row.image_url || null;
  const mediaKind = row.video_url ? "video" : row.image_url ? "image" : null;

  if (!mediaUrl && !publisher.accepts.text) {
    return marcarFallo(row.id, `${account.platform} no acepta publicaciones sin imagen ni video`);
  }

  const resultado = await publisher.publish({
    accessToken: decrypt(account.access_token),
    externalId: account.external_id,
    text: componerTexto(row),
    mediaUrl,
    mediaKind,
  });

  if (!resultado.ok) {
    // Un token revocado no es un fallo de esta pieza sino de la cuenta: se marca
    // ahí también, para que la UI pida reconectar en vez de dejar al usuario
    // reintentando publicaciones que van a fallar todas igual.
    if (!resultado.retryable) {
      await getAdmin()
        .from("social_accounts")
        .update({ status: "error", updated_at: new Date().toISOString() })
        .eq("id", row.social_account_id);
    }
    return marcarFallo(row.id, resultado.error, resultado.retryable);
  }

  await getAdmin()
    .from("content_outputs")
    .update({
      publish_status: "published",
      published_external_id: resultado.externalId,
      published_at: new Date().toISOString(),
      publish_error: null,
      status: "published",
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.id);

  // El costo se cobra recién cuando la publicación salió: cobrar un intento
  // fallido sería cobrar por nada.
  await deductCredits(row.user_id, CREDIT_COSTS.content_publish, {
    agentId: row.agent_id,
    operation: "content_publish",
  });
}

/** Caption + hashtags, que se guardan separados pero se publican juntos. */
function componerTexto(row: OutputRow): string {
  const base = (row.caption || row.body || "").trim();
  const tags = (row.hashtags ?? [])
    .filter(Boolean)
    .map((h) => (h.startsWith("#") ? h : `#${h}`))
    .join(" ");
  return tags ? `${base}\n\n${tags}`.trim() : base;
}

async function marcarFallo(outputId: string, error: string, retryable = false): Promise<void> {
  await getAdmin()
    .from("content_outputs")
    .update({
      // Lo reintentable vuelve a la cola; lo demás se detiene y se le muestra el
      // motivo al usuario. Reintentar un token revocado no lo arregla.
      publish_status: retryable ? "queued" : "failed",
      publish_error: error,
      updated_at: new Date().toISOString(),
    })
    .eq("id", outputId);
}
