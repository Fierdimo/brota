import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toggleAgent, getAgent, type AgentType } from "@/lib/agents";
import { checkBasePlanAccess, checkAddonAccess } from "@/lib/subscriptions";

type Params = { params: Promise<{ id: string }> };

const AGENT_ADDON_MAP: Record<AgentType, string | null> = {
  leadgen: null,
  support: "support",
  content: "content",
  research: "research",
  invoice: "invoice",
};

export async function POST(req: Request, { params }: Params) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Si el agente está inactivo y se intenta activar, verificar acceso
  if (agent.status === "inactive") {
    const requiredAddon = AGENT_ADDON_MAP[agent.type];

    if (requiredAddon === null) {
      const baseAccess = await checkBasePlanAccess(user.id);
      if (!baseAccess.hasAccess) {
        return NextResponse.json(
          { error: "Necesitas un plan base activo para activar este agente." },
          { status: 403 }
        );
      }
    } else {
      const addonAccess = await checkAddonAccess(user.id, requiredAddon);
      if (!addonAccess.hasAccess) {
        return NextResponse.json(
          { error: "Necesitas la suscripción del addon activa para activar este agente." },
          { status: 403 }
        );
      }
    }
  }

  const newStatus = await toggleAgent(user.id, id);

  return NextResponse.json({ status: newStatus });
}
