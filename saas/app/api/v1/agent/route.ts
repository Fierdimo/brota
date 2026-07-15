import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { runAgent } from "@/lib/runtime";
import { createClient } from "@/lib/supabase/server";

// Verify API key and return agent info
async function verifyApiKey(apiKey: string, apiSecret: string) {
  const { data: keyData } = await getAdmin()
    .from("agent_api_keys")
    .select("*")
    .eq("api_key", apiKey)
    .eq("api_secret", apiSecret)
    .eq("active", true)
    .single();

  if (!keyData) return null;

  // Check expiration
  if (keyData.expires_at && new Date(keyData.expires_at) < new Date()) {
    return null;
  }

  // Get agent
  const { data: agent } = await getAdmin()
    .from("agents")
    .select("id, user_id, type, config, status")
    .eq("id", keyData.agent_id)
    .single();

  if (!agent || agent.status !== "active") return null;

  // Update last_used_at
  await getAdmin()
    .from("agent_api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", keyData.id);

  return { key: keyData, agent };
}

// POST: Send a message to an agent via API
export async function POST(req: Request) {
  try {
    // Authenticate via API key
    const authHeader = req.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Missing or invalid Authorization header" }, { status: 401 });
    }

    const [apiKey, apiSecret] = authHeader.slice(7).split(":");
    if (!apiKey || !apiSecret) {
      return NextResponse.json({ error: "Invalid API key format. Use: Bearer api_key:api_secret" }, { status: 401 });
    }

    const auth = await verifyApiKey(apiKey, apiSecret);
    if (!auth) {
      return NextResponse.json({ error: "Invalid or expired API key" }, { status: 401 });
    }

    // Check permissions
    const permissions = auth.key.permissions as string[];
    if (!permissions.includes("send_message")) {
      return NextResponse.json({ error: "API key doesn't have send_message permission" }, { status: 403 });
    }

    // Parse request
    const body = await req.json();
    const { message, conversation_id, metadata } = body as {
      message?: string;
      conversation_id?: string;
      metadata?: Record<string, unknown>;
    };

    if (!message) {
      return NextResponse.json({ error: "Missing message" }, { status: 400 });
    }

    const { agent } = auth;

    // Get or create conversation
    let convId = conversation_id;
    if (!convId) {
      // Create a new conversation for this API call
      const channelId = `api_${Date.now()}`;
      const { data: conv } = await getAdmin()
        .from("conversations")
        .insert({
          user_id: agent.user_id,
          agent_id: agent.id,
          channel: "api",
          channel_id: channelId,
          metadata: metadata || {},
        })
        .select("id")
        .single();
      convId = conv?.id;
    }

    if (!convId) {
      return NextResponse.json({ error: "Failed to create conversation" }, { status: 500 });
    }

    // Save user message
    await getAdmin()
      .from("messages")
      .insert({
        conversation_id: convId,
        role: "user",
        content: message,
      });

    // Run agent
    const result = await runAgent(
      agent.id,
      agent.user_id,
      agent.type,
      {
        business_name: String(agent.config?.business_name || ""),
        business_type: String(agent.config?.business_type || ""),
        city: String(agent.config?.city || ""),
        tone: String(agent.config?.tone || "profesional"),
        business_hours: String(agent.config?.business_hours || ""),
        welcome_message: String(agent.config?.welcome_message || ""),
      },
      message,
      { conversationId: convId }
    );

    // Save assistant message
    await getAdmin()
      .from("messages")
      .insert({
        conversation_id: convId,
        role: "assistant",
        content: result.output,
      });

    return NextResponse.json({
      response: result.output,
      conversation_id: convId,
      metadata: {
        agent_id: agent.id,
        agent_type: agent.type,
      },
    });
  } catch (error) {
    console.error("[agent-api] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// GET: Get conversation history
export async function GET(req: Request) {
  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Missing or invalid Authorization header" }, { status: 401 });
    }

    const [apiKey, apiSecret] = authHeader.slice(7).split(":");
    if (!apiKey || !apiSecret) {
      return NextResponse.json({ error: "Invalid API key format" }, { status: 401 });
    }

    const auth = await verifyApiKey(apiKey, apiSecret);
    if (!auth) {
      return NextResponse.json({ error: "Invalid or expired API key" }, { status: 401 });
    }

    // Check permissions
    const permissions = auth.key.permissions as string[];
    if (!permissions.includes("read_conversations")) {
      return NextResponse.json({ error: "API key doesn't have read_conversations permission" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const conversationId = searchParams.get("conversation_id");

    if (!conversationId) {
      return NextResponse.json({ error: "Missing conversation_id" }, { status: 400 });
    }

    // Verify conversation belongs to this agent
    const { data: conv } = await getAdmin()
      .from("conversations")
      .select("id")
      .eq("id", conversationId)
      .eq("agent_id", auth.agent.id)
      .single();

    if (!conv) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    // Get messages
    const { data: messages } = await getAdmin()
      .from("messages")
      .select("role, content, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

    return NextResponse.json({ messages: messages || [] });
  } catch (error) {
    console.error("[agent-api] Error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
