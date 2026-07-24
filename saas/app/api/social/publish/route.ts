import { NextResponse } from "next/server";
import { contentEnabled, CONTENT_DISABLED_MESSAGE } from "@/lib/features";
import { createClient } from "@/lib/supabase/server";
import { queueForPublish } from "@/lib/social/publish";

/**
 * Encola una pieza para publicarse.
 *
 * Devuelve apenas queda encolada, no cuando se publicó: publicar un reel puede
 * tardar minutos porque Instagram procesa el video de su lado, y sostener el
 * request abierto todo ese tiempo lo haría fallar por timeout.
 *
 * body: { output_id, social_account_id }
 */
export async function POST(req: Request) {
  if (!contentEnabled()) {
    return NextResponse.json({ error: CONTENT_DISABLED_MESSAGE }, { status: 403 });
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { output_id, social_account_id } = (await req.json().catch(() => ({}))) as {
    output_id?: string;
    social_account_id?: string;
  };

  if (!output_id || !social_account_id) {
    return NextResponse.json({ error: "Faltan output_id o social_account_id" }, { status: 400 });
  }

  const res = await queueForPublish(output_id, user.id, social_account_id);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });

  return NextResponse.json({ ok: true, status: "queued" });
}
