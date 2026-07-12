import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { updateLeadState } from "@/lib/leads";

export async function PUT(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { lead_id, state } = await req.json();
  if (!lead_id || !state) {
    return NextResponse.json({ error: "Faltan lead_id y state" }, { status: 400 });
  }

  await updateLeadState(lead_id, state);
  return NextResponse.json({ ok: true });
}
