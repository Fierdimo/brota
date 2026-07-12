import OpenAI from "openai";
import type { Lead } from "@/lib/extract/types";

const client = new OpenAI({
  apiKey: process.env.MOONSHOT_API_KEY,
  baseURL: process.env.MOONSHOT_BASE_URL || "https://api.moonshot.cn/v1",
});

export type Analysis = Lead & {
  fit_score: number;
  fit_label: string;
  pain_points: string[];
  reasoning: string;
  email_subject: string;
  email_body: string;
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
- recommended_channel: string, uno de "email", "linkedin", "whatsapp", "llamada"
- follow_up_days: integer
- opportunity_type: string (ej: "cita_consultorio", "cotizacion_obra", "venta_producto", "captacion_cliente")
- opportunity_detail: string (descripción corta de la oportunidad concreta)
- estimated_value: integer (valor estimado en USD)`;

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
): Promise<Analysis> {
  const response = await client.chat.completions.create({
    model: process.env.LEADGEN_MODEL || "moonshot-v1-8k",
    max_tokens: 1500,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt(area, knowledgeContext) },
      {
        role: "user",
        content: `Analiza este prospecto:\n\n${leadToText(lead)}`,
      },
    ],
  });

  const text = response.choices[0]?.message?.content ?? "{}";
  return { ...lead, ...JSON.parse(text) };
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
): Promise<Analysis[]> {
  const out: Analysis[] = [];
  for (let i = 0; i < leads.length; i += concurrency) {
    const batch = leads.slice(i, i + concurrency);
    const settled = await Promise.allSettled(
      batch.map((l) => analyzeLead(l, area, knowledgeContext)),
    );
    for (const s of settled) {
      if (s.status === "fulfilled") out.push(s.value);
    }
  }
  return out.sort((a, b) => b.fit_score - a.fit_score);
}
