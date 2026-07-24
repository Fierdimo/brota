import { NextResponse } from "next/server";
import { encryptFields } from "@/lib/crypto";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";

// GET: obtener integraciones del usuario. Con ?agent_id=, resuelve por provider la fila
// que aplica a ESE agente: la propia si existe, si no la compartida (agent_id null) —
// mismo criterio de fallback que usan los webhooks (ver getWhatsAppData/getTelegramBotToken).
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const agentId = searchParams.get("agent_id") || undefined;

  const { data, error } = await getAdmin()
    .from("user_integrations")
    .select("id, provider, status, config, agent_id, platform_provided, last_verified_at, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (error) throw error;

  let integrations = data || [];
  if (agentId) {
    const relevant = integrations.filter((r) => r.agent_id === agentId || r.agent_id === null);
    const byProvider = new Map<string, (typeof relevant)[number]>();
    for (const row of relevant) {
      const existing = byProvider.get(row.provider);
      if (!existing || row.agent_id === agentId) byProvider.set(row.provider, row);
    }
    integrations = Array.from(byProvider.values());
  }

  return NextResponse.json({ integrations });
}

// POST: crear/actualizar integración. Con `agent_id`, la credencial queda propia de ese
// agente en vez de compartida con el resto — no usa upsert(onConflict) porque el índice
// único que la respalda es parcial (ver migración 033) y PostgREST no puede targetear un
// índice parcial vía onConflict; se hace SELECT-then-INSERT/UPDATE explícito.
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json();
  const { provider, credentials, config, agent_id } = body as {
    provider: string;
    credentials: Record<string, string>;
    config?: Record<string, string>;
    agent_id?: string;
  };

  if (!provider || !credentials) {
    return NextResponse.json({ error: "Faltan provider o credentials" }, { status: 400 });
  }

  // Validar credenciales según provider
  if (provider === "whatsapp") {
    if (!credentials.phone_number_id || !credentials.access_token) {
      return NextResponse.json({ error: "Faltan phone_number_id o access_token" }, { status: 400 });
    }
  } else if (provider === "telegram") {
    if (!credentials.bot_token) {
      return NextResponse.json({ error: "Falta bot_token" }, { status: 400 });
    }
  } else {
    return NextResponse.json({ error: "Provider no soportado" }, { status: 400 });
  }

  let existingQuery = getAdmin()
    .from("user_integrations")
    .select("id")
    .eq("user_id", user.id)
    .eq("provider", provider);
  existingQuery = agent_id ? existingQuery.eq("agent_id", agent_id) : existingQuery.is("agent_id", null);
  const { data: existing } = await existingQuery.maybeSingle();

  const payload = {
    user_id: user.id,
    provider,
    agent_id: agent_id || null,
    credentials: encryptFields(credentials),
    config: config || {},
    status: "active",
    last_verified_at: new Date().toISOString(),
  };

  const { data, error } = existing
    ? await getAdmin().from("user_integrations").update(payload).eq("id", existing.id)
        .select("id, provider, status, config, agent_id, last_verified_at").single()
    : await getAdmin().from("user_integrations").insert(payload)
        .select("id, provider, status, config, agent_id, last_verified_at").single();

  if (error) throw error;
  return NextResponse.json({ integration: data });
}

// DELETE: eliminar integración
export async function DELETE(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const provider = searchParams.get("provider");
  const agentId = searchParams.get("agent_id");

  if (!provider) {
    return NextResponse.json({ error: "Falta provider" }, { status: 400 });
  }

  // Sin agent_id borraría cualquier fila de ese provider (la compartida y la de cada
  // agente): se filtra explícitamente para no llevarse por delante la de otro agente.
  let deleteQuery = getAdmin()
    .from("user_integrations")
    .delete()
    .eq("user_id", user.id)
    .eq("provider", provider);
  deleteQuery = agentId ? deleteQuery.eq("agent_id", agentId) : deleteQuery.is("agent_id", null);
  const { error } = await deleteQuery;

  if (error) throw error;
  return NextResponse.json({ ok: true });
}
