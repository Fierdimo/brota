import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { checkAdmin } from "@/lib/admin-auth";

// GET: List all pending WhatsApp line requests (admin only)
export async function GET(req: Request) {
  const admin = await checkAdmin();
  if (!admin) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || "pending";

  const { data, error } = await getAdmin()
    .from("whatsapp_line_requests")
    .select(`
      *,
      agents:agent_id (name, type)
    `)
    .eq("status", status)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return NextResponse.json({ requests: data || [] });
}

// PUT: Update a WhatsApp line request (approve/reject/activate)
export async function PUT(req: Request) {
  const admin = await checkAdmin();
  if (!admin) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { request_id, status, phone_number, notes } = await req.json() as {
    request_id: string;
    status: string;
    phone_number?: string;
    notes?: string;
  };

  if (!request_id || !status) {
    return NextResponse.json({ error: "Faltan request_id o status" }, { status: 400 });
  }

  // Get the request
  const { data: request } = await getAdmin()
    .from("whatsapp_line_requests")
    .select("*")
    .eq("id", request_id)
    .single();

  if (!request) {
    return NextResponse.json({ error: "Solicitud no encontrada" }, { status: 404 });
  }

  // Update the request
  const updateData: Record<string, unknown> = {
    status,
    notes: notes || null,
    updated_at: new Date().toISOString(),
  };

  if (status === "active" && phone_number) {
    updateData.phone_number = phone_number;
    updateData.activated_at = new Date().toISOString();

    // Also create/update the user's WhatsApp integration
    const { error: intError } = await getAdmin()
      .from("user_integrations")
      .upsert({
        user_id: request.user_id,
        provider: "whatsapp",
        credentials: {
          phone_number_id: "PENDING_SETUP",
          access_token: "PENDING_SETUP",
        },
        config: { phone_number },
        platform_provided: true,
        status: "active",
      }, { onConflict: "user_id,provider" });

    if (intError) {
      console.error("Error creating WhatsApp integration:", intError);
    }
  }

  const { error } = await getAdmin()
    .from("whatsapp_line_requests")
    .update(updateData)
    .eq("id", request_id);

  if (error) throw error;

  return NextResponse.json({ ok: true });
}
