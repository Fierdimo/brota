import { createClient } from "@/lib/supabase/server";

export type Lead = {
  id: string;
  user_id: string;
  area_id: string;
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
  created_at: string;
  updated_at: string;
};

export type LeadInsert = {
  user_id: string;
  area_id: string;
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
    area_id?: string;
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

  if (opts?.area_id) query = query.eq("area_id", opts.area_id);
  if (opts?.pipeline_state) query = query.eq("pipeline_state", opts.pipeline_state);
  if (opts?.limit) query = query.limit(opts.limit);

  const { data } = await query;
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
