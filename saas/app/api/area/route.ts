import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAreas, upsertArea } from "@/lib/area";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const areas = await getAreas(user.id);
  return NextResponse.json({ areas });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json();
  const area = await upsertArea(user.id, {
    id: body.id,
    business_type: body.business_type,
    business_name: body.business_name || "",
    city: body.city || "",
    description: body.description || "",
    objective: body.objective || "",
    fit_threshold: body.fit_threshold ?? 70,
    webhook_url: body.webhook_url,
    webhook_active: body.webhook_active,
    whatsapp_active: body.whatsapp_active,
    telegram_active: body.telegram_active,
    telegram_chat_id: body.telegram_chat_id,
  });

  return NextResponse.json({ area });
}
