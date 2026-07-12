import { createClient } from "@/lib/supabase/server";

type NicheMemory = {
  niche_key: string;
  business_type: string;
  strategy: Record<string, unknown>;
  signal_patterns: string[];
  total_generated: number;
  total_accepted: number;
  success_rate: number;
};

function nicheKey(type: string): string {
  return type
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

export async function getNicheMemory(businessType: string): Promise<NicheMemory | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("niche_memory")
    .select("*")
    .eq("niche_key", nicheKey(businessType))
    .single();
  return data;
}

export async function recordExtraction(
  businessType: string,
  generated: number,
  accepted: number,
): Promise<void> {
  const supabase = await createClient();
  const key = nicheKey(businessType);

  const { data } = await supabase
    .from("niche_memory")
    .select("total_generated, total_accepted")
    .eq("niche_key", key)
    .single();

  if (data) {
    const tg = data.total_generated + generated;
    const ta = data.total_accepted + accepted;
    await supabase
      .from("niche_memory")
      .update({
        total_generated: tg,
        total_accepted: ta,
        success_rate: tg > 0 ? Math.round((ta / tg) * 100) / 100 : 0,
        updated_at: new Date().toISOString(),
      })
      .eq("niche_key", key);
  }
}

export async function saveStrategy(
  businessType: string,
  strategy: Record<string, unknown>,
  signalPatterns: string[],
): Promise<void> {
  const supabase = await createClient();
  const key = nicheKey(businessType);

  await supabase.from("niche_memory").upsert(
    {
      niche_key: key,
      business_type: businessType,
      strategy,
      signal_patterns: signalPatterns,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "niche_key" },
  );
}
