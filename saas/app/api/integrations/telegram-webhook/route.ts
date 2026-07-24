import { NextResponse } from "next/server";
import { decrypt } from "@/lib/crypto";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import { setTelegramWebhook, getTelegramWebhookInfo, deleteTelegramWebhook } from "@/lib/channels/telegram";

// GET: obtener info del webhook de Telegram
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data: integration } = await getAdmin()
    .from("user_integrations")
    .select("credentials")
    .eq("user_id", user.id)
    .eq("provider", "telegram")
    .eq("status", "active")
    .single();

  if (!integration) {
    return NextResponse.json({ error: "Telegram no configurado" }, { status: 404 });
  }

  const botToken = integration.credentials?.bot_token ? decrypt(integration.credentials.bot_token) : null;
  if (!botToken) {
    return NextResponse.json({ error: "Bot token no encontrado" }, { status: 400 });
  }

  const info = await getTelegramWebhookInfo(botToken);
  return NextResponse.json(info);
}

// POST: configurar webhook de Telegram
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json();
  const { agentId } = body as { agentId?: string };

  if (!agentId) {
    return NextResponse.json({ error: "Falta agentId" }, { status: 400 });
  }

  const { data: integration } = await getAdmin()
    .from("user_integrations")
    .select("credentials")
    .eq("user_id", user.id)
    .eq("provider", "telegram")
    .eq("status", "active")
    .single();

  if (!integration) {
    return NextResponse.json({ error: "Telegram no configurado" }, { status: 404 });
  }

  const botToken = integration.credentials?.bot_token ? decrypt(integration.credentials.bot_token) : null;
  if (!botToken) {
    return NextResponse.json({ error: "Bot token no encontrado" }, { status: 400 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://tu-dominio.com";
  const url = `${baseUrl}/api/webhooks/telegram?agent_id=${agentId}`;
  const result = await setTelegramWebhook(botToken, url);

  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true, url });
}

// DELETE: eliminar webhook de Telegram
export async function DELETE() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data: integration } = await getAdmin()
    .from("user_integrations")
    .select("credentials")
    .eq("user_id", user.id)
    .eq("provider", "telegram")
    .eq("status", "active")
    .single();

  if (!integration) {
    return NextResponse.json({ error: "Telegram no configurado" }, { status: 404 });
  }

  const botToken = integration.credentials?.bot_token ? decrypt(integration.credentials.bot_token) : null;
  if (!botToken) {
    return NextResponse.json({ error: "Bot token no encontrado" }, { status: 400 });
  }

  const result = await deleteTelegramWebhook(botToken);
  if (!result.success) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
