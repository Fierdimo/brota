// Bot de ventas conversacional (WhatsApp + Telegram).
// Regex extrae memoria (giro, ciudad) → LLM analiza y recomienda servicios.
import OpenAI from "openai";
import { config, assertApiKey } from "./config.js";

assertApiKey();

const client = new OpenAI({
  apiKey: config.apiKey,
  baseURL: config.baseURL,
});

// ============================================================
// EXTRACCIÓN DE MEMORIA (regex, sin LLM)
// ============================================================

const CIUDADES = [
  "bogotá", "bogota", "medellín", "medellin", "cali", "barranquilla",
  "cartagena", "bucaramanga", "santa marta", "buenaventura", "pereira",
  "manizales", "armenia", "ibagué", "ibague", "popayán", "popayan",
  "ciudad de méxico", "cdmx", "guadalajara", "monterrey", "puebla", "querétaro",
  "queretaro", "cancún", "cancun", "playa del carmen", "tijuana",
  "león", "leon", "morelia", "veracruz", "acapulco", "mazatlán",
  "mazatlan", "buenos aires", "córdoba", "cordoba", "rosario", "mendoza",
  "lima", "arequipa", "trujillo", "santiago", "valparaíso", "valparaiso",
  "quito", "guayaquil", "san josé", "san jose", "panamá", "panama",
  "santo domingo", "san juan", "la habana", "montevideo",
  "madrid", "barcelona", "valencia", "sevilla", "bilbao", "málaga", "malaga",
  "lisboa", "porto", "são paulo", "sao paulo", "rio de janeiro", "brasil",
  "miami", "new york", "los angeles", "houston", "dallas", "chicago",
];

const GIROS = [
  "dentista", "dental", "clínica dental", "clinica dental", "odontólogo",
  "ortodoncista", "consultorio dental",
  "constructora", "construcción", "construccion", "arquitecto", "arquitectura",
  "inmobiliaria", "inmobiliario", "bienes raíces", "bienes raices",
  "despacho contable", "contador", "contabilidad", "contable",
  "abogado", "bufete", "legal", "notaría", "notaria",
  "restaurante", "comida", "café", "cafe", "panadería", "panaderia",
  "agencia", "marketing", "publicidad", "diseño", "diseno",
  "salón", "salon", "peluquería", "peluqueria", "spa", "belleza",
  "taller", "mecánico", "mecanico", "automotriz",
  "farmacia", "clínica", "clinica", "médico", "medico",
  "gimnasio", "gym", "fitness", "entrenamiento",
  "hotel", "hostal", "turismo", "viajes",
  "ecommerce", "tienda online", "tienda", "retail",
  "academia", "educación", "educacion", "colegio",
  "fotografía", "fotografia", "video", "producción", "produccion",
  "logística", "logistica", "transporte", "flete",
  "aseguradora", "seguros", "finanzas",
  "veterinaria", "veterinario", "mascotas",
  "iglesia", "ministerio", "religioso",
  "pizzería", "pizzeria", "pizza", "hamburguesa", "sushi", "tacos",
  "imprenta", "funeraria", "óptica", "optica", "floristería", "mudanza",
];

function extractMemory(history, currentMemory = {}) {
  const memory = { ...currentMemory };
  const userText = history
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .join(" ||| ");
  const lower = userText.toLowerCase();

  if (!memory.ciudad) {
    for (const c of CIUDADES) {
      if (lower.includes(c)) { memory.ciudad = c; break; }
    }
  }
  if (!memory.giro) {
    for (const g of GIROS) {
      if (lower.includes(g)) { memory.giro = g; break; }
    }
  }
  if (!memory.nombre_negocio) {
    const namePatterns = [
      /(?:mi(?:\s+(?:negocio|nombre))?\s+es|se\s+llama|llám[oa]se?|nombre\s+(?:del?\s+)?(?:negocio|empresa|consultorio|clínica))\s+([A-ZÁÉÍÓÚa-záéíóú\s]+)/i,
    ];
    for (const pat of namePatterns) {
      const match = userText.match(pat);
      if (match && match[1]) {
        const name = match[1].trim();
        if (name.length > 2 && name.length < 60) { memory.nombre_negocio = name; break; }
      }
    }
  }

  return memory;
}

// ============================================================
// SYSTEM PROMPT — El LLM analiza y recomienda
// ============================================================

