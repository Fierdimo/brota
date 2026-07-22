import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import { getAreaByAgentId, saveAreaForAgent } from "@/lib/area";

type Params = { params: Promise<{ id: string }> };

// GET: el Área linkeada a este agente LeadGen, o null si todavía no guardó ninguna.
export async function GET(_req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const area = await getAreaByAgentId(id, user.id);
  return NextResponse.json({ area });
}

// PUT: crea o actualiza el Área de este agente (ver saveAreaForAgent).
export async function PUT(req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const body = await req.json();
  if (!body.business_type) {
    return NextResponse.json({ error: "business_type es requerido" }, { status: 400 });
  }

  const area = await saveAreaForAgent(user.id, id, {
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
    whatsapp_template_name: body.whatsapp_template_name,
    whatsapp_template_lang: body.whatsapp_template_lang,
  });

  return NextResponse.json({ area });
}
