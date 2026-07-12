import OpenAI from "openai";
import { config, assertApiKey } from "./config.js";
import { getCountry } from "./countries.js";

assertApiKey();

const client = new OpenAI({
  apiKey: config.apiKey,
  baseURL: config.baseURL,
});

const JSON_SCHEMA_INSTRUCTIONS = `Responde ÚNICAMENTE con un objeto JSON (sin markdown, sin \`\`\`) con estos campos:
- fit_score: integer 0-100 (qué tan buen cliente sería)
- fit_label: string, uno de "frío", "tibio", "caliente"
- pain_points: array de strings (2-4 dolores contables/fiscales probables)
- reasoning: string (por qué asignaste ese score, 1-2 frases)
- email_subject: string (asunto de email en frío, corto y específico)
- email_body: string (cuerpo del email, máx 120 palabras, español, tono humano, un CTA)
- recommended_channel: string, uno de "email", "linkedin", "whatsapp", "llamada"
- follow_up_days: integer (en cuántos días hacer seguimiento si no responde)`;

function systemPrompt() {
  const d = config.despacho;
  const pais = getCountry(config.country);
  return `Eres un agente de generación de leads (LeadGen) para "${d.nombre}", un despacho contable en ${d.ciudad}, ${pais.nombre}.

Contexto de mercado: ${pais.nombre} (ciudades como ${pais.ciudades.slice(0, 3).join(", ")}). Escribe en el español de ${pais.nombre} y usa referencias fiscales locales cuando apliquen.

Propuesta de valor del despacho: ${d.propuesta}

Tu trabajo, para cada PyME objetivo que te den:
1. Inferir sus dolores contables/fiscales más probables según su giro, tamaño y contexto.
2. Calificar qué tan buen cliente sería (fit_score 0-100) para servicios de contabilidad, nómina y cumplimiento fiscal.
3. Escribir un email en frío personalizado que suene humano, no genérico ni "vendedor".

Reglas para el email:
- En español neutro de negocios.
- Máximo 120 palabras.
- Abre con algo específico del negocio (su giro/situación), no con "Espero que se encuentre bien".
- Menciona 1 dolor concreto y cómo el despacho lo resuelve.
- Un solo llamado a la acción: proponer una llamada de 15 minutos.
- Fírmalo como "${d.remitente}, ${d.nombre}".
- Nada de promesas exageradas ni lenguaje de spam ("GRATIS", "!!!", mayúsculas).

Sé honesto en el fit_score: un negocio demasiado pequeño o sin necesidad real debe puntuar bajo.`;
}

function leadToText(lead) {
  const campos = [
    ["Nombre del negocio", lead.nombre],
    ["Giro / industria", lead.industria],
    ["Tamaño (empleados)", lead.empleados],
    ["Ciudad", lead.ciudad],
    ["Sitio web", lead.web],
    ["Notas / contexto", lead.notas],
  ];
  return campos
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "")
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");
}

/**
 * Analiza un solo lead y devuelve fit + email personalizado.
 * @param {{nombre:string, industria?:string, empleados?:number|string, ciudad?:string, web?:string, notas?:string}} lead
 */
export async function analyzeLead(lead) {
  if (!lead || !lead.nombre) {
    throw new Error("Cada lead necesita al menos un 'nombre'.");
  }

  const response = await client.chat.completions.create({
    model: config.model,
    max_tokens: 1500,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: systemPrompt() },
      {
        role: "user",
        content: `Analiza este lead y genera el outreach:\n\n${leadToText(lead)}\n\n${JSON_SCHEMA_INSTRUCTIONS}`,
      },
    ],
  });

  const text = response.choices[0]?.message?.content ?? "{}";
  const result = JSON.parse(text);
  return { lead, ...result };
}

/**
 * Analiza una lista de leads en paralelo (con un límite de concurrencia simple).
 */
export async function analyzeLeads(leads, { concurrency = 3 } = {}) {
  const results = [];
  for (let i = 0; i < leads.length; i += concurrency) {
    const batch = leads.slice(i, i + concurrency);
    const settled = await Promise.allSettled(batch.map((l) => analyzeLead(l)));
    for (let j = 0; j < settled.length; j++) {
      const s = settled[j];
      if (s.status === "fulfilled") {
        results.push(s.value);
      } else {
        results.push({ lead: batch[j], error: String(s.reason?.message || s.reason) });
      }
    }
  }
  // Ordena por fit_score descendente (los que fallan al final).
  return results.sort((a, b) => (b.fit_score ?? -1) - (a.fit_score ?? -1));
}
