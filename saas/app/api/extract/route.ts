import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import { getArea } from "@/lib/area";
import { extractLeads } from "@/lib/extract";
import { analyzeLeads } from "@/lib/ai/analyze";
import { saveLeads, markLeadContacted, markLeadContactFailed, markLeadPendingTemplate, type LeadInsert } from "@/lib/leads";
import { deliverLead } from "@/lib/delivery";
import { getNicheMemory, saveStrategy, recordExtraction } from "@/lib/memory";
import { buildKnowledgeContext } from "@/lib/knowledge/inject";
import { getAccount } from "@/lib/account";
import { getCreditBalance, deductCredits, CREDIT_COSTS } from "@/lib/subscriptions";
import { newUsage, totalTokens } from "@/lib/ai/llm";
import { getOrCreateConversation, saveMessage } from "@/lib/conversations";
import { sendWhatsAppTemplateMessage, getWhatsAppCredentialsForAgent } from "@/lib/channels/whatsapp";

/** Techo de leads por corrida. El límite real es el saldo de créditos. */
const LEADS_PER_RUN = 15;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // LeadGen usa el mismo sistema de créditos que el resto de los agentes. Antes
  // llevaba su propia contabilidad en `accounts.usage_count`, que el dashboard no
  // muestra: extraías leads, gastabas LLM de verdad, y la barra de créditos de
  // LeadGen seguía en cero.
  const balance = await getCreditBalance(user.id);
  if (balance.limit > 0 && balance.remaining < CREDIT_COSTS.llm_simple) {
    return NextResponse.json(
      {
        error: "credits",
        reason: `Sin créditos suficientes para analizar leads. Usados: ${balance.used}/${balance.limit}.`,
        balance,
      },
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
    LEADS_PER_RUN,
  );

  if (leads.length === 0) {
    return NextResponse.json({ leads: [], results: [] });
  }

  // 3. Contexto desde los documentos del negocio.
  //
  // Por ahora solo los globales: esta ruta todavía trabaja sobre `areas`, que
  // el modelo nuevo elimina. Cuando la fase 3 la reescriba para que cuelgue del
  // agente LeadGen, acá va `{ agentId }` y suma también los de esa campaña.
  const knowledgeContext = await buildKnowledgeContext(user.id, { onlyBusiness: true });

  // 4. Analizar con IA (contextualizado al área + documentos del usuario)
  const usage = newUsage();
  const analyzed = await analyzeLeads(
    leads,
    {
      business_type: area.business_type,
      business_name: area.business_name,
      description: area.description,
      objective: area.objective,
    },
    knowledgeContext,
    3,
    usage,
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
    first_message: l.first_message || null,
    contact_link: l.contact_link || null,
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

  // 9. Contacto automático al prospecto (distinto del paso 8: eso avisa al dueño, esto
  // le escribe al lead). Solo corre si el agente tiene WhatsApp propio conectado
  // (migración 033) y una plantilla de Meta configurada — sin eso, cada lead queda
  // marcado "pendiente_plantilla" en vez de intentar un envío que la API rechazaría.
  const { data: leadgenAgent } = await getAdmin()
    .from("agents")
    .select("id")
    .eq("user_id", user.id)
    .eq("type", "leadgen")
    .eq("area_id", area.id)
    .maybeSingle();

  const whatsappCreds = leadgenAgent
    ? await getWhatsAppCredentialsForAgent(user.id, leadgenAgent.id)
    : null;

  for (const lead of saved) {
    if (!lead.first_message) continue;
    const phone = lead.contact_link?.channel === "whatsapp" ? lead.contact_link.value : lead.telefono;
    if (!phone) continue;

    if (!leadgenAgent || !whatsappCreds || !area.whatsapp_template_name) {
      await markLeadPendingTemplate(lead.id);
      continue;
    }

    try {
      const conversation = await getOrCreateConversation(user.id, leadgenAgent.id, "whatsapp", phone);
      if (!conversation) throw new Error("No se pudo crear la conversación");

      const sent = await sendWhatsAppTemplateMessage(
        phone,
        area.whatsapp_template_name,
        area.whatsapp_template_lang || "es",
        [lead.nombre, area.business_name, lead.first_message],
        whatsappCreds.credentials,
      );

      if (!sent.success) {
        await markLeadContactFailed(lead.id, sent.error || "Error desconocido enviando la plantilla");
        continue;
      }

      // Se guarda como si el agente lo hubiera dicho: cuando el prospecto responda, el
      // historial ya tiene la apertura y el LLM (stage=outreach) no la repite.
      await saveMessage(conversation.id, "assistant", lead.first_message);
      await markLeadContacted(lead.id, { conversationId: conversation.id });
    } catch (err) {
      await markLeadContactFailed(lead.id, err instanceof Error ? err.message : String(err));
    }
  }

  // 10. Registrar en memoria del nicho
  await recordExtraction(area.business_type, leads.length, effective.length);

  // 11. Cobrar créditos por lo realmente analizado
  //
  // Se cobra por análisis y no por extracción: antes `incrementUsage` sumaba 1
  // por corrida, así que analizar 1 lead y analizar 15 costaba lo mismo. Cada
  // análisis es una llamada al LLM acotada, y se aplica la misma regla que usa
  // runAgent para el resto de los agentes.
  const perLead = totalTokens(usage) / Math.max(analyzed.length, 1);
  const creditsUsed = analyzed.length * (
    perLead <= 2000 ? CREDIT_COSTS.llm_simple : CREDIT_COSTS.llm_complex
  );
  const deduction = analyzed.length > 0
    ? await deductCredits(user.id, creditsUsed, { operation: "search_web" })
    : { remaining: balance.remaining };

  const account = await getAccount(user.id);

  return NextResponse.json({
    total_found: leads.length,
    total_analyzed: analyzed.length,
    total_effective: effective.length,
    leads: saved,
    account,
    usage: {
      tokens: totalTokens(usage),
      credits_used: analyzed.length > 0 ? creditsUsed : 0,
      credits_remaining: deduction.remaining,
    },
  });
}
