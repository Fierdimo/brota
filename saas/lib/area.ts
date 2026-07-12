import { createClient } from "@/lib/supabase/server";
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
