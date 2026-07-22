import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAgent } from "@/lib/agents";
import { getAdmin } from "@/lib/admin";

type Params = { params: Promise<{ id: string }> };

// GET: obtener canales del agente
export async function GET(_req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const { data, error } = await getAdmin()
    .from("agent_channels")
    .select(`
      id,
      channel,
      active,
      config,
      integration_id,
      user_integrations!inner(provider, status, last_verified_at)
    `)
    .eq("agent_id", id);

  if (error) throw error;

  // Transformar para incluir info de la integración
  const channels = (data || []).map((ch: any) => ({
    id: ch.id,
    channel: ch.channel,
    active: ch.active,
    config: ch.config,
    integration_id: ch.integration_id,
    integration_status: ch.user_integrations?.status || null,
    integration_verified: ch.user_integrations?.last_verified_at || null,
  }));

  return NextResponse.json({ channels });
}

// POST: activar/desactivar canal para un agente
export async function POST(req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const body = await req.json();
  const { channel, active, integration_id, config } = body as {
    channel: string;
    active?: boolean;
    integration_id?: string;
    config?: Record<string, unknown>;
  };

  if (!channel || !["whatsapp", "telegram", "web", "email"].includes(channel)) {
    return NextResponse.json({ error: "Canal inválido" }, { status: 400 });
  }

  // Buscar integración del usuario para este provider — preferir la propia de este
  // agente, si no hay caer a la compartida (agent_id null). Mismo criterio que los
  // webhooks (ver getWhatsAppData/getTelegramBotToken).
  let finalIntegrationId = integration_id;
  if (!finalIntegrationId) {
    const provider = channel === "whatsapp" ? "whatsapp" : channel === "telegram" ? "telegram" : channel;
    const { data: scoped } = await getAdmin()
      .from("user_integrations")
      .select("id")
      .eq("user_id", user.id)
      .eq("provider", provider)
      .eq("agent_id", id)
      .eq("status", "active")
      .maybeSingle();
    if (scoped) {
      finalIntegrationId = scoped.id;
    } else {
      const { data: shared } = await getAdmin()
        .from("user_integrations")
        .select("id")
        .eq("user_id", user.id)
        .eq("provider", provider)
        .is("agent_id", null)
        .eq("status", "active")
        .maybeSingle();
      finalIntegrationId = shared?.id || null;
    }
  }

  // Upsert: un canal por agente
  const { data, error } = await getAdmin()
    .from("agent_channels")
    .upsert({
      agent_id: id,
      channel,
      active: active ?? true,
      integration_id: finalIntegrationId,
      config: config || {},
    }, { onConflict: "agent_id,channel" })
    .select("id, channel, active, config, integration_id")
    .single();

  if (error) throw error;
  return NextResponse.json({ channel: data });
}

// DELETE: desactivar canal
export async function DELETE(req: Request, { params }: Params) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { id } = await params;
  const agent = await getAgent(user.id, id);
  if (!agent) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const { searchParams } = new URL(req.url);
  const channel = searchParams.get("channel");

  if (!channel) {
    return NextResponse.json({ error: "Falta channel" }, { status: 400 });
  }

  const { error } = await getAdmin()
    .from("agent_channels")
    .delete()
    .eq("agent_id", id)
    .eq("channel", channel);

  if (error) throw error;
  return NextResponse.json({ ok: true });
}
