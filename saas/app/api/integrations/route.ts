import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";

// GET: obtener integraciones del usuario
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data, error } = await getAdmin()
    .from("user_integrations")
    .select("id, provider, status, config, last_verified_at, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return NextResponse.json({ integrations: data || [] });
}

// POST: crear/actualizar integración
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json();
  const { provider, credentials, config } = body as {
    provider: string;
    credentials: Record<string, string>;
    config?: Record<string, string>;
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

  // Upsert: una integración por provider por usuario
  const { data, error } = await getAdmin()
    .from("user_integrations")
    .upsert({
      user_id: user.id,
      provider,
      credentials,
      config: config || {},
      status: "active",
      last_verified_at: new Date().toISOString(),
    }, { onConflict: "user_id,provider" })
    .select("id, provider, status, config, last_verified_at")
    .single();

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

  if (!provider) {
    return NextResponse.json({ error: "Falta provider" }, { status: 400 });
  }

  const { error } = await getAdmin()
    .from("user_integrations")
    .delete()
    .eq("user_id", user.id)
    .eq("provider", provider);

  if (error) throw error;
  return NextResponse.json({ ok: true });
}
