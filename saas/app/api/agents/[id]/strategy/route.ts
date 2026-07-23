import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import { getBusiness } from "@/lib/business";
import { leadgenConfig, saveExtractionStrategy } from "@/lib/leadgen";
import { generateStrategy } from "@/lib/ai/strategy";
import { saveStrategy } from "@/lib/memory";

type Params = { params: Promise<{ id: string }> };

/**
 * Genera la estrategia de extracción de un agente LeadGen.
 *
 * Antes esto colgaba del área (`POST /api/area/strategy` con `area_id`). Ahora
 * cuelga del agente, que es lo que realmente define la campaña: el rubro y la
 * ciudad salen del negocio (iguales para todos los agentes), y lo que cambia
 * entre campañas es el objetivo y el encargo del `brief`.
 */
export async function POST(_req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (agent.type !== "leadgen") {
    return NextResponse.json({ error: "Este agente no es de tipo LeadGen" }, { status: 400 });
  }

  const business = await getBusiness(user.id);
  if (!business) {
    return NextResponse.json(
      { error: "Configurá tu negocio antes de generar la estrategia." },
      { status: 400 }
    );
  }

  const config = leadgenConfig(agent);

  const strategy = await generateStrategy({
    business_type: business.business_type,
    city: business.city,
    // El brief de la campaña es más específico que la descripción del negocio
    // ("promo 2x1 para oficinas"), así que cuando existe manda él.
    description: agent.brief?.trim() || business.description,
    objective: config.objective,
  });

  await saveExtractionStrategy(id, user.id, strategy);
  await saveStrategy(business.business_type, strategy as never, strategy.signals);

  return NextResponse.json({ strategy });
}
