import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdmin } from "@/lib/admin";
import { getAgent } from "@/lib/agents";
import { getBusiness } from "@/lib/business";
import { leadgenConfig } from "@/lib/leadgen";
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

  // Ahora la extracción cuelga del AGENTE, no de un "área": cada agente LeadGen
  // es una campaña con su propio objetivo y su propia estrategia.
  const { agent_id } = await req.json();
  if (!agent_id) return NextResponse.json({ error: "Falta agent_id" }, { status: 400 });

  const agent = await getAgent(user.id, agent_id);
  if (!agent || agent.type !== "leadgen") {
    return NextResponse.json({ error: "Agente LeadGen no encontrado" }, { status: 404 });
  }

  const business = await getBusiness(user.id);
  if (!business) {
    return NextResponse.json({ error: "Configurá tu negocio antes de extraer leads." }, { status: 400 });
  }

  const config = leadgenConfig(agent);

  // 1. Obtener o generar estrategia
  let strategy: import("@/lib/ai/strategy").ExtractionStrategy | null = config.extraction_strategy;
  if (!strategy) {
    const memory = await getNicheMemory(business.business_type);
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
    strategy.queries || [`${business.business_type} en ${business.city}`],
    business.city,
    LEADS_PER_RUN,
  );

  if (leads.length === 0) {
    return NextResponse.json({ leads: [], results: [] });
  }

  // 3. Contexto desde los documentos.
  // Lo del negocio MÁS lo propio de esta campaña.
  const knowledgeContext = await buildKnowledgeContext(user.id, { agentId: agent.id });

  // 4. Analizar con IA (contextualizado al área + documentos del usuario)
  const usage = newUsage();
  const analyzed = await analyzeLeads(
    leads,
    {
      business_type: business.business_type,
      business_name: business.name,
      // El brief de la campaña pisa a la descripción del negocio cuando existe.
      description: agent.brief?.trim() || business.description,
      objective: config.objective,
    },
    knowledgeContext,
    3,
    usage,
  );

  // 5. Filtrar solo efectivos (fit_score >= threshold)
  const effective = analyzed.filter((l) => l.fit_score >= config.fit_threshold);

  // 6. Si no hay memoria, guardar la estrategia usada
  const existing = await getNicheMemory(business.business_type);
  if (!existing) {
    await saveStrategy(business.business_type, strategy as never, strategy.signals);
  }

  // 7. Guardar leads efectivos
  const inserts: LeadInsert[] = effective.map((l) => ({
    user_id: user.id,
    agent_id: agent.id,
    nombre: l.nombre,
    industria: l.industria || null,
    ciudad: l.ciudad || business.city,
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
        webhook_url: config.webhook_url,
        webhook_active: config.webhook_active,
        whatsapp_number: user.phone || undefined,
        whatsapp_active: config.whatsapp_active,
        telegram_chat_id: config.telegram_chat_id || undefined,
        telegram_active: config.telegram_active,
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
  const whatsappCreds = await getWhatsAppCredentialsForAgent(user.id, agent.id);

  for (const lead of saved) {
    if (!lead.first_message) continue;
    const phone = lead.contact_link?.channel === "whatsapp" ? lead.contact_link.value : lead.telefono;
    if (!phone) continue;

    if (!whatsappCreds || !config.whatsapp_template_name) {
      await markLeadPendingTemplate(lead.id);
      continue;
    }

    try {
      const conversation = await getOrCreateConversation(user.id, agent.id, "whatsapp", phone);
      if (!conversation) throw new Error("No se pudo crear la conversación");

      const sent = await sendWhatsAppTemplateMessage(
        phone,
        config.whatsapp_template_name,
        config.whatsapp_template_lang || "es",
        [lead.nombre, business.name, lead.first_message],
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
  await recordExtraction(business.business_type, leads.length, effective.length);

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
    ? await deductCredits(user.id, creditsUsed, { agentId: agent.id, operation: "search_web" })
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
