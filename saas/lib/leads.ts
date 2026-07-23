import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import type { ContactLink } from "@/lib/extract/types";

export type ContactStatus = "no_contactado" | "pendiente_plantilla" | "enviado" | "fallido" | "respondido";

export type Lead = {
  id: string;
  user_id: string;
  agent_id: string;
  nombre: string;
  industria: string | null;
  ciudad: string | null;
  web: string | null;
  telefono: string | null;
  notas: string | null;
  fit_score: number;
  fit_label: string;
  pain_points: string[] | null;
  reasoning: string | null;
  opportunity_type: string | null;
  opportunity_detail: string | null;
  estimated_value: number | null;
  pipeline_state: string;
  source: string;
  source_url: string | null;
  delivered_to: string[];
  first_message: string | null;
  contact_link: ContactLink | null;
  contact_status: ContactStatus;
  contact_sent_at: string | null;
  contact_error: string | null;
  conversation_id: string | null;
  created_at: string;
  updated_at: string;
};

export type LeadInsert = {
  user_id: string;
  agent_id: string;
  nombre: string;
  industria?: string | null;
  ciudad?: string | null;
  web?: string | null;
  telefono?: string | null;
  notas?: string | null;
  fit_score: number;
  fit_label: string;
  pain_points?: string[] | null;
  reasoning?: string | null;
  opportunity_type?: string | null;
  opportunity_detail?: string | null;
  estimated_value?: number | null;
  pipeline_state?: string;
  source: string;
  source_url?: string;
  delivered_to?: string[];
  first_message?: string | null;
  contact_link?: ContactLink | null;
};

export async function saveLead(lead: LeadInsert): Promise<Lead> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("leads")
    .insert(lead)
    .select()
    .single();
  return data!;
}

export async function saveLeads(leads: LeadInsert[]): Promise<Lead[]> {
  if (leads.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("leads")
    .insert(leads)
    .select();
  return data || [];
}

export async function getLeads(
  userId: string,
  opts?: {
    agent_id?: string;
    pipeline_state?: string;
    limit?: number;
  },
): Promise<Lead[]> {
  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (opts?.agent_id) query = query.eq("agent_id", opts.agent_id);
  if (opts?.pipeline_state) query = query.eq("pipeline_state", opts.pipeline_state);
  if (opts?.limit) query = query.limit(opts.limit);

  const { data, error } = await query;
  // Descartar el error hacía que un problema de permisos se viera igual que
  // "no hay leads": la lista salía vacía y no había nada que investigar. Un
  // GRANT faltante para `authenticated` pasó desapercibido justamente así.
  if (error) {
    console.error("[leads] Error consultando leads:", error.message);
    throw new Error(`No se pudieron cargar los leads: ${error.message}`);
  }
  return data || [];
}

export async function updateLeadState(
  leadId: string,
  state: string,
): Promise<void> {
  const supabase = await createClient();
  await supabase
    .from("leads")
    .update({ pipeline_state: state, updated_at: new Date().toISOString() })
    .eq("id", leadId);
}

export async function markDelivered(
  leadId: string,
  channel: string,
): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("append_delivered", {
    lead_id: leadId,
    channel,
  });
}

// Estas tres corren desde /api/extract (mismo request que ya usa el usuario
// autenticado) y potencialmente desde el worker más adelante — getAdmin() en vez de
// createClient() para no depender de que haya una sesión de cookies en el contexto que
// llame.

// Sin userId: la llama runtime.ts (background, sin sesión de usuario) para resolver el
// contexto de una conversación de outreach ya en curso — el conversation_id ya prueba
// pertenencia (getOrCreateConversation lo creó atado al mismo user_id/agent_id).
export async function getLeadByConversationId(conversationId: string): Promise<Lead | null> {
  const { data } = await getAdmin()
    .from("leads")
    .select("*")
    .eq("conversation_id", conversationId)
    .maybeSingle();
  return (data as Lead) ?? null;
}

export async function getLeadById(leadId: string, userId: string): Promise<Lead | null> {
  const { data } = await getAdmin()
    .from("leads")
    .select("*")
    .eq("id", leadId)
    .eq("user_id", userId)
    .maybeSingle();
  return (data as Lead) ?? null;
}

export async function markLeadContacted(
  leadId: string,
  params: { conversationId: string },
): Promise<void> {
  await getAdmin()
    .from("leads")
    .update({
      contact_status: "enviado",
      contact_sent_at: new Date().toISOString(),
      conversation_id: params.conversationId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", leadId);
}

export async function markLeadContactFailed(leadId: string, error: string): Promise<void> {
  await getAdmin()
    .from("leads")
    .update({ contact_status: "fallido", contact_error: error, updated_at: new Date().toISOString() })
    .eq("id", leadId);
}

export async function markLeadPendingTemplate(leadId: string): Promise<void> {
  await getAdmin()
    .from("leads")
    .update({ contact_status: "pendiente_plantilla", updated_at: new Date().toISOString() })
    .eq("id", leadId);
}
