import { callLLM, parseJsonResponse, renderTranscript, type ChatMessage, type UsageAccumulator } from "@/lib/ai/llm";
import { getAdmin } from "@/lib/admin";
import type { Lead } from "@/lib/leads";

/**
 * Estado del prospecto en el pipeline, derivado de lo que DICE en la charla.
 *
 * Mismo criterio que los tickets de Soporte: el pipeline no lo mueve el texto
 * del agente sino el código, leyendo al prospecto. Que el agente escriba "genial,
 * te anoto como interesado" no cambia nada; que el prospecto diga "sí, me
 * interesa" sí.
 *
 * `null` en `pipelineState` = la conversación todavía no da para reclasificar;
 * el lead se queda donde está.
 */
export type LeadIntent = {
  /** A qué estado del pipeline lo lleva lo que dijo. null = sin cambio. */
  pipelineState: "contactado" | "agendado" | "cerrado_ganado" | "cerrado_perdido" | null;
  /** Pidió explícitamente no recibir más mensajes. Manda sobre todo lo demás. */
  optedOut: boolean;
  /** Quiere una reunión/llamada/visita: habilita el agendado en este turno. */
  wantsMeeting: boolean;
  reason: string;
};

export const IDLE_LEAD_INTENT: LeadIntent = {
  pipelineState: null,
  optedOut: false,
  wantsMeeting: false,
  reason: "sin señal",
};

const EXTRACTION_PROMPT = `Sos un extractor de datos. Leés la conversación entre un VENDEDOR y un PROSPECTO (alguien a quien le escribieron primero, todavía no es cliente) y devolvés en qué punto del pipeline de ventas está el prospecto, según lo que ÉL dijo.

NO sos el vendedor. No respondés. Solo extraés hechos de lo que dijo el PROSPECTO.

Devolvé SOLO un JSON válido (sin markdown, sin \`\`\`):
{
  "pipelineState": "contactado" | "agendado" | "cerrado_ganado" | "cerrado_perdido" | null,
  "optedOut": true|false,
  "wantsMeeting": true|false,
  "reason": "1 frase"
}

REGLA MADRE: clasificá SOLO por lo que dijo el prospecto. Lo que ofrezca o prometa el vendedor no cuenta. Si el prospecto no dio ninguna señal clara, pipelineState es null.

## pipelineState
- null: todavía no hay señal para reclasificar (saludó, preguntó algo, está tanteando). Ante la duda, null.
- "contactado": respondió y muestra algún interés o curiosidad, pero no confirmó nada. Es el estado normal de una charla en curso.
- "agendado": acordó una reunión, llamada o visita concreta ("dale, llamame el martes", "sí, agendemos").
- "cerrado_ganado": aceptó comprar/contratar explícitamente ("listo, lo quiero", "mandame para firmar").
- "cerrado_perdido": rechazó de forma clara ("no me interesa", "no gracias", "ya tengo proveedor"). También va acá si pidió no ser contactado.

## optedOut
true SOLO si pidió no recibir más mensajes: "STOP", "no me escribas más", "sacame de la lista", "dejá de escribirme". Estar poco interesado NO es optedOut; pedir que pare, sí.

## wantsMeeting
true si el prospecto quiere una reunión/llamada/visita, aunque todavía no haya fecha. false si solo está preguntando cosas.`;

