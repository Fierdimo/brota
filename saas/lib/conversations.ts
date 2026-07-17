import { getAdmin } from "@/lib/admin";
import type { ChatMessage } from "@/lib/ai/llm";

export type { ChatMessage };

export type Conversation = {
  id: string;
  user_id: string;
  agent_id: string | null;
  channel: string;
  channel_id: string;
};

/** Canal del chat de prueba del dashboard. Persiste igual que WhatsApp/Telegram. */
export const TEST_CHANNEL = "test";

/** Turnos que se le mandan al modelo. Recorta conversaciones largas al contexto reciente. */
export const HISTORY_LIMIT = 30;

export async function getOrCreateConversation(
  userId: string,
  agentId: string,
  channel: string,
  channelId: string
): Promise<Conversation | null> {
  const { data: existing } = await getAdmin()
    .from("conversations")
    .select("id, user_id, agent_id, channel, channel_id")
    .eq("agent_id", agentId)
    .eq("channel", channel)
    .eq("channel_id", channelId)
    .maybeSingle();

  if (existing) return existing as Conversation;

  const { data: created, error } = await getAdmin()
    .from("conversations")
    .insert({ user_id: userId, agent_id: agentId, channel, channel_id: channelId })
    .select("id, user_id, agent_id, channel, channel_id")
    .single();

  if (error) {
    // 23505 = choca con el UNIQUE(agent_id, channel, channel_id) de la 014: otro
    // request ganó la carrera de creación (dos primeros mensajes simultáneos del mismo
    // contacto nuevo). La fila real ya existe, releerla en vez de perder el mensaje.
    if (error.code === "23505") {
      const { data: retried } = await getAdmin()
        .from("conversations")
        .select("id, user_id, agent_id, channel, channel_id")
        .eq("agent_id", agentId)
        .eq("channel", channel)
        .eq("channel_id", channelId)
        .maybeSingle();
      return (retried as Conversation) ?? null;
    }
    console.error("[conversations] Error creando conversación:", error);
    return null;
  }
  return created as Conversation;
}

export async function saveMessage(
  conversationId: string,
  role: "user" | "assistant",
  content: string,
  channelMessageId?: string
): Promise<{ duplicate: boolean }> {
  const { error } = await getAdmin()
    .from("messages")
    .insert({ conversation_id: conversationId, role, content, channel_message_id: channelMessageId ?? null });

  if (error) {
    // 23505 = ya existe un mensaje con este channel_message_id en la conversación:
    // reintento de webhook (Meta reenvía si el ACK anterior tardó), no un error real.
    if (error.code === "23505") return { duplicate: true };
    // Sin historial persistido el agente vuelve a ser amnésico, así que esto no se traga en silencio.
    console.error("[conversations] Error guardando mensaje:", error);
  }
  return { duplicate: false };
}

export async function getConversationHistory(
  conversationId: string,
  limit = HISTORY_LIMIT
): Promise<ChatMessage[]> {
  const { data } = await getAdmin()
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (!data) return [];

  return (data as { role: string; content: string }[])
    .reverse()
    .map((m) => ({
      role: m.role === "user" ? ("user" as const) : ("assistant" as const),
      content: m.content,
    }));
}

/**
 * Los webhooks guardan el mensaje del usuario ANTES de llamar a runAgent, así que el
 * historial que vuelve de la DB ya lo incluye. Mandarlo otra vez como `user` lo duplica.
 */
export function stripTrailingUserMessage(
  history: ChatMessage[],
  userMessage: string | undefined
): ChatMessage[] {
  if (!userMessage || history.length === 0) return history;
  const last = history[history.length - 1];
  if (last.role === "user" && last.content === userMessage) return history.slice(0, -1);
  return history;
}

/**
 * El contacto del cliente sale del canal, siempre: la conversación llega por WhatsApp,
 * Telegram o Facebook, así que ya sabemos quién escribe. Nunca se le pide.
 *
 * Vale para cualquier canal presente y futuro: `channel_id` es NOT NULL y es la identidad
 * del cliente en ese canal (teléfono, chat id, page-scoped id).
 */
export function channelContactOf(conversation: Pick<Conversation, "channel" | "channel_id"> | null): string | null {
  if (!conversation?.channel_id) return null;
  // En WhatsApp el channel_id ya es un teléfono usable tal cual.
  if (conversation.channel === "whatsapp") return conversation.channel_id;
  return `${conversation.channel}:${conversation.channel_id}`;
}

/** Borra los mensajes de una conversación conservando la fila (y su channel_id). */
export async function clearConversationMessages(conversationId: string): Promise<void> {
  const { error } = await getAdmin()
    .from("messages")
    .delete()
    .eq("conversation_id", conversationId);

  if (error) console.error("[conversations] Error limpiando mensajes:", error);
}
