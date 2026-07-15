import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { resetMonthlyCredits } from "@/lib/subscriptions";

export const runtime = "nodejs";

// POST /api/cron/reset-credits
// Llamar mensualmente con CRON_SECRET para resetear créditos de todos los usuarios.
// Cada suscripción tiene su propio pool de créditos aislado.
//
// Ejemplo de cron (Supabase pg_cron / Vercel Cron / curl):
//   curl -X POST https://tu-dominio.com/api/cron/reset-credits \
//     -H "Authorization: Bearer $CRON_SECRET"

export async function POST(req: Request) {
  // Verificar autorización
  const auth = req.headers.get("authorization");
  const expected = `Bearer ${process.env.CRON_SECRET}`;
  if (!auth || auth !== expected) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const now = new Date();
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const monthKey = `${prevMonth.getFullYear()}-${String(prevMonth.getMonth() + 1).padStart(2, "0")}`;

  // Obtener todos los usuarios con suscripciones activas que tengan créditos usados > 0
  const { data: subsWithUsage, error } = await getAdmin()
    .from("subscriptions")
    .select("user_id")
    .in("status", ["active", "trialing"])
    .gt("credits_used", 0);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Obtener user_ids únicos
  const userIds = [...new Set((subsWithUsage || []).map((s) => s.user_id))];

  let processed = 0;
  let errors = 0;

  for (const userId of userIds) {
    try {
      await resetMonthlyCredits(userId);
      processed++;
    } catch (e) {
      console.error(`[cron] Error procesando user=${userId}:`, e);
      errors++;
    }
  }

  console.log(`[cron] reset-credits completado: ${processed} usuarios procesados, ${errors} errores`);

  return NextResponse.json({
    success: true,
    month: monthKey,
    processed,
    errors,
    total: userIds.length,
  });
}
