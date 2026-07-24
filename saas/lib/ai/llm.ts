// Caller único hacia Moonshot. Antes había dos copias (runtime.ts y support-tickets.ts,
// esta última duplicada para esquivar un import circular) y solo una mandaba retries.

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type LLMResult = { text: string; inputTokens: number; outputTokens: number };

export type UsageEntry = { model: string; inputTokens: number; outputTokens: number };

/**
 * Acumulador de tokens de un turno completo.
 *
 * Un turno hace varias llamadas (extracción de intención/estado + respuesta), y antes solo
 * se contaba la respuesta: el resto del gasto era invisible para el costeo y los créditos.
 *
 * Se guarda una entrada por llamada CON SU MODELO: las extracciones corren en el modelo
 * barato aunque el agente use uno caro, así que costear todo al modelo del agente
 * sobrefactura (un research agent en 128k pagaría sus extracciones 4x de más).
 */
export type UsageAccumulator = {
  inputTokens: number;
  outputTokens: number;
  calls: number;
  entries: UsageEntry[];
};

export function newUsage(): UsageAccumulator {
  return { inputTokens: 0, outputTokens: 0, calls: 0, entries: [] };
}

export function totalTokens(usage: UsageAccumulator): number {
  return usage.inputTokens + usage.outputTokens;
}

/** Costo del turno sumando cada llamada al precio de SU modelo. */
export function usageCostCents(
  usage: UsageAccumulator,
  priceOf: (model: string, inputTokens: number, outputTokens: number) => number
): number {
  return usage.entries.reduce(
    (sum, e) => sum + priceOf(e.model, e.inputTokens, e.outputTokens),
    0
  );
}

const MOONSHOT_API_URL = "https://api.moonshot.ai/v1/chat/completions";

/**
 * Modelos que un agente puede usar.
 *
 * Es lista blanca y no libre porque la API de prompts acepta el modelo del
 * cliente: sin esto se podía guardar uno inexistente y el agente quedaba roto
 * en silencio hasta que alguien le escribía. Pasó con `kimi-latest`, que estaba
 * en la tabla de costos y la cuenta nunca ofreció.
 *
 * `kimi-k3` queda AFUERA a propósito: existe en la cuenta pero es caro y no lo
 * usamos. Si algún día se habilita, va acá y no en cada lugar que lo permita.
 */
export const ALLOWED_AGENT_MODELS = [
  "moonshot-v1-8k",
  "moonshot-v1-32k",
  "moonshot-v1-128k",
  "kimi-k2.5",
  "kimi-k2.6",
] as const;

export type AgentModel = (typeof ALLOWED_AGENT_MODELS)[number];

export function isAllowedAgentModel(x: unknown): x is AgentModel {
  return typeof x === "string" && (ALLOWED_AGENT_MODELS as readonly string[]).includes(x);
}

/**
 * Los kimi de razonamiento (k2.x, k3) fijan la temperatura en 1 y rechazan
 * cualquier otra con `invalid temperature: only 1 is allowed for this model`.
 */
function isFixedTemperatureModel(model: string): boolean {
  return /^kimi-k\d/.test(model);
}

export const OVERLOADED_MESSAGE =
  "En este momento estamos experimentando alta demanda. Tu mensaje ha sido recibido y te responderemos en breve. ¡Gracias por tu paciencia!";

export async function callLLM(opts: {
  model: string;
  system: string;
  user: string;
  /** Turnos previos, sin incluir `user`. El modelo los ve como mensajes reales, no como texto pegado. */
  history?: ChatMessage[];
  temperature: number;
  maxTokens?: number;
  retries?: number;
  /** Si se define, un 429/503 persistente devuelve este texto en vez de lanzar. */
  overloadFallback?: string;
  /** Si se pasa, suma los tokens de esta llamada al total del turno. */
  usage?: UsageAccumulator;
}): Promise<LLMResult> {
  const apiKey = process.env.MOONSHOT_API_KEY;
  if (!apiKey) throw new Error("MOONSHOT_API_KEY no configurada");

  const retries = opts.retries ?? 3;

  const body: Record<string, unknown> = {
    model: opts.model,
    // Los kimi-k2.x/k3 solo aceptan temperature 1 y rechazan cualquier otra con
    // `invalid temperature: only 1 is allowed for this model`. Sin este ajuste,
    // cambiar un agente a un modelo nuevo desde la UI rompe TODAS sus llamadas,
    // y el error no dice qué hacer al respecto.
    temperature: isFixedTemperatureModel(opts.model) ? 1 : opts.temperature,
    messages: [
      { role: "system", content: opts.system },
      ...(opts.history ?? []).map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: opts.user },
    ],
  };
  if (opts.maxTokens) body.max_tokens = opts.maxTokens;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(MOONSHOT_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (res.ok) {
      const data = await res.json();
      const choice = data.choices?.[0];
      if (!choice?.message?.content) throw new Error("Respuesta vacía del LLM");

      const inputTokens = data.usage?.prompt_tokens || 0;
      const outputTokens = data.usage?.completion_tokens || 0;

      if (opts.usage) {
        opts.usage.inputTokens += inputTokens;
        opts.usage.outputTokens += outputTokens;
        opts.usage.calls += 1;
        opts.usage.entries.push({ model: opts.model, inputTokens, outputTokens });
      }

      return { text: choice.message.content, inputTokens, outputTokens };
    }

    if ((res.status === 429 || res.status === 503) && attempt < retries) {
      const delay = Math.pow(2, attempt) * 1000;
      console.log(`[llm] ${res.status}, retry ${attempt + 1}/${retries} en ${delay}ms`);
      await new Promise((r) => setTimeout(r, delay));
      continue;
    }

    if ((res.status === 429 || res.status === 503) && opts.overloadFallback) {
      console.error(`[llm] sobrecargado después de ${retries} reintentos`);
      return { text: opts.overloadFallback, inputTokens: 0, outputTokens: 0 };
    }

    const err = await res.text();
    throw new Error(`LLM API error ${res.status}: ${err}`);
  }

  throw new Error("LLM API error desconocido");
}

/** Los modelos devuelven el JSON envuelto en ```json a pesar de pedirles que no. */
export function parseJsonResponse<T>(text: string): T | null {
  const cleaned = text
    .replace(/```json?\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // A veces agregan prosa alrededor del objeto
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    } catch {
      return null;
    }
  }
}

/** Rinde la conversación como texto plano para las llamadas de extracción. */
export function renderTranscript(messages: ChatMessage[]): string {
  return messages
    .map((m) => `${m.role === "user" ? "Cliente" : "Agente"}: ${m.content}`)
    .join("\n");
}
