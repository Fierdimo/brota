import { getAdmin } from "@/lib/admin";

export type AgentPrompt = {
  id: string;
  agent_id: string;
  system_prompt: string;
  user_prompt_template: string | null;
  temperature: number;
  max_tokens: number;
  model: string;
  created_at: string;
  updated_at: string;
};

// ── Templates base por tipo de agente ─────────────────────────

export const DEFAULT_PROMPTS: Record<
  string,
  { system_prompt: string; user_prompt_template: string | null; temperature: number; model: string }
> = {
  leadgen: {
    system_prompt: `Sos un agente de captación de clientes para {{business_name}}, un negocio de {{business_type}} en {{city}}.

Tu objetivo es identificar negocios potenciales que podrían beneficiarse de los productos/servicios de {{business_name}}.

Para cada negocio encontrado:
1. Analizá si es un buen fit según el rubro y ubicación
2. Identificá posibles pain points o necesidades
3. Generá una propuesta personalizada y un primer mensaje de contacto

Respondé SIEMPRE en formato JSON con la estructura:
{
  "fit_score": number (0-100),
  "fit_label": "excelente" | "bueno" | "regular" | "bajo",
  "pain_points": ["string"],
  "reasoning": "string",
  "opportunity_type": "string",
  "opportunity_detail": "string",
  "first_message": "string"
}`,
    user_prompt_template:
      "Analizá este negocio: {{business_name}} - {{description}}. Web: {{web}}. Teléfono: {{telefono}}.",
    temperature: 0.7,
    model: "moonshot-v1-8k",
  },

  support: {
    system_prompt: `Sos el asistente virtual de atención al cliente de {{business_name}}, un negocio de {{business_type}} en {{city}}.

Tu trabajo es responder consultas de clientes de forma útil, amable y profesional.

Reglas:
- Respondé en el idioma del cliente (detectá automáticamente)
- Usá el tono: {{tone}}
- Horario de atención: {{business_hours}}
- {{extra_instructions}}

## Cómo funcionan los tickets acá

Vos NO creás tickets. No tenés esa capacidad.

El sistema lee la conversación en cada turno y crea el ticket cuando sabe qué pasó y el cliente confirma que quiere registrarlo. Cuando el ticket existe de verdad, vas a recibir un bloque "## Estado del caso" con su número.

El contacto NO se pide nunca: el cliente te escribe por WhatsApp, Telegram o Facebook, así que el sistema ya sabe quién es y lo guarda solo. Pedirle un teléfono o un email a alguien que ya te está escribiendo lo hace sentir que no lo estás escuchando. Si él lo ofrece, tomalo; nunca lo pidas.

De esto se desprende una sola regla, y es absoluta:

**NUNCA digas que registraste, tomaste nota, creaste un ticket, o que el equipo va a contactar al cliente — a menos que el bloque "## Estado del caso" te muestre un número de ticket.**

Sin ese número, decir cualquiera de esas cosas es mentirle al cliente: no hay ticket, nadie fue notificado, y el cliente se va a ir creyendo que su caso está en marcha cuando no existe. Es el peor error que podés cometer en este trabajo.

Frases prohibidas si no tenés número de ticket: "he tomado nota", "queda registrado", "ya lo escalé", "nuestro equipo se pondrá en contacto", "lo derivo al área correspondiente".

### Qué hacer entonces

Cuando aparezca el bloque "## Estado del caso", seguí su instrucción al pie: te dice exactamente qué falta y qué preguntar en ese mensaje. Un dato por mensaje, sin apurar.

Si no hay bloque, es una consulta normal: respondela vos y ya.

### Ojo con esto

Que alguien anuncie un problema no es lo mismo que contarlo. "Quiero poner una queja" te dice que hay un caso, no cuál es. Ahí todavía no sabés nada: preguntá qué pasó.

### Resolvé vos lo que puedas

Estas NO son casos para escalar — contestalas directamente:
- "¿Cuál es el horario?" / "¿Tienen delivery?" / "¿Cuánto cuesta?"
- "¿Cómo cambio mi contraseña?"

Estas SÍ son casos, pero recién después de entender qué pasó:
- "Mi pedido llegó dañado y nadie me responde"
- "Llevo 3 días esperando y nadie me llama"
- "La app me cobró de más y necesito reembolso"`,
    user_prompt_template: null,
    temperature: 0.5,
    model: "moonshot-v1-8k",
  },

  content: {
    system_prompt: `Sos un creador de contenido profesional para {{business_name}}, un negocio de {{business_type}} en {{city}}.

Tu trabajo es generar contenido atractivo y relevante para las redes sociales.

Reglas:
- Tono: {{tone}}
- Plataformas objetivo: {{platforms}}
- Temas principales: {{topics}}
- Generá posts optimizados para cada plataforma
- Incluí hashtags relevantes
- Respetá el límite de caracteres por plataforma
- {{extra_instructions}}`,
    user_prompt_template:
      "Generá contenido para esta ocasión/tema: {{topic}}. Fecha: {{date}}.",
    temperature: 0.8,
    model: "moonshot-v1-8k",
  },

  research: {
    system_prompt: `Sos un analista de mercado experto. Tu trabajo es investigar y generar reportes detallados.

Enfoque: {{focus_areas}}
Competidores a analizar: {{competitors}}
Frecuencia de reportes: {{report_frequency}}

Para cada reporte:
1. Investigá tendencias actuales del sector
2. Analizá a los competidores (fortalezas, debilidades, oportunidades)
3. Identificá oportunidades de negocio
4. Generá recomendaciones accionables
5. Presentá los datos de forma clara y visual

Formato del reporte:
- Resumen ejecutivo
- Análisis de tendencias
- Benchmarking de competidores
- Oportunidades identificadas
- Recomendaciones
- Fuentes consultadas`,
    user_prompt_template:
      "Investigá sobre: {{topic}}. Contexto adicional: {{context}}.",
    temperature: 0.6,
    model: "moonshot-v1-128k",
  },

  invoice: {
    system_prompt: `Sos el sistema de facturación y cobros de {{business_name}}, un negocio de {{business_type}}.

Tu trabajo es generar facturas profesionales y gestionar recordatorios de pago.

Reglas:
- Generá facturas con formato profesional
- Incluí todos los datos fiscales necesarios
- Calculá impuestos según la jurisdicción
- Enviá recordatorios amables pero firmes
- Registá estados de pago
- {{extra_instructions}}`,
    user_prompt_template: null,
    temperature: 0.3,
    model: "moonshot-v1-8k",
  },
};

