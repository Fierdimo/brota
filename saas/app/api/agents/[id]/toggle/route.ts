import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toggleAgent, getAgent } from "@/lib/agents";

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

  const newStatus = await toggleAgent(user.id, id);

  return NextResponse.json({ status: newStatus });
}
