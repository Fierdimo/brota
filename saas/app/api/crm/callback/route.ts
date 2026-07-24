import { NextResponse } from "next/server";
import { encrypt } from "@/lib/crypto";
import { getAdmin } from "@/lib/admin";
import { CRM_PROVIDERS } from "@/lib/crm";

// GET: OAuth callback from CRM
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");

  if (error) {
    return NextResponse.redirect(new URL(`/dashboard?crm=error&reason=${error}`, req.url));
  }

  if (!code || !state) {
    return NextResponse.redirect(new URL("/dashboard?crm=error&reason=missing_params", req.url));
  }

  // Parse state: userId:provider
  const [userId, provider] = state.split(":");
  if (!userId || !provider) {
    return NextResponse.redirect(new URL("/dashboard?crm=error&reason=invalid_state", req.url));
  }

  const crmConfig = CRM_PROVIDERS[provider as keyof typeof CRM_PROVIDERS];
  if (!crmConfig) {
    return NextResponse.redirect(new URL("/dashboard?crm=error&reason=unknown_provider", req.url));
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  try {
    // Exchange code for tokens
    let tokenData: Record<string, unknown>;

    if (provider === "hubspot") {
      const res = await fetch(crmConfig.tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: process.env.HUBSPOT_CLIENT_ID || "",
          client_secret: process.env.HUBSPOT_CLIENT_SECRET || "",
          redirect_uri: `${appUrl}/api/crm/callback`,
          code,
        }),
      });
      tokenData = await res.json();
    } else if (provider === "pipedrive") {
      const res = await fetch(crmConfig.tokenUrl, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          client_id: process.env.PIPEDRIVE_CLIENT_ID || "",
          client_secret: process.env.PIPEDRIVE_CLIENT_SECRET || "",
          redirect_uri: `${appUrl}/api/crm/callback`,
          code,
        }),
      });
      tokenData = await res.json();
    } else {
      return NextResponse.redirect(new URL("/dashboard?crm=error&reason=unsupported_provider", req.url));
    }

    if (!tokenData.access_token) {
      console.error("[CRM] Token exchange failed:", tokenData);
      return NextResponse.redirect(new URL("/dashboard?crm=error&reason=token_exchange_failed", req.url));
    }

    // Store or update the CRM integration
    const { error: upsertError } = await getAdmin()
      .from("crm_integrations")
      .upsert({
        user_id: userId,
        provider,
        access_token: encrypt(tokenData.access_token as string),
        refresh_token: tokenData.refresh_token ? encrypt(tokenData.refresh_token as string) : null,
        expires_at: tokenData.expires_in
          ? new Date(Date.now() + (tokenData.expires_in as number) * 1000).toISOString()
          : null,
        status: "active",
      }, { onConflict: "user_id,provider" });

    if (upsertError) {
      console.error("[CRM] Upsert error:", upsertError);
      return NextResponse.redirect(new URL("/dashboard?crm=error&reason=database_error", req.url));
    }

    return NextResponse.redirect(new URL("/dashboard?crm=success", req.url));
  } catch (e) {
    console.error("[CRM] Callback error:", e);
    return NextResponse.redirect(new URL("/dashboard?crm=error&reason=server_error", req.url));
  }
}
