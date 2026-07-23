import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toggleAgent, getAgent } from "@/lib/agents";
import { hasActiveSubscription } from "@/lib/subscriptions";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Activar exige suscripción al día; pausar no (siempre se puede apagar).
  if (agent.status === "inactive" && !(await hasActiveSubscription(user.id))) {
    return NextResponse.json(
      { error: "Necesitás una suscripción activa para activar agentes." },
      { status: 403 }
    );
  }

  const newStatus = await toggleAgent(user.id, id);

  return NextResponse.json({ status: newStatus });
}