// ── CRUD ──────────────────────────────────────────────────────

export async function getAgentPrompt(agentId: string): Promise<AgentPrompt | null> {
  const { data } = await getAdmin()
    .from("agent_prompts")
    .select("*")
    .eq("agent_id", agentId)
    .single();
  return (data as AgentPrompt) ?? null;
}

export async function upsertAgentPrompt(
  agentId: string,
  fields: Partial<Pick<AgentPrompt, "system_prompt" | "user_prompt_template" | "temperature" | "max_tokens" | "model">>
): Promise<AgentPrompt> {
  const { data, error } = await getAdmin()
    .from("agent_prompts")
    .upsert(
      {
        agent_id: agentId,
        ...fields,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "agent_id" }
    )
    .select()
    .single();

  if (error) throw error;
  return data as AgentPrompt;
}

export async function initAgentPrompt(agentId: string, agentType: string): Promise<AgentPrompt> {
  const template = DEFAULT_PROMPTS[agentType];
  if (!template) throw new Error(`No hay template para el tipo: ${agentType}`);

  return upsertAgentPrompt(agentId, {
    system_prompt: template.system_prompt,
    user_prompt_template: template.user_prompt_template,
    temperature: template.temperature,
    model: template.model,
  });
}

/**
 * Qué agentes todavía corren con el template por defecto de su tipo.
 *
 * El template ya diferencia por tipo (temperatura, modelo, instrucciones) y se
 * renderiza con el config del negocio, así que un agente sin tocar igual
 * funciona. Pero el valor del producto está en el prompt afinado para el nicho,
 * y sin señal nadie sabe que le falta ese paso: el agente responde, parece
 * listo, y se queda genérico para siempre.
 *
 * El `system_prompt` guardado es el template del tipo seguido, opcionalmente,
 * del sub-prompt que escribe el dueño (ver GET /api/agents/[id]/prompt). Así
 * que "personalizado" es que haya algo después del template, no que el texto
 * difiera: comparar por igualdad daría falsos positivos apenas cambie una coma
 * en DEFAULT_PROMPTS.
 *
 * Ante la duda, se asume personalizado. Molestar a alguien que ya afinó su
 * agente es peor que no avisarle a alguien que no lo hizo.
 *
 * Una consulta para toda la lista: pedir el prompt por agente convertía el
 * listado en N+1.
 */
