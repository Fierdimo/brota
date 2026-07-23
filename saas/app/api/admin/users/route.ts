import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { checkAdmin } from "@/lib/admin-auth";

/**
 * Lista de usuarios para el back-office, con lo mínimo para decidir a quién
 * mirar: quién es, si está al día, cuántos agentes tiene y cuánto consumió.
 *
 * Sin el consumo, "este cliente dice que algo no anda" obliga a abrir cada
 * cuenta una por una.
 */
export async function GET(req: Request) {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const q = (new URL(req.url).searchParams.get("q") || "").trim();

  let query = getAdmin()
    .from("accounts")
    .select("id, email, status, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (q) query = query.ilike("email", `%${q}%`);

  const { data: accounts, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const ids = (accounts ?? []).map((a) => a.id);
  if (ids.length === 0) return NextResponse.json({ users: [] });

  // Tres consultas por lote en vez de tres por usuario: con 100 cuentas, lo
  // segundo son 300 viajes a la base para pintar una tabla.
  const [{ data: businesses }, { data: agents }, { data: subs }] = await Promise.all([
    getAdmin().from("businesses").select("user_id, name, business_type").in("user_id", ids),
    getAdmin().from("agents").select("user_id, status").in("user_id", ids),
    getAdmin().from("subscriptions").select("user_id, status, credits_used, credits_limit").in("user_id", ids),
  ]);

  const bizBy = new Map((businesses ?? []).map((b) => [b.user_id, b]));
  const subBy = new Map((subs ?? []).map((s) => [s.user_id, s]));
  const agentCount = new Map<string, { total: number; active: number }>();
  for (const a of agents ?? []) {
    const c = agentCount.get(a.user_id) ?? { total: 0, active: 0 };
    c.total++;
    if (a.status === "active") c.active++;
    agentCount.set(a.user_id, c);
  }

  const users = (accounts ?? []).map((a) => {
    const sub = subBy.get(a.id);
    return {
      id: a.id,
      email: a.email,
      status: a.status,
      created_at: a.created_at,
      business: bizBy.get(a.id) ?? null,
      agents: agentCount.get(a.id) ?? { total: 0, active: 0 },
      subscription_status: sub?.status ?? null,
      credits_used: sub?.credits_used ?? 0,
      credits_limit: sub?.credits_limit ?? 0,
    };
  });

  return NextResponse.json({ users });
}
