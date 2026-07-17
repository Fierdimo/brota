import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import { getAdmin } from "@/lib/admin";
import {
  getOrCreateConversation,
  getConversationHistory,
  clearConversationMessages,
  TEST_CHANNEL,
} from "@/lib/conversations";
import { deleteTestTickets } from "@/lib/support-tickets";
import { deleteTestEvents } from "@/lib/calendar/intent";

type Params = { params: Promise<{ id: string }> };

async function requireAgent(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "No autorizado" }, { status: 401 }) };

  const agent = await getAgent(user.id, id);
  if (!agent) return { error: NextResponse.json({ error: "No encontrado" }, { status: 404 }) };

  return { user, agent };
}

// GET: historial del chat de prueba (ahora persiste entre recargas)
export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const ctx = await requireAgent(id);
  if (ctx.error) return ctx.error;

  const { data: conversation } = await getAdmin()
    .from("conversations")
    .select("id")
    .eq("agent_id", id)
    .eq("channel", TEST_CHANNEL)
    .maybeSingle();

  if (!conversation) return NextResponse.json({ messages: [] });

  const messages = await getConversationHistory(conversation.id);
  return NextResponse.json({ messages });
}

// DELETE: borra el historial de prueba y lo que ese chat haya generado
export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const ctx = await requireAgent(id);
  if (ctx.error) return ctx.error;

  const conversation = await getOrCreateConversation(ctx.user!.id, id, TEST_CHANNEL, ctx.user!.id);
  if (conversation) await clearConversationMessages(conversation.id);

  // Las pruebas no dejan rastro en la bandeja del dueño ni en la agenda.
  await deleteTestTickets(id);
  await deleteTestEvents(id);

  return NextResponse.json({ ok: true });
}
