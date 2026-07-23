import { createClient } from "@supabase/supabase-js";

const email = "verify-agents-ui@example.com";
const password = "Verify1234!";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } });

// cleanup any previous run
const { data: existing } = await admin.auth.admin.listUsers();
const prev = existing.users.find(u => u.email === email);
if (prev) {
  await admin.from("content_outputs").delete().eq("user_id", prev.id);
  await admin.from("content_drafts").delete().eq("user_id", prev.id);
  await admin.from("agents").delete().eq("user_id", prev.id);
  await admin.from("subscriptions").delete().eq("user_id", prev.id);
  await admin.auth.admin.deleteUser(prev.id);
}

const { data: created, error: createErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (createErr) throw createErr;
const userId = created.user.id;
console.log("user_id", userId);

const { error: subErr } = await admin.from("subscriptions").insert({
  user_id: userId,
  type: "content",
  plan: "content",
  status: "active",
  stripe_subscription_id: "sub_verify_" + userId.slice(0, 8),
  stripe_price_id: "price_verify_content",
  current_period_end: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
  credits_limit: 50000,
  credits_used: 0,
});
if (subErr) throw subErr;

const { data: agent, error: agentErr } = await admin.from("agents").insert({
  user_id: userId,
  type: "content",
  name: "Agente de Contenido Verify",
  status: "active",
  config: {
    business_name: "Café Verify",
    business_type: "cafetería",
    city: "Bogotá",
    tone: "profesional",
    platforms: ["linkedin", "instagram"],
    topics: ["café de especialidad", "promociones"],
  },
  usage_count: 0,
  usage_limit: 50000,
}).select().single();
if (agentErr) throw agentErr;
console.log("agent_id", agent.id);

console.log(JSON.stringify({ email, password, userId, agentId: agent.id }));
