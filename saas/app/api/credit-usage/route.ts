import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";

/**
 * Desglose del consumo del período: por agente y por actividad.
 *
 * Sale del `credit_ledger` y no de `agent_jobs`: agent_jobs solo tiene los
 * turnos del runtime, así que se comía el gasto de video, de envíos y de
 * extracción de leads — justo los más caros. El ledger lo escribe
 * `deductCredits`, que es el único camino por el que se descuenta.
 *
 * ?days=30 (default) — la ventana que se mira.
 */
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const days = Math.min(Number(new URL(req.url).searchParams.get("days")) || 30, 365);
  const since = new Date(Date.now() - days * 864e5).toISOString();

  const { data, error } = await getAdmin()
    .from("credit_ledger")
    .select("agent_id, agent_name, operation, credits, created_at")
    .eq("user_id", user.id)
    .gte("created_at", since);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data ?? [];
  const total = rows.reduce((s, r) => s + (r.credits || 0), 0);

  const byAgent = new Map<string, { agentId: string | null; name: string; credits: number }>();
  const byOperation = new Map<string, number>();

  for (const r of rows) {
    // Sin agente son los consumos que no cuelgan de uno (una extracción suelta
    // desde /api/source, por ejemplo). Se muestran juntos en vez de omitirse:
    // si no, la suma del desglose no daría el total y parecería un error.
    const key = (r.agent_id as string) ?? "__none__";
    const entry = byAgent.get(key) ?? {
      agentId: (r.agent_id as string) ?? null,
      name: (r.agent_name as string) || "Sin agente",
      credits: 0,
    };
    entry.credits += r.credits || 0;
    byAgent.set(key, entry);

    const op = (r.operation as string) || "otros";
    byOperation.set(op, (byOperation.get(op) || 0) + (r.credits || 0));
  }

  return NextResponse.json({
    days,
    total,
    byAgent: [...byAgent.values()].sort((a, b) => b.credits - a.credits),
    byOperation: [...byOperation.entries()]
      .map(([operation, credits]) => ({ operation, credits }))
      .sort((a, b) => b.credits - a.credits),
  });
}
