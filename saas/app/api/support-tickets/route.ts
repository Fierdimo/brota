import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import { getTicketsByUser, getTicketsByAgent, updateTicket, countPendingTickets } from "@/lib/support-tickets";

// GET: listar tickets del usuario
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || undefined;
  const limit = searchParams.get("limit") ? Number(searchParams.get("limit")) : 50;
  const agentId = searchParams.get("agent_id") || undefined;
  const includeTest = searchParams.get("include_test") === "true";

  let tickets;
  if (agentId) {
    // Estas queries corren con service_role (sin RLS): la pertenencia se verifica acá.
    const agent = await getAgent(user.id, agentId);
    if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    tickets = await getTicketsByAgent(agentId, { status, limit, includeTest });
  } else {
    tickets = await getTicketsByUser(user.id, { status, limit, includeTest });
  }

  const pendingCount = await countPendingTickets(user.id);

  return NextResponse.json({ tickets, pendingCount });
}

// PUT: actualizar ticket (marcar contacted/closed, agregar notas)
export async function PUT(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json();
  const { ticket_id, status, notes } = body as {
    ticket_id: string;
    status?: "pending" | "contacted" | "closed";
    notes?: string;
  };

  if (!ticket_id) {
    return NextResponse.json({ error: "ticket_id requerido" }, { status: 400 });
  }

  try {
    const ticket = await updateTicket(ticket_id, { status, notes }, user.id);
    return NextResponse.json({ ticket });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error" },
      { status: 500 }
    );
  }
}
