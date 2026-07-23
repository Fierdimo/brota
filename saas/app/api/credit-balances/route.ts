import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCreditBalance } from "@/lib/subscriptions";

/**
 * El saldo del pool. Devuelve `balance` (singular) porque ahora hay una sola
 * bolsa: antes esto listaba una por tipo de agente contratado.
 */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const balance = await getCreditBalance(user.id);
  return NextResponse.json({ balance });
}
