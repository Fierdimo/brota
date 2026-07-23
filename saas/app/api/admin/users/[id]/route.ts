import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { checkAdmin } from "@/lib/admin-auth";
import { getCreditBalance } from "@/lib/subscriptions";
import { getAuditLog } from "@/lib/admin-actions";

type Params = { params: Promise<{ id: string }> };

/**
 * Ficha completa de un usuario.
 *
 * Trae el negocio, los agentes con su brief y el saldo, que es lo que hace
 * falta para diagnosticar el reclamo típico ("mi agente responde cualquier
 * cosa"): sin ver el brief y el conocimiento cargado no hay forma de saber si
 * el problema es del producto o de cómo está configurado.
 */
export async function GET(_req: Request, { params }: Params) {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;

  const { data: account } = await getAdmin()
    .from("accounts")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!account) return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });

  const [{ data: business }, { data: agents }, { data: subscription }, { data: docs }] =
    await Promise.all([
      getAdmin().from("businesses").select("*").eq("user_id", id).maybeSingle(),
      getAdmin()
        .from("agents")
        .select("id, type, name, brief, status, usage_count, created_at")
        .eq("user_id", id)
        .order("created_at", { ascending: false }),
      getAdmin().from("subscriptions").select("*").eq("user_id", id).maybeSingle(),
      getAdmin().from("knowledge_docs").select("id, filename, agent_id, ocr_status").eq("user_id", id),
    ]);

  const balance = await getCreditBalance(id);
  const auditLog = await getAuditLog(id, 20);

  return NextResponse.json({
    account,
    business,
    agents: agents ?? [],
    subscription,
    balance,
    documents: {
      business: (docs ?? []).filter((d) => d.agent_id === null),
      byAgent: (docs ?? []).filter((d) => d.agent_id !== null),
    },
    auditLog,
  });
}
