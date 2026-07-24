import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { listCalendarEvents, deleteCalendarEvent } from "@/lib/calendar";
import { getAdmin } from "@/lib/admin";

/**
 * Citas del negocio.
 *
 * ?from & ?to en ISO. ?includeTests=1 para ver también las de prueba, que por
 * defecto se ocultan: las genera quien está probando el agente y no son citas
 * reales de nadie.
 */
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);

  try {
    const events = await listCalendarEvents(user.id, {
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
      agentId: searchParams.get("agent_id") ?? undefined,
      includeTests: searchParams.get("includeTests") === "1",
    });

    // El nombre del agente, para saber qué campaña agendó cada cita sin tener
    // que abrir cada una.
    const ids = [...new Set(events.map((e) => e.agent_id))];
    const nombres = new Map<string, string>();
    if (ids.length > 0) {
      const { data } = await getAdmin().from("agents").select("id, name").in("id", ids);
      for (const a of data ?? []) nombres.set(a.id, a.name);
    }

    return NextResponse.json({
      events: events.map((e) => ({ ...e, agent_name: nombres.get(e.agent_id) ?? null })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error" },
      { status: 500 },
    );
  }
}

/** Cancelar una cita. body: { event_id } */
export async function DELETE(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { event_id } = (await req.json().catch(() => ({}))) as { event_id?: string };
  if (!event_id) return NextResponse.json({ error: "Falta event_id" }, { status: 400 });

  try {
    await deleteCalendarEvent(event_id, user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error" },
      { status: 500 },
    );
  }
}