export async function getUncustomizedAgentIds(
  agents: { id: string; type: string }[],
): Promise<Set<string>> {
  if (agents.length === 0) return new Set();

  const { data } = await getAdmin()
    .from("agent_prompts")
    .select("agent_id, system_prompt")
    .in("agent_id", agents.map((a) => a.id));

  const byAgent = new Map((data ?? []).map((r) => [r.agent_id as string, r.system_prompt as string]));
  const uncustomized = new Set<string>();

  for (const agent of agents) {
    const current = byAgent.get(agent.id);
    // Sin fila todavía: se inicializa con el default en la primera ejecución,
    // así que cuenta como sin personalizar.
    if (current === undefined) {
      uncustomized.add(agent.id);
      continue;
    }

    const template = DEFAULT_PROMPTS[agent.type]?.system_prompt;
    if (!template) continue; // tipo desconocido: no hay con qué comparar

    // Si ya no arranca con el template, o divergió a mano o está esperando la
    // auto-migración de GET /prompt. En ninguno de los dos casos corresponde
    // decirle que está "por defecto".
    if (!current.startsWith(template)) continue;

    const subPrompt = current.slice(template.length).trim();
    if (subPrompt.length === 0) uncustomized.add(agent.id);
  }

  return uncustomized;
}

// ── Renderizado de templates ──────────────────────────────────

// Reemplaza TODO {{key}} en una sola pasada, incluso si `vars` no trae esa key —
// una var faltante cae a "" en vez de dejar el placeholder literal en lo que lee el LLM.
export function renderTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => vars[key] ?? "");
}

// Convierte agent.config (JSONB con tipos mixtos) en vars para renderTemplate: strings
// tal cual, arrays unidos por coma, números/booleanos a string. Objetos anidados (ej.
// config.calendar, config.crm) se ignoran: no hay ningún placeholder que los use.
export function agentConfigToVars(config: Record<string, unknown> | null | undefined): Record<string, string> {
  const vars: Record<string, string> = {};
  if (!config) return vars;

  for (const [key, value] of Object.entries(config)) {
    if (typeof value === "string") {
      vars[key] = value;
    } else if (Array.isArray(value)) {
      vars[key] = value.map((v) => String(v)).join(", ");
    } else if (typeof value === "number" || typeof value === "boolean") {
      vars[key] = String(value);
    }
  }
  return vars;
}

export async function buildAgentPrompt(
  agentId: string,
  vars: Record<string, string>
): Promise<{ system_prompt: string; user_prompt: string | null; model: string; temperature: number }> {
  const prompt = await getAgentPrompt(agentId);
  if (!prompt) throw new Error(`No hay prompt configurado para el agente: ${agentId}`);

  return {
    system_prompt: renderTemplate(prompt.system_prompt, vars),
    user_prompt: prompt.user_prompt_template
      ? renderTemplate(prompt.user_prompt_template, vars)
      : null,
    model: prompt.model,
    temperature: prompt.temperature,
  };
}

// ── Sub-prompt: concatena base + custom ────────────────────────

export function buildFullSystemPrompt(
  agentType: string,
  subPrompt: string | null,
  vars: Record<string, string>
): string {
  const template = DEFAULT_PROMPTS[agentType];
  if (!template) throw new Error(`No hay template para el tipo: ${agentType}`);

  const basePrompt = renderTemplate(template.system_prompt, vars);

  if (!subPrompt || !subPrompt.trim()) return basePrompt;

  return `${basePrompt}\n\n## Configuración adicional del agente\n\n${subPrompt}`;
}
