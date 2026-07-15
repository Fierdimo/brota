import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";

// Supported CRM providers
export const CRM_PROVIDERS = {
  hubspot: {
    name: "HubSpot",
    authUrl: "https://app.hubspot.com/oauth/authorize",
    tokenUrl: "https://api.hubapi.com/oauth/v1/token",
    scopes: ["contacts", "tickets"],
    baseUrl: "https://api.hubapi.com",
  },
  pipedrive: {
    name: "Pipedrive",
    authUrl: "https://oauth.pipedrive.com/oauth/authorize",
    tokenUrl: "https://oauth.pipedrive.com/oauth/token",
    scopes: ["contacts", "deals", "activities"],
    baseUrl: "https://api.pipedrive.com/v1",
  },
  salesforce: {
    name: "Salesforce",
    authUrl: "https://login.salesforce.com/services/oauth2/authorize",
    tokenUrl: "https://login.salesforce.com/services/oauth2/token",
    scopes: ["api", "refresh_token"],
    baseUrl: "",
  },
};

// GET: List CRM integrations for user
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data, error } = await getAdmin()
    .from("crm_integrations")
    .select("id, provider, status, last_sync_at, created_at, extra_config")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) throw error;

  // Mask tokens
  const integrations = (data || []).map((i) => ({
    ...i,
    access_token: undefined,
    refresh_token: undefined,
  }));

  return NextResponse.json({ integrations });
}

// POST: Start OAuth flow for a CRM
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { provider } = await req.json() as { provider?: string };

  if (!provider || !CRM_PROVIDERS[provider as keyof typeof CRM_PROVIDERS]) {
    return NextResponse.json({ error: "Provider no soportado" }, { status: 400 });
  }

  const crmConfig = CRM_PROVIDERS[provider as keyof typeof CRM_PROVIDERS];
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  // Build OAuth URL
  let authUrl = "";

  if (provider === "hubspot") {
    const clientId = process.env.HUBSPOT_CLIENT_ID;
    if (!clientId) {
      return NextResponse.json({ error: "HubSpot no configurado" }, { status: 500 });
    }
    authUrl = `${crmConfig.authUrl}?client_id=${clientId}&redirect_uri=${appUrl}/api/crm/callback&scope=${crmConfig.scopes.join("+")}&state=${user.id}:${provider}`;
  } else if (provider === "pipedrive") {
    const clientId = process.env.PIPEDRIVE_CLIENT_ID;
    if (!clientId) {
      return NextResponse.json({ error: "Pipedrive no configurado" }, { status: 500 });
    }
    authUrl = `${crmConfig.authUrl}?client_id=${clientId}&redirect_uri=${appUrl}/api/crm/callback&scope=${crmConfig.scopes.join(" ")}&state=${user.id}:${provider}`;
  }

  return NextResponse.json({ authUrl });
}

// DELETE: Disconnect CRM integration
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
    .from("crm_integrations")
    .delete()
    .eq("user_id", user.id)
    .eq("provider", provider);

  if (error) throw error;

  return NextResponse.json({ ok: true });
}
