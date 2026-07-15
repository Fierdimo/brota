import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";

// GET: List user's WhatsApp line requests
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data, error } = await getAdmin()
    .from("whatsapp_line_requests")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return NextResponse.json({ requests: data || [] });
}

// POST: Request a new WhatsApp line
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { agent_id } = await req.json() as { agent_id?: string };

  // Check if user already has a pending request
  const { data: existing } = await getAdmin()
    .from("whatsapp_line_requests")
    .select("id")
    .eq("user_id", user.id)
    .eq("status", "pending")
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      { error: "Ya tenés una solicitud pendiente. Esperá a que sea procesada." },
      { status: 400 }
    );
  }

  // Check if user already has an active platform WhatsApp line
  const { data: activeLine } = await getAdmin()
    .from("user_integrations")
    .select("id")
    .eq("user_id", user.id)
    .eq("provider", "whatsapp")
    .eq("platform_provided", true)
    .eq("status", "active")
    .maybeSingle();

  if (activeLine) {
    return NextResponse.json(
      { error: "Ya tenés una línea de WhatsApp activa proporcionada por la plataforma." },
      { status: 400 }
    );
  }

  // Create the request
  const { data, error } = await getAdmin()
    .from("whatsapp_line_requests")
    .insert({
      user_id: user.id,
      agent_id: agent_id || null,
      status: "pending",
    })
    .select("*")
    .single();

  if (error) throw error;

  return NextResponse.json({ request: data });
}
