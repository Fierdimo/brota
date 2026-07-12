import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAccount } from "@/lib/account";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const account = await getAccount(user.id);
  return NextResponse.json({ user: { id: user.id, email: user.email }, account });
}
