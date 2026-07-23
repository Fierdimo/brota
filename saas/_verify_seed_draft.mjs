import { createClient } from "@supabase/supabase-js";
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } });

const userId = "a169a1d6-963f-4484-af35-783563b20b13";
const agentId = "45539a34-0d86-4ded-9d81-952ef3b316ae";

// clean prior drafts/outputs
await admin.from("content_outputs").delete().eq("agent_id", agentId);
await admin.from("content_drafts").delete().eq("agent_id", agentId);

const { data: draft, error } = await admin.from("content_drafts").insert({
  agent_id: agentId,
  user_id: userId,
  objective: "Promocionar el café de especialidad de la semana",
  key_message: "Nuestro café de especialidad de origen colombiano ya está disponible",
  talking_points: ["Origen Huila", "Notas de chocolate y caramelo", "Tueste medio"],
  hashtags: ["cafe", "especialidad", "bogota"],
  cta: "Vení a probarlo esta semana",
  status: "approved",
}).select().single();
if (error) throw error;
console.log("draft_id", draft.id);

// one existing output (post) so the draft already has one generation
const { data: out, error: oe } = await admin.from("content_outputs").insert({
  draft_id: draft.id,
  agent_id: agentId,
  user_id: userId,
  platform: "linkedin",
  format: "post",
  body: "Post existente de prueba sobre el café de especialidad.",
  hashtags: ["cafe"],
  status: "draft",
}).select().single();
if (oe) throw oe;
console.log("existing_output_id", out.id);
