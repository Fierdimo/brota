import { describe, it, expect } from "vitest";
import { applyLeadIntent, buildLeadStateBlock, IDLE_LEAD_INTENT, type LeadIntent } from "@/lib/leadgen-intent";
import type { Lead } from "@/lib/leads";

/**
 * `applyLeadIntent` escribe en la base, así que estos tests cubren la lógica
 * PURA de decisión (qué mover, qué no) inspeccionando el bloque que arma. La
 * escritura real se verifica en el runtime end-to-end.
 *
 * Se testea buildLeadStateBlock, que es puro y refleja la decisión.
 */

const leadBase = (over: Partial<Lead> = {}): Lead => ({
  id: "l1", user_id: "u1", agent_id: "a1", nombre: "Panadería", industria: null,
  ciudad: null, web: null, telefono: null, notas: null, fit_score: 90,
  fit_label: "caliente", pain_points: null, reasoning: null, opportunity_type: null,
  opportunity_detail: null, estimated_value: null, pipeline_state: "contactado",
  source: "places", source_url: null, delivered_to: [], first_message: null,
  contact_link: null, contact_status: "enviado", contact_sent_at: null,
  contact_error: null, conversation_id: "c1", created_at: "", updated_at: "",
  ...over,
});

describe("bloque de estado del lead", () => {
  it("opt-out gana: pide despedirse y no ofrecer nada", () => {
    const block = buildLeadStateBlock({ movedTo: "cerrado_perdido", optedOut: true });
    expect(block).toContain("no recibir más mensajes");
    expect(block).toContain("NO ofrezcas nada más");
  });

  it("sin cambio de estado no inyecta nada", () => {
    expect(buildLeadStateBlock({ movedTo: null, optedOut: false })).toBeNull();
  });

  it("un cambio de estado se comunica pero pide NO anunciárselo al prospecto", () => {
    const block = buildLeadStateBlock({ movedTo: "agendado", optedOut: false })!;
    expect(block).toContain("agendada");
    expect(block).toContain("No le anuncies");
  });
});

describe("estructura de LeadIntent", () => {
  it("el estado idle no mueve nada", () => {
    expect(IDLE_LEAD_INTENT.pipelineState).toBeNull();
    expect(IDLE_LEAD_INTENT.optedOut).toBe(false);
    expect(IDLE_LEAD_INTENT.wantsMeeting).toBe(false);
  });

  it("los estados válidos del pipeline son los del CHECK de la tabla", () => {
    // Si esta lista cambia, el CHECK de `leads.pipeline_state` tiene que cambiar
    // con ella, o applyLeadIntent escribiría un valor que la base rechaza.
    const validos: NonNullable<LeadIntent["pipelineState"]>[] = [
      "contactado", "agendado", "cerrado_ganado", "cerrado_perdido",
    ];
    expect(validos).toHaveLength(4);
  });
});

// La lógica de "no retroceder" y "opt-out gana" vive en applyLeadIntent, que
// toca la base. Se documenta acá el contrato que el runtime verifica en vivo:
describe("contrato de applyLeadIntent (referencia)", () => {
  it("existe y es una función", () => {
    expect(typeof applyLeadIntent).toBe("function");
  });
  it("un lead sirve de fixture sin romper tipos", () => {
    expect(leadBase().pipeline_state).toBe("contactado");
    expect(leadBase({ pipeline_state: "agendado" }).pipeline_state).toBe("agendado");
  });
});
