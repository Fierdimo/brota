import { getAdmin } from "@/lib/admin";
import { encrypt, decrypt } from "@/lib/crypto";

export type CalendarEventConfig = {
  enabled: boolean;
  autoCreateEvents: boolean;
  defaultDuration: number; // minutes
  calendarId: string;
};

export type GoogleCalendarIntegration = {
  id: string;
  user_id: string;
  google_user_id: string;
  email: string;
  access_token: string;
  refresh_token: string | null;
  token_expiry: string | null;
  calendar_id: string;
  status: string;
};

// Get Google Calendar integration for a user
export async function getGoogleCalendarIntegration(userId: string): Promise<GoogleCalendarIntegration | null> {
  const { data } = await getAdmin()
    .from("google_calendar_integrations")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "active")
    .single();

  return data;
}

// Get calendar config from agent's config JSON
export async function getAgentCalendarConfig(agentId: string): Promise<CalendarEventConfig | null> {
  const { data } = await getAdmin()
    .from("agents")
    .select("config")
    .eq("id", agentId)
    .single();

  if (!data?.config) return null;
  const config = data.config as Record<string, unknown>;
  const calendar = config.calendar as Record<string, unknown> | undefined;
  if (!calendar?.enabled) return null;

  return {
    enabled: true,
    autoCreateEvents: calendar.autoCreateEvents !== false,
    defaultDuration: (calendar.defaultDuration as number) || 30,
    calendarId: (calendar.calendarId as string) || "primary",
  };
}

// Update calendar config in agent
export async function updateAgentCalendarConfig(agentId: string, calConfig: CalendarEventConfig): Promise<void> {
  const { data } = await getAdmin()
    .from("agents")
    .select("config")
    .eq("id", agentId)
    .single();

  const config = (data?.config || {}) as Record<string, unknown>;
  await getAdmin()
    .from("agents")
    .update({ config: { ...config, calendar: calConfig } })
    .eq("id", agentId);
}

// Refresh access token if expired
async function refreshAccessToken(integration: GoogleCalendarIntegration): Promise<string> {
  if (!integration.refresh_token) {
    throw new Error("No refresh token available. Please reconnect Google Calendar.");
  }

  // Check if token is still valid (with 5 min buffer)
  if (integration.token_expiry) {
    const expiry = new Date(integration.token_expiry);
    const now = new Date();
    const bufferMs = 5 * 60 * 1000;
    if (expiry.getTime() > now.getTime() + bufferMs) {
      return decrypt(integration.access_token);
    }
  }

  // Refresh the token
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      refresh_token: decrypt(integration.refresh_token),
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error("[google-calendar] Token refresh failed:", err);
    throw new Error("Failed to refresh Google token. Please reconnect.");
  }

  const data = await res.json();
  const newToken = data.access_token;
  const newExpiry = new Date(Date.now() + (data.expires_in || 3600) * 1000).toISOString();

  // Update in DB
  await getAdmin()
    .from("google_calendar_integrations")
    .update({ access_token: encrypt(newToken), token_expiry: newExpiry, updated_at: new Date().toISOString() })
    .eq("id", integration.id);

  return newToken;
}

// Create a calendar event
export async function createCalendarEvent(
  userId: string,
  event: {
    summary: string;
    description?: string;
    start: string; // ISO string
    end?: string; // ISO string, defaults to start + defaultDuration
    attendees?: string[];
    location?: string;
  },
  agentId?: string
): Promise<{ success: boolean; eventId?: string; eventUrl?: string; error?: string }> {
  const integration = await getGoogleCalendarIntegration(userId);
  if (!integration) {
    return { success: false, error: "Google Calendar no conectado" };
  }

  try {
    const token = await refreshAccessToken(integration);

    // Calculate end time if not provided
    const startDate = new Date(event.start);
    const endDate = event.end ? new Date(event.end) : new Date(startDate.getTime() + 30 * 60 * 1000);

    const body: Record<string, unknown> = {
      summary: event.summary,
      description: event.description || "",
      start: {
        dateTime: startDate.toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      end: {
        dateTime: endDate.toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    };

    if (event.location) body.location = event.location;
    if (event.attendees && event.attendees.length > 0) {
      body.attendees = event.attendees.map((email) => ({ email }));
    }

    const calId = integration.calendar_id || "primary";
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      }
    );

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error?.message || "Google Calendar API error");
    }

    // Log sync
    await getAdmin().from("crm_sync_logs").insert({
      user_id: userId,
      agent_id: agentId || null,
      crm_integration: integration.id,
      entity_type: "calendar_event",
      entity_id: data.id || "",
      direction: "push",
      status: "success",
      crm_entity_id: data.id,
    });

    const eventUrl = `https://calendar.google.com/calendar/event?eid=${btoa(data.id!).replace(/=/g, "")}`;

    return { success: true, eventId: data.id, eventUrl };
  } catch (e) {
    const errorMsg = e instanceof Error ? e.message : "Unknown error";
    console.error("[google-calendar] Error creating event:", errorMsg);

    // Log failed sync
    try {
      const int = await getGoogleCalendarIntegration(userId);
      if (int) {
        await getAdmin().from("crm_sync_logs").insert({
          user_id: userId,
          agent_id: agentId || null,
          crm_integration: int.id,
          entity_type: "calendar_event",
          entity_id: "",
          direction: "push",
          status: "failed",
          error_message: errorMsg,
        });
      }
    } catch { /* ignore log errors */ }

    return { success: false, error: errorMsg };
  }
}

// List upcoming events
export async function listCalendarEvents(
  userId: string,
  timeMin?: string,
  timeMax?: string,
  maxResults = 10
): Promise<{ success: boolean; events?: Array<{ id: string; summary: string; start: string; end: string; htmlLink: string }>; error?: string }> {
  const integration = await getGoogleCalendarIntegration(userId);
  if (!integration) {
    return { success: false, error: "Google Calendar no conectado" };
  }

  try {
    const token = await refreshAccessToken(integration);
    const calId = integration.calendar_id || "primary";

    const params = new URLSearchParams({
      maxResults: maxResults.toString(),
      orderBy: "startTime",
      singleEvents: "true",
    });

    if (timeMin) params.append("timeMin", timeMin);
    else params.append("timeMin", new Date().toISOString());
    if (timeMax) params.append("timeMax", timeMax);

    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events?${params}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || "Google Calendar API error");

    const events = (data.items || []).map((item: any) => ({
      id: item.id,
      summary: item.summary || "(Sin título)",
      start: item.start?.dateTime || item.start?.date || "",
      end: item.end?.dateTime || item.end?.date || "",
      htmlLink: item.htmlLink,
    }));

    return { success: true, events };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "Unknown error" };
  }
}

// Get OAuth URL for Google Calendar
export function getGoogleCalendarAuthUrl(userId: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/google-calendar/callback`;

  const scopes = [
    "https://www.googleapis.com/auth/calendar",
    "https://www.googleapis.com/auth/calendar.events",
    "openid",
    "email",
  ];

  const params = new URLSearchParams({
    client_id: clientId || "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: scopes.join(" "),
    access_type: "offline",
    prompt: "consent",
    state: userId,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}
