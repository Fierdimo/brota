import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getTicketsByUser, updateTicket, countPendingTickets } from "@/lib/support-tickets";

// GET: listar tickets del usuario
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || undefined;
  const limit = searchParams.get("limit") ? Number(searchParams.get("limit")) : 50;

  const [tickets, pendingCount] = await Promise.all([
    getTicketsByUser(user.id, { status, limit }),
    countPendingTickets(user.id),
  ]);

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
    const ticket = await updateTicket(ticket_id, { status, notes });
    return NextResponse.json({ ticket });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error" },
      { status: 500 }
    );
  }
}
