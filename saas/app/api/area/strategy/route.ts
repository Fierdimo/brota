import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getArea, updateStrategy } from "@/lib/area";
import { generateStrategy } from "@/lib/ai/strategy";
import { saveStrategy } from "@/lib/memory";

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { area_id } = await req.json();
  if (!area_id) return NextResponse.json({ error: "Falta area_id" }, { status: 400 });

  const area = await getArea(area_id);
  if (!area || area.user_id !== user.id) {
    return NextResponse.json({ error: "Área no encontrada" }, { status: 404 });
  }

  const strategy = await generateStrategy({
    business_type: area.business_type,
    city: area.city,
    description: area.description,
    objective: area.objective,
  });

  await updateStrategy(area_id, strategy);
  await saveStrategy(area.business_type, strategy as never, strategy.signals);

  return NextResponse.json({ strategy });
}
