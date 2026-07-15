import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import { getArea } from "@/lib/area";
import { extractLeads } from "@/lib/extract";
import { analyzeLeads } from "@/lib/ai/analyze";
import { saveLeads, type LeadInsert } from "@/lib/leads";
import { deliverLead } from "@/lib/delivery";
import { getNicheMemory, saveStrategy, recordExtraction } from "@/lib/memory";
import { buildKnowledgeContext } from "@/lib/knowledge/inject";
import { getAccount, checkAccess, incrementUsage } from "@/lib/account";

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const access = await checkAccess(user.id);
  if (!access.allowed) {
    return NextResponse.json(
      { error: "limit", reason: access.reason, account: access.account },
      { status: 402 },
    );
  }

  const { area_id } = await req.json();
  if (!area_id) return NextResponse.json({ error: "Falta area_id" }, { status: 400 });

  const area = await getArea(area_id);
  if (!area || area.user_id !== user.id) {
    return NextResponse.json({ error: "Área no encontrada" }, { status: 404 });
  }

  // 1. Obtener o generar estrategia
  let strategy: import("@/lib/ai/strategy").ExtractionStrategy | null = area.extraction_strategy;
  if (!strategy) {
    const memory = await getNicheMemory(area.business_type);
    if (memory?.strategy) {
      strategy = memory.strategy as import("@/lib/ai/strategy").ExtractionStrategy;
    }
  }
  if (!strategy) {
    return NextResponse.json(
      { error: "Primero genera la estrategia en /settings" },
      { status: 400 },
    );
  }

  // 2. Extraer leads de múltiples fuentes
  const leads = await extractLeads(
    strategy.sources || ["places"],
    strategy.queries || [`${area.business_type} en ${area.city}`],
    area.city,
    Math.min(access.account!.usage_limit - access.account!.usage_count, 15),
  );

  if (leads.length === 0) {
    return NextResponse.json({ leads: [], results: [] });
  }

  // 3. Construir contexto desde documentos del usuario
  const knowledgeContext = await buildKnowledgeContext(user.id, { areaId: area.id });

  // 4. Analizar con IA (contextualizado al área + documentos del usuario)
  const analyzed = await analyzeLeads(
    leads,
    {
      business_type: area.business_type,
      business_name: area.business_name,
      description: area.description,
      objective: area.objective,
    },
    knowledgeContext,
  );

  // 5. Filtrar solo efectivos (fit_score >= threshold)
  const effective = analyzed.filter((l) => l.fit_score >= area.fit_threshold);

  // 6. Si no hay memoria, guardar la estrategia usada
  const existing = await getNicheMemory(area.business_type);
  if (!existing) {
    await saveStrategy(area.business_type, strategy as never, strategy.signals);
  }

  // 7. Guardar leads efectivos
  const inserts: LeadInsert[] = effective.map((l) => ({
    user_id: user.id,
    area_id: area.id,
    nombre: l.nombre,
    industria: l.industria || null,
    ciudad: l.ciudad || area.city,
    web: l.web || null,
    telefono: l.telefono || null,
    notas: l.notas || null,
    fit_score: l.fit_score,
    fit_label: l.fit_label,
    pain_points: l.pain_points || null,
    reasoning: l.reasoning || null,
    opportunity_type: l.opportunity_type || null,
    opportunity_detail: l.opportunity_detail || null,
    estimated_value: l.estimated_value || null,
    pipeline_state: "nuevo",
    source: l.source || "places",
    delivered_to: [],
  }));

  const saved = await saveLeads(inserts);

  // 8. Entregar cada lead efectivo
  for (const lead of saved) {
    const delivered = await deliverLead(
      {
        id: lead.id,
        user_id: user.id,
        nombre: lead.nombre,
        industria: lead.industria,
        ciudad: lead.ciudad,
        web: lead.web,
        telefono: lead.telefono,
        fit_score: lead.fit_score,
        fit_label: lead.fit_label,
        opportunity_type: lead.opportunity_type,
        opportunity_detail: lead.opportunity_detail,
        estimated_value: lead.estimated_value,
        source: lead.source,
      },
      {
        webhook_url: area.webhook_url,
        webhook_active: area.webhook_active,
        whatsapp_number: user.phone || undefined,
        whatsapp_active: area.whatsapp_active,
        telegram_chat_id: area.telegram_chat_id || undefined,
        telegram_active: area.telegram_active,
      },
    );

    if (delivered.length > 0) {
      await getAdmin().from("leads").update({
        delivered_to: delivered,
        updated_at: new Date().toISOString(),
      }).eq("id", lead.id);
    }
  }

  // 9. Registrar en memoria del nicho
  await recordExtraction(area.business_type, leads.length, effective.length);

  // 10. Incrementar uso
  await incrementUsage(user.id);

  const account = await getAccount(user.id);

  return NextResponse.json({
    total_found: leads.length,
    total_analyzed: analyzed.length,
    total_effective: effective.length,
    leads: saved,
    account,
  });
}
