import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";

// GET: OAuth callback from Google Calendar
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state"); // userId
  const error = searchParams.get("error");

  if (error) {
    return NextResponse.redirect(new URL(`/dashboard?calendar=error&reason=${error}`, req.url));
  }

  if (!code || !state) {
    return NextResponse.redirect(new URL("/dashboard?calendar=error&reason=missing_params", req.url));
  }

  const userId = state;

  try {
    // Exchange code for tokens
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID || "",
        client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
        code,
        grant_type: "authorization_code",
        redirect_uri: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/google-calendar/callback`,
      }),
    });

    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      console.error("[google-calendar] Token exchange failed:", err);
      return NextResponse.redirect(new URL("/dashboard?calendar=error&reason=token_exchange_failed", req.url));
    }

    const tokens = await tokenRes.json();

    // Get user info
    const userRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });

    let googleEmail = "";
    let googleUserId = "";

    if (userRes.ok) {
      const userInfo = await userRes.json();
      googleEmail = userInfo.email || "";
      googleUserId = userInfo.id || "";
    }

    // Upsert integration
    const { data: existing } = await getAdmin()
      .from("google_calendar_integrations")
      .select("id")
      .eq("user_id", userId)
      .single();

    const tokenExpiry = new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString();

    if (existing) {
      await getAdmin()
        .from("google_calendar_integrations")
        .update({
          google_user_id: googleUserId,
          email: googleEmail,
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token,
          token_expiry: tokenExpiry,
          status: "active",
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);
    } else {
      await getAdmin()
        .from("google_calendar_integrations")
        .insert({
          user_id: userId,
          google_user_id: googleUserId,
          email: googleEmail,
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token,
          token_expiry: tokenExpiry,
          calendar_id: "primary",
          status: "active",
        });
    }

    return NextResponse.redirect(new URL("/dashboard?calendar=connected", req.url));
  } catch (e) {
    console.error("[google-calendar] Callback error:", e);
    return NextResponse.redirect(new URL("/dashboard?calendar=error&reason=internal", req.url));
  }
}
