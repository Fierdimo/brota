import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAgent, updateAgent, deleteAgent } from "@/lib/agents";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  return NextResponse.json({ agent });
}

export async function PUT(req: Request, { params }: Params) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const body = await req.json();
  const { name, brief, config, monthly_credit_cap } = body as {
    name?: string;
    brief?: string;
    config?: Record<string, unknown>;
    monthly_credit_cap?: number | null;
  };

  await updateAgent(user.id, id, { name, brief, config, monthly_credit_cap });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, { params }: Params) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  await deleteAgent(user.id, id);

  return NextResponse.json({ ok: true });
}
