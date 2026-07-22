import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import type { ExtractionStrategy } from "@/lib/ai/strategy";

export type Area = {
  id: string;
  user_id: string;
  business_type: string;
  business_name: string;
  city: string;
  description: string;
  objective: string;
  fit_threshold: number;
  webhook_url: string | null;
  webhook_active: boolean;
  whatsapp_active: boolean;
  telegram_active: boolean;
  telegram_chat_id: string | null;
  extraction_strategy: ExtractionStrategy | null;
  whatsapp_template_name: string | null;
  whatsapp_template_lang: string;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export async function getAreas(userId: string): Promise<Area[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("areas")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  return data || [];
}

export async function getArea(areaId: string): Promise<Area | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("areas")
    .select("*")
    .eq("id", areaId)
    .single();
  return data;
}

// Variante admin: para código que corre sin sesión de usuario (runtime.ts procesando un
// turno en background) — createClient() no tiene cookies de sesión que leer ahí.
export async function getAreaAdmin(areaId: string): Promise<Area | null> {
  const { data } = await getAdmin()
    .from("areas")
    .select("*")
    .eq("id", areaId)
    .maybeSingle();
  return data;
}

/** El Área que un agente LeadGen tiene linkeada (agents.area_id), o null si es uno
 * nuevo que todavía no guardó nada — saveAreaForAgent la crea en ese caso. */
export async function getAreaByAgentId(agentId: string, userId: string): Promise<Area | null> {
  const supabase = await createClient();
  const { data: agent } = await supabase
    .from("agents")
    .select("area_id")
    .eq("id", agentId)
    .eq("user_id", userId)
    .single();

  if (!agent?.area_id) return null;
  return getArea(agent.area_id);
}

/**
 * Crea o actualiza el Área de un agente LeadGen. Si el agente todavía no tiene una
 * (`area_id` null — caso normal de un agente recién creado), crea la fila y linkea
 * `agents.area_id` en el mismo paso; si ya tiene, actualiza esa misma fila. Así el
 * 1:1 agente↔área queda garantizado por código, no por una constraint aparte.
 */
export async function saveAreaForAgent(
  userId: string,
  agentId: string,
  fields: {
    business_type: string;
    business_name: string;
    city: string;
    description: string;
    objective: string;
    fit_threshold?: number;
    webhook_url?: string;
    webhook_active?: boolean;
    whatsapp_active?: boolean;
    telegram_active?: boolean;
    telegram_chat_id?: string;
    whatsapp_template_name?: string;
    whatsapp_template_lang?: string;
  },
): Promise<Area> {
  const supabase = await createClient();
  const { data: agent } = await supabase
    .from("agents")
    .select("area_id")
    .eq("id", agentId)
    .eq("user_id", userId)
    .single();

  const area = await upsertArea(userId, { ...fields, id: agent?.area_id ?? undefined });

  if (!agent?.area_id) {
    await supabase.from("agents").update({ area_id: area.id }).eq("id", agentId).eq("user_id", userId);
  }

  return area;
}

export async function upsertArea(
  userId: string,
  area: {
    id?: string;
    business_type: string;
    business_name: string;
    city: string;
    description: string;
    objective: string;
    fit_threshold?: number;
    webhook_url?: string;
    webhook_active?: boolean;
    whatsapp_active?: boolean;
    telegram_active?: boolean;
    telegram_chat_id?: string;
    whatsapp_template_name?: string;
    whatsapp_template_lang?: string;
  },
): Promise<Area> {
  const supabase = await createClient();
  const payload = {
    ...(area.id ? { id: area.id } : {}),
    user_id: userId,
    business_type: area.business_type,
    business_name: area.business_name,
    city: area.city,
    description: area.description,
    objective: area.objective,
    fit_threshold: area.fit_threshold ?? 70,
    webhook_url: area.webhook_url || null,
    webhook_active: area.webhook_active ?? false,
    whatsapp_active: area.whatsapp_active ?? false,
    telegram_active: area.telegram_active ?? false,
    telegram_chat_id: area.telegram_chat_id || null,
    whatsapp_template_name: area.whatsapp_template_name || null,
    whatsapp_template_lang: area.whatsapp_template_lang || "es",
    updated_at: new Date().toISOString(),
  };

  const { data } = await supabase
    .from("areas")
    .upsert(payload)
    .select()
    .single();

  return data!;
}

export async function updateStrategy(
  areaId: string,
  strategy: ExtractionStrategy,
): Promise<void> {
  const supabase = await createClient();
  await supabase
    .from("areas")
    .update({ extraction_strategy: strategy as never })
    .eq("id", areaId);
}
