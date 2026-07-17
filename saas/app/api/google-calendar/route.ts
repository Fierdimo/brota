import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getGoogleCalendarAuthUrl, getGoogleCalendarIntegration } from "@/lib/calendar";

// GET: Get Google Calendar connection status or start OAuth
export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");

  // Start OAuth flow
  if (action === "connect") {
    const url = getGoogleCalendarAuthUrl(user.id);
    return NextResponse.json({ url });
  }

  // Get connection status
  const integration = await getGoogleCalendarIntegration(user.id);
  return NextResponse.json({
    connected: !!integration,
    email: integration?.email || null,
    calendarId: integration?.calendar_id || "primary",
  });
}

// DELETE: Disconnect Google Calendar
export async function DELETE(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { getAdmin } = await import("@/lib/admin");
  await getAdmin()
    .from("google_calendar_integrations")
    .update({ status: "disconnected" })
    .eq("user_id", user.id);

  return NextResponse.json({ ok: true });
}
