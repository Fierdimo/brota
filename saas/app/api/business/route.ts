import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getBusiness, upsertBusiness, isBusinessComplete } from "@/lib/business";

/**
 * El negocio del usuario. Uno solo, así que no hay `[id]`: la identidad sale de
 * la sesión y `businesses.unique(user_id)` la hace cumplir en la base.
 */

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const business = await getBusiness(user.id);
  return NextResponse.json({ business, complete: isBusinessComplete(business) });
}

export async function PUT(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Body inválido" }, { status: 400 });

  const { name, business_type, city, description, website, tone } = body as Record<string, unknown>;

  // Nombre y rubro son el mínimo para que los prompts no salgan genéricos:
  // todas las plantillas arrancan con "Sos el asistente de {{business_name}},
  // un negocio de {{business_type}}".
  if (typeof name !== "string" || !name.trim()) {
    return NextResponse.json({ error: "El nombre del negocio es obligatorio" }, { status: 400 });
  }
  if (typeof business_type !== "string" || !business_type.trim()) {
    return NextResponse.json({ error: "El rubro del negocio es obligatorio" }, { status: 400 });
  }

  try {
    const business = await upsertBusiness(user.id, {
      name,
      business_type,
      city: typeof city === "string" ? city : "",
      description: typeof description === "string" ? description : "",
      website: typeof website === "string" ? website : null,
      tone: typeof tone === "string" ? tone : "profesional",
    });
    return NextResponse.json({ business, complete: isBusinessComplete(business) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error guardando el negocio" },
      { status: 500 }
    );
  }
}
