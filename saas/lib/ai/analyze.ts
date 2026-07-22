import type { Lead } from "@/lib/extract/types";
import { callLLM, parseJsonResponse, type UsageAccumulator } from "@/lib/ai/llm";

export type Analysis = Lead & {
  fit_score: number;
  fit_label: string;
  pain_points: string[];
  reasoning: string;
  email_subject: string;
  email_body: string;
  first_message: string;
  recommended_channel: string;
  follow_up_days: number;
  opportunity_type: string;
  opportunity_detail: string;
  estimated_value: number;
};

const JSON_FIELDS = `Responde ÚNICAMENTE con un objeto JSON (sin markdown) con estos campos:
- fit_score: integer 0-100
- fit_label: string, uno de "frío", "tibio", "caliente"
- pain_points: array de strings (2-4 necesidades/dolores probables)
- reasoning: string (por qué ese score, 1-2 frases)
- email_subject: string (asunto de email en frío)
- email_body: string (máx 120 palabras, español, un CTA)
- first_message: string (ver instrucciones abajo — es el mensaje real que va a recibir el prospecto)
- recommended_channel: string, uno de "email", "linkedin", "whatsapp", "llamada"
- follow_up_days: integer
- opportunity_type: string (ej: "cita_consultorio", "cotizacion_obra", "venta_producto", "captacion_cliente")
- opportunity_detail: string (descripción corta de la oportunidad concreta)
- estimated_value: integer (valor estimado en USD)

Sobre \`first_message\`: a diferencia de \`email_body\` (que es para un canal donde el
prospecto elige leer o no), este mensaje llega directo al WhatsApp del prospecto — tiene
que ganarse la atención en la primera línea o se ignora. Nada de plantilla genérica tipo
"hola, vimos tu negocio": usá el pain point y la oportunidad concreta que identificaste
para que se sienta escrito para ESE negocio puntual, no para cualquiera. El objetivo real
es que conteste y avance hacia ser cliente, no solo "cumplir" con contactarlo — escribilo
como lo escribiría un vendedor bueno, no como un aviso automático. Aun así, DOS cosas no
son negociables (las exige la plantilla de WhatsApp que va a llevar este texto): decir
quién escribe (nombre del negocio) desde la primera oración, y cerrar con una forma clara
de no recibir más mensajes ("Respondé STOP para no recibir más mensajes de nosotros").
Máximo ~50 palabras en total, tono directo y conversacional — es un mensaje de chat, no
un email.`;

function systemPrompt(area: {
  business_type: string;
  business_name: string;
  description: string;
  objective: string;
}, knowledgeContext?: string) {
  const base = `Eres un agente de prospección para "${area.business_name}" (${area.business_type}).

Qué ofrece: ${area.description}
Objetivo: ${area.objective}

Para cada negocio objetivo:
1. Infiere sus necesidades más probables según su giro y contexto.
2. Califica qué tan buen prospecto sería (fit_score 0-100).
3. Determina el tipo de oportunidad concreta.
4. Escribe un mensaje de contacto personalizado.

${JSON_FIELDS}`;

  if (!knowledgeContext?.trim()) return base;

  return `${base}

DOCUMENTACIÓN DEL NEGOCIO (proporcionada por ${area.business_name}):
${knowledgeContext}

Usa esta documentación para contextualizar tu análisis. Refiérete a servicios, precios y datos específicos del negocio cuando sea relevante para personalizar el mensaje.`;
}

function leadToText(lead: Lead): string {
  return [
    ["Negocio", lead.nombre],
    ["Industria", lead.industria],
    ["Ciudad", lead.ciudad],
    ["Web", lead.web],
    ["Teléfono", lead.telefono],
    ["Notas", lead.notas],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");
}

export async function analyzeLead(
  lead: Lead,
  area: {
    business_type: string;
    business_name: string;
    description: string;
    objective: string;
  },
  knowledgeContext?: string,
  usage?: UsageAccumulator,
): Promise<Analysis> {
  // Pasa por el caller compartido y no por el SDK directo: así los tokens de
  // cada análisis entran en el acumulador del que sale el cobro de créditos.
  // Yendo por su cuenta, LeadGen gastaba LLM sin que nada lo registrara.
  const result = await callLLM({
    model: process.env.LEADGEN_MODEL || "moonshot-v1-8k",
    system: systemPrompt(area, knowledgeContext),
    user: `Analiza este prospecto:\n\n${leadToText(lead)}`,
    temperature: 0.3,
    maxTokens: 1500,
    usage,
  });

  const parsed = parseJsonResponse<Partial<Analysis>>(result.text);
  if (!parsed) throw new Error(`Respuesta no parseable para "${lead.nombre}"`);
  return { ...lead, ...parsed } as Analysis;
}

export async function analyzeLeads(
  leads: Lead[],
  area: {
    business_type: string;
    business_name: string;
    description: string;
    objective: string;
  },
  knowledgeContext?: string,
  concurrency = 3,
  usage?: UsageAccumulator,
): Promise<Analysis[]> {
  const out: Analysis[] = [];
  for (let i = 0; i < leads.length; i += concurrency) {
    const batch = leads.slice(i, i + concurrency);
    const settled = await Promise.allSettled(
      batch.map((l) => analyzeLead(l, area, knowledgeContext, usage)),
    );
    for (const s of settled) {
      if (s.status === "fulfilled") out.push(s.value);
    }
  }
  return out.sort((a, b) => b.fit_score - a.fit_score);
}
