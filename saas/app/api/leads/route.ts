import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getLeads } from "@/lib/leads";

export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const url = new URL(req.url);
  const area_id = url.searchParams.get("area_id") || undefined;
  const pipeline_state = url.searchParams.get("state") || undefined;
  const limit = url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : undefined;

  const leads = await getLeads(user.id, { area_id, pipeline_state, limit });
  return NextResponse.json({ leads });
}
