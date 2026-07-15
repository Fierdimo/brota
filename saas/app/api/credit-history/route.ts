import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCreditHistory } from "@/lib/subscriptions";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const history = await getCreditHistory(user.id, 6);
  return NextResponse.json({ history });
}