export async function extractLeadIntent(
  conversation: ChatMessage[],
  opts?: { usage?: UsageAccumulator }
): Promise<LeadIntent> {
  if (conversation.length === 0) return IDLE_LEAD_INTENT;

  try {
    const result = await callLLM({
      model: "moonshot-v1-8k",
      system: EXTRACTION_PROMPT,
      user: `Conversación:\n\n${renderTranscript(conversation)}`,
      temperature: 0.1,
      maxTokens: 200,
      retries: 1,
      usage: opts?.usage,
    });
    const parsed = parseJsonResponse<Partial<LeadIntent>>(result.text);
    if (!parsed) return IDLE_LEAD_INTENT;

    const estados = ["contactado", "agendado", "cerrado_ganado", "cerrado_perdido"];
    return {
      pipelineState:
        typeof parsed.pipelineState === "string" && estados.includes(parsed.pipelineState)
          ? (parsed.pipelineState as LeadIntent["pipelineState"])
          : null,
      optedOut: parsed.optedOut === true,
      wantsMeeting: parsed.wantsMeeting === true,
      reason: typeof parsed.reason === "string" ? parsed.reason : "",
    };
  } catch (e) {
    // Igual que en tickets: un fallo del extractor no puede cortar la respuesta.
    console.error("[leadgen-intent] Error extrayendo estado del lead:", e);
    return IDLE_LEAD_INTENT;
  }
}

/**
 * Aplica el estado extraído al lead.
 *
 * Idempotente: si el lead ya está donde el extractor dice, no escribe. Devuelve
 * qué cambió para poder decírselo al modelo (el bloque de estado).
 *
 * No retrocede el pipeline: si el prospecto ya estaba `agendado` y en un mensaje
 * suelto vuelve a mostrar interés, no baja a `contactado`. Un extractor que se
 * confunde no debería deshacer una cita ya coordinada.
 */
const RANK: Record<string, number> = {
  nuevo: 0,
  contactado: 1,
  agendado: 2,
  cerrado_ganado: 3,
  cerrado_perdido: 3, // terminal, mismo nivel que ganado: ninguno retrocede al otro
};

export async function applyLeadIntent(
  lead: Lead,
  intent: LeadIntent
): Promise<{ movedTo: string | null; optedOut: boolean }> {
  // opt-out gana sobre cualquier estado: cierra el lead y corta el contacto.
  if (intent.optedOut) {
    if (lead.pipeline_state !== "cerrado_perdido" || lead.contact_status !== "respondido") {
      await getAdmin()
        .from("leads")
        .update({
          pipeline_state: "cerrado_perdido",
          contact_status: "respondido",
          updated_at: new Date().toISOString(),
        })
        .eq("id", lead.id);
    }
    return { movedTo: "cerrado_perdido", optedOut: true };
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };

  // El prospecto respondió: si venía como "enviado", ahora está "respondido".
  if (lead.contact_status !== "respondido") updates.contact_status = "respondido";

  let movedTo: string | null = null;
  if (
    intent.pipelineState &&
    (RANK[intent.pipelineState] ?? 0) > (RANK[lead.pipeline_state] ?? 0)
  ) {
    updates.pipeline_state = intent.pipelineState;
    movedTo = intent.pipelineState;
  }

  // Solo escribir si algo cambió de verdad (además del timestamp).
  if (Object.keys(updates).length > 1) {
    await getAdmin().from("leads").update(updates).eq("id", lead.id);
  }

  return { movedTo, optedOut: false };
}

const ESTADO_LABEL: Record<string, string> = {
  contactado: "en conversación",
  agendado: "con reunión agendada",
  cerrado_ganado: "cerrado como venta",
  cerrado_perdido: "descartado",
};

/** Bloque para el prompt: qué pasó con el lead en este turno. */
export function buildLeadStateBlock(applied: { movedTo: string | null; optedOut: boolean }): string | null {
  if (applied.optedOut) {
    return `## Estado del prospecto (generado por el sistema — el prospecto NO ve este bloque)

El prospecto pidió no recibir más mensajes. Ya quedó registrado como descartado.

### Tu tarea en ESTE mensaje
Despedite con cortesía en una línea y NO ofrezcas nada más. Respetá el pedido.`;
  }

  if (!applied.movedTo) return null;

  return `## Estado del prospecto (generado por el sistema — el prospecto NO ve este bloque)

Quedó registrado como: ${ESTADO_LABEL[applied.movedTo] ?? applied.movedTo}.

Seguí la conversación con naturalidad. No le anuncies este cambio de estado interno.`;
}
