import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import { checkAccess, incrementUsage, getAccount } from "@/lib/account";
import { getAreas } from "@/lib/area";
import { extractLeads } from "@/lib/extract";
import { analyzeLeads } from "@/lib/ai/analyze";
import { saveLeads, type LeadInsert } from "@/lib/leads";
import { deliverLead } from "@/lib/delivery";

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

  const { giro, ciudad } = await req.json();
  if (!giro || !ciudad) {
    return NextResponse.json({ error: "Faltan giro y ciudad" }, { status: 400 });
  }

  // Buscar un área configurada del usuario que coincida
  const areas = await getAreas(user.id);
  const area = areas.find((a) => a.active) || null;

  const account = access.account!;
  const planLimit = account.usage_limit - account.usage_count;
  const limit = Math.min(planLimit, 15);

  // Extraer con el giro directamente
  const leads = await extractLeads(
    ["places"],
    [giro],
    ciudad,
    limit,
  );

  if (leads.length === 0) {
    return NextResponse.json({ results: [], account: access.account });
  }

  // Analizar con contexto del área si existe
  const analyzed = await analyzeLeads(leads, {
    business_type: area?.business_type || giro,
    business_name: area?.business_name || "",
    description: area?.description || `Negocios de ${giro} en ${ciudad}`,
    objective: area?.objective || "captar_clientes",
  });

  // Guardar leads efectivos (fit >= 50 para captura general)
  const effective = analyzed.filter((l) => l.fit_score >= (area?.fit_threshold || 50));

  if (effective.length > 0 && area) {
    const inserts: LeadInsert[] = effective.map((l) => ({
      user_id: user.id,
      area_id: area.id,
      nombre: l.nombre,
      industria: l.industria || null,
      ciudad: l.ciudad || ciudad,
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
      source: "places",
      delivered_to: [],
    }));

    const saved = await saveLeads(inserts);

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
  }

  await incrementUsage(user.id);
  const updatedAccount = await getAccount(user.id);

  return NextResponse.json({
    results: analyzed,
    effective_count: effective.length,
    account: updatedAccount,
  });
}
