import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.MOONSHOT_API_KEY,
  baseURL: process.env.MOONSHOT_BASE_URL || "https://api.moonshot.cn/v1",
});

export type ExtractionStrategy = {
  queries: string[];
  sources: string[];
  signals: string[];
  opportunity_type: string;
  opportunity_label: string;
  estimated_value_min: number;
  estimated_value_max: number;
  reasoning: string;
};

const SYSTEM = `Eres un estratega de prospección de clientes. Tu trabajo es analizar el negocio de un usuario y generar una estrategia de extracción de leads.

El usuario te dirá:
- Tipo de negocio (ej: "clínica dental", "constructora", "despacho contable")
- Ciudad donde opera
- Descripción de lo que ofrece
- Objetivo (agendar citas, cotizar obras, vender productos, captar clientes)

Debes generar:
1. Queries de búsqueda — qué términos buscar en Google Places/directorios para encontrar prospectos. Piensa como el cliente del usuario: ¿qué buscaría alguien que necesita sus servicios?
2. Fuentes — dónde buscar (places, directorios específicos, redes)
3. Señales — qué características diferencian un buen prospecto
4. Tipo de oportunidad — qué representa un lead para este negocio (cita, cotización, venta)
5. Valor estimado — rango de valor de cada oportunidad

Responde ÚNICAMENTE con un objeto JSON (sin markdown).`;

export async function generateStrategy(
  area: {
    business_type: string;
    city: string;
    description: string;
    objective: string;
  },
): Promise<ExtractionStrategy> {
  const prompt = `Genera la estrategia de prospección para:

Tipo de negocio: ${area.business_type}
Ciudad: ${area.city}
Descripción: ${area.description}
Objetivo: ${area.objective}

Responde con este JSON exacto:
{
  "queries": ["query1", "query2", ...],
  "sources": ["places", "google"], // "places"=Google Places, "google"=Google Custom Search
  "signals": ["señal1", ...],
  "opportunity_type": "tipo_de_oportunidad",
  "opportunity_label": "etiqueta legible",
  "estimated_value_min": number,
  "estimated_value_max": number,
  "reasoning": "por qué esta estrategia"
}`;

  const response = await client.chat.completions.create({
    model: process.env.LEADGEN_MODEL || "moonshot-v1-8k",
    max_tokens: 2000,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: prompt },
    ],
  });

  const text = response.choices[0]?.message?.content ?? "{}";
  return JSON.parse(text);
}
