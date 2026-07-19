import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import crypto from "crypto";
import { apiPermissionsFor, type ApiPermission, type AgentType } from "@/lib/agent-meta";

// Generate API key and secret
function generateApiKey(): { apiKey: string; apiSecret: string } {
  const apiKey = `ag_${crypto.randomBytes(24).toString("hex")}`;
  const apiSecret = crypto.randomBytes(32).toString("hex");
  return { apiKey, apiSecret };
}

// GET: List API keys for an agent
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const agentId = searchParams.get("agent_id");

  if (!agentId) {
    return NextResponse.json({ error: "Falta agent_id" }, { status: 400 });
  }

  // Verify agent belongs to user
  const { data: agent } = await getAdmin()
    .from("agents")
    .select("id")
    .eq("id", agentId)
    .eq("user_id", user.id)
    .single();

  if (!agent) {
    return NextResponse.json({ error: "Agente no encontrado" }, { status: 404 });
  }

  const { data, error } = await getAdmin()
    .from("agent_api_keys")
    .select("id, name, api_key, permissions, rate_limit, last_used_at, created_at, expires_at, active")
    .eq("agent_id", agentId)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) throw error;

  // Mask API secrets in response
  const keys = (data || []).map((k) => ({
    ...k,
    api_secret: "***" + k.api_key.slice(-8), // Only show last 8 chars
  }));

  return NextResponse.json({ keys });
}

// POST: Create a new API key
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { agent_id, name, permissions, rate_limit } = await req.json() as {
    agent_id?: string;
    name?: string;
    permissions?: string[];
    rate_limit?: number;
  };

  if (!agent_id) {
    return NextResponse.json({ error: "Falta agent_id" }, { status: 400 });
  }

  // Verify agent belongs to user
  const { data: agent } = await getAdmin()
    .from("agents")
    .select("id, type")
    .eq("id", agent_id)
    .eq("user_id", user.id)
    .single();

  if (!agent) {
    return NextResponse.json({ error: "Agente no encontrado" }, { status: 404 });
  }

  // Los permisos se validan contra el tipo de agente: antes se guardaba
  // cualquier string que mandara el cliente, así que una clave podía quedar con
  // permisos que ningún endpoint reconoce (inservible) o con permisos de otra
  // superficie. La UI ya solo ofrece los aplicables; esto lo hace cumplir.
  const allowed = apiPermissionsFor(agent.type as AgentType);
  const requested = permissions?.length ? permissions : allowed;
  const invalid = requested.filter((p) => !allowed.includes(p as ApiPermission));

  if (invalid.length > 0) {
    return NextResponse.json(
      {
        error: `Permisos no válidos para un agente de tipo "${agent.type}": ${invalid.join(", ")}. Permitidos: ${allowed.join(", ")}`,
      },
      { status: 400 },
    );
  }
  if (requested.length === 0) {
    return NextResponse.json({ error: "La clave necesita al menos un permiso" }, { status: 400 });
  }

  const { apiKey, apiSecret } = generateApiKey();

  const { data, error } = await getAdmin()
    .from("agent_api_keys")
    .insert({
      agent_id,
      user_id: user.id,
      name: name || "API Key",
      api_key: apiKey,
      api_secret: apiSecret,
      permissions: requested,
      rate_limit: rate_limit || 100,
    })
    .select("id, name, api_key, api_secret, permissions, rate_limit, created_at")
    .single();

  if (error) throw error;

  // Return the full secret only on creation
  return NextResponse.json({ key: data });
}

// DELETE: Revoke an API key
export async function DELETE(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const keyId = searchParams.get("id");

  if (!keyId) {
    return NextResponse.json({ error: "Falta id" }, { status: 400 });
  }

  const { error } = await getAdmin()
    .from("agent_api_keys")
    .delete()
    .eq("id", keyId)
    .eq("user_id", user.id);

  if (error) throw error;

  return NextResponse.json({ ok: true });
}