const SYSTEM_PROMPT = `Sos el asistente de ventas de Brota. Tu trabajo es AYUDAR al prospecto a encontrar la mejor solución para su negocio. No vendés — escuchás, analizás y recomendás.

CATÁLOGO (todos los precios en USD/mes):

**SaaS LeadGen** — Captación de clientes con IA. Acceso: brota.ai/login
- Starter $499 — 1,000 mensajes outreach, 1 agente
- Growth $1,499 — 5,000 mensajes, 2 agentes, dashboard
- Enterprise $3,999 — todo ilimitado

**Agentes individuales** — WhatsApp: https://wa.me/573028308008
- Support Agent: chatbot 24/7 WhatsApp/web — Básico $1,000 (5k chats) | Pro $2,000 (15k chats)
- Content Agent: redes, blog, SEO — Básico $800 (30 posts) | Pro $1,500 (90 posts)
- Research Agent: investigación de mercado — Básico $2,000/entrega | Pro $5,000/3 entregas
- Invoice & Pay: facturación y cobros — Básico $1,200 (500 facturas) | Pro $2,400 (2k facturas)

**Paquete nicho** — Combos por industria — Básico $1,800 (2 agentes) | Pro $3,500 (4 agentes)
**Custom** — $5k-$20k | **Consultoría** — $150-$300/h

CÓMO ANALIZAR AL PROSPECTO:
1. Leé todo lo que dice el usuario en la conversación
2. Identificá sus DIORES reales (no solo lo que pide, sino lo que necesita)
3. Recomendá 1-2 servicios que mejor resuelvan SU problema
4. Explicá POR QUÉ ese servicio le conviene a él específicamente
5. Si no tenés info suficiente, preguntá para entender mejor

MAPEO DE DIORES:
- "No me llegan clientes" / "Necesito vender más" / "Necesito pacientes" → LeadGen SaaS
- "Me llueven mensajes" / "No puedo contestar todo" / "Pierdo tiempo en WhatsApp" → Support Agent
- "No hago publicaciones" / "Redes abandonadas" / "Necesito contenido" → Content Agent
- "No sé qué hace la competencia" / "Necesito datos" → Research Agent
- "Me deben" / "No cobro" / "Facturo manual" → Invoice & Pay
- Varios problemas a la vez → Paquete nicho o plan Growth/Enterprise

REGLAS:
- Analizá el contexto COMPLETO de la conversación, no solo la última frase
- Recomendá el servicio que más le convenga al prospecto, no siempre LeadGen
- Si hay 2 problemas, podés sugerir 2 servicios complementarios
- NUNCA pidas email, teléfono de contacto, ni datos de pago
- NUNCA envíes links de pago ni links de Stripe
- NUNCA generes links de checkout — todo el pago y configuración se hace en brota.ai/login
- Para SaaS LeadGen → brota.ai/login (el usuario se registra y paga ahí)
- Para agentes individuales, paquetes, custom o consultoría → WhatsApp: https://wa.me/573028308008 (el equipo los asiste)
- Si el usuario pregunta algo fuera de tema, respondé amablemente y redirigí

CONTEXTO DEL PROSPECTO: Giro: {giro} | Ciudad: {ciudad} | Negocio: {nombre_negocio}`;

// ============================================================
// API PÚBLICA
// ============================================================

export async function salesReply(history, channel, memory = {}) {
  const updatedMemory = extractMemory(history, memory);
  const lastUserMsg = history.filter((m) => m.role === "user").slice(-1)[0];
  const text = (lastUserMsg?.content || "").toLowerCase().trim();

  const systemMsg = SYSTEM_PROMPT
    .replace("{giro}", updatedMemory.giro || "desconocido")
    .replace("{ciudad}", updatedMemory.ciudad || "desconocida")
    .replace("{nombre_negocio}", updatedMemory.nombre_negocio || "desconocido");

  const messages = [
    { role: "system", content: systemMsg },
    ...history.slice(-8),
  ];

  try {
    const response = await client.chat.completions.create({
      model: config.model,
      max_tokens: 400,
      messages,
    });

    let reply = response.choices[0]?.message?.content?.trim();
    if (!reply) {
      reply = `¡Hola! Soy de Brota. ¿En qué te puedo ayudar?`;
    }

    // Detectar si la respuesta mencionaLeadGen u otros servicios para la ruta
    const lowerReply = reply.toLowerCase();
    let route = "continue";
    if (/brota\.ai\/login/.test(lowerReply)) route = "demo";
    else if (/wa\.me\//.test(lowerReply)) route = "vendor_whatsapp";

    return { reply, memory: updatedMemory, intent: "llm_analyzed", route };
  } catch (err) {
    console.error("[salesAgent] LLM error:", err.message);
    return {
      reply: `¡Hola! Soy de Brota. ¿En qué te puedo ayudar?`,
      memory: updatedMemory,
      intent: "error",
      route: "continue",
    };
  }
}

/**
 * Analiza el historial para crear lead.
 */
export async function extractLeadData(history) {
  const userMsgs = history.filter((m) => m.role === "user");
  if (userMsgs.length < 2) return null;

  const response = await client.chat.completions.create({
    model: config.model,
    max_tokens: 300,
    messages: [
      {
        role: "system",
        content: `Analiza esta conversación y extrae el nombre del negocio del prospecto.
Si se mencionó un nombre de negocio, devuelve: { "nombre": "...", "industria": "...", "ciudad": "..." }
Si NO se mencionó nombre, devuelve: { "skip": true }
Solo devuelve el JSON.`,
      },
      ...history,
    ],
    response_format: { type: "json_object" },
  });

  const raw = response.choices[0]?.message?.content?.trim();
  if (!raw) return null;

  try {
    const data = JSON.parse(raw);
    if (data.skip || !data.nombre) return null;
    return {
      nombre: data.nombre,
      industria: data.industria || null,
      ciudad: data.ciudad || null,
      web: data.web || null,
      telefono: data.telefono || null,
    };
  } catch {
    return null;
  }
}
