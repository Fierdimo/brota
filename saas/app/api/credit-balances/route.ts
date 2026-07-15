import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAllCreditBalances } from "@/lib/subscriptions";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const balances = await getAllCreditBalances(user.id);
  return NextResponse.json({ balances });
}
