import { describe, it, expect } from "vitest";
import {
  buildTicketStateBlock,
  IDLE_TICKET_STATE,
  shortTicketRef,
  type TicketCaseState,
  type SupportTicket,
} from "@/lib/support-tickets";
import { buildCalendarStateBlock, IDLE_CALENDAR_STATE } from "@/lib/calendar/intent";
import { stripTrailingUserMessage, channelContactOf } from "@/lib/conversations";
import { parseJsonResponse, renderTranscript, newUsage, totalTokens, usageCostCents } from "@/lib/ai/llm";
import { testCreditsForCost, TEST_CREDIT_ESTIMATE } from "@/lib/runtime";

// La extracción en sí depende del LLM y se verifica a mano contra la API.
// Acá se fija la parte determinista: qué se le dice al agente en cada estado.

function state(overrides: Partial<TicketCaseState> = {}): TicketCaseState {
  return { ...IDLE_TICKET_STATE, needsTicket: true, ...overrides };
}

const FALSE_CLAIM = /tomé nota|registré|ticket creado/i;

describe("buildTicketStateBlock", () => {
  it("sin caso no inyecta nada", () => {
    expect(buildTicketStateBlock(IDLE_TICKET_STATE, null)).toBeNull();
  });

  it("falta el problema: manda preguntar qué pasó y prohíbe prometer", () => {
    const block = buildTicketStateBlock(
      state({ missing: ["problem", "confirmation"] }),
      null
    )!;

    expect(block).toContain("NO EXISTE NINGÚN TICKET");
    expect(block).toContain("QUÉ PASÓ");
    expect(block).toContain("Prohibido");
    // El agente tiene que saber que la promesa de contacto está vetada
    expect(block).toMatch(/equipo se va a comunicar/i);
  });

  it("NUNCA pide contacto: ya lo da el canal", () => {
    const block = buildTicketStateBlock(
      state({ problemSummary: "pedido dañado", missing: ["confirmation"] }),
      null
    )!;

    expect(block).toContain("ya lo tenemos por el canal");
    expect(block).toMatch(/Prohibido[\s\S]*Pedir teléfono, email o datos de contacto/);
    // El flujo va directo de "qué pasó" a "¿lo registro?"
    expect(block).toContain("preguntá si querés que lo registres");
  });

  it("con el problema conocido, pasa directo a confirmar", () => {
    const block = buildTicketStateBlock(
      state({ problemSummary: "pedido dañado", missing: ["confirmation"] }),
      null
    )!;

    expect(block).toContain("✓ pedido dañado");
    expect(block).toContain("NO EXISTE NINGÚN TICKET");
    expect(block).not.toContain("QUÉ PASÓ");
  });

  const ticket = (over: Partial<SupportTicket> = {}): SupportTicket =>
    ({
      id: "a1b2c3d4-0000-0000-0000-000000000000",
      ticket_type: "complaint",
      agent_summary: "pedido dañado",
      customer_contact: "a@b.com",
      ...over,
    }) as SupportTicket;

  it("recién creado: confirma con el número real", () => {
    const block = buildTicketStateBlock(
      state({ problemSummary: "pedido dañado", customerContact: "a@b.com" }),
      ticket(),
      { justCreated: true }
    )!;

    expect(block).toContain("EL TICKET YA EXISTE");
    expect(block).toContain("#a1b2c3d4");
    expect(block).toContain("a@b.com");
    expect(block).toContain("Confirmale");
  });

  it("con contacto del canal no le recita el chat id al cliente", () => {
    const block = buildTicketStateBlock(
      state({ problemSummary: "pedido dañado", customerContact: "telegram:12345" }),
      ticket({ customer_contact: "telegram:12345" }),
      { justCreated: true }
    )!;

    // Se guarda para el dueño, pero al cliente se le dice "por este mismo medio"
    expect(block).toContain("Contacto registrado: telegram:12345");
    expect(block).toContain("por este mismo medio");
  });

  it("ticket de turnos anteriores: no lo vuelve a anunciar", () => {
    const block = buildTicketStateBlock(state(), ticket(), { justCreated: false })!;

    expect(block).toContain("YA tiene el ticket #a1b2c3d4");
    expect(block).toContain("NO vuelvas a anunciar");
  });

  it("shortTicketRef recorta el uuid", () => {
    expect(shortTicketRef("a1b2c3d4-0000-0000-0000-000000000000")).toBe("a1b2c3d4");
  });
});

describe("buildCalendarStateBlock", () => {
  it("sin intención no inyecta nada", () => {
    expect(buildCalendarStateBlock(IDLE_CALENDAR_STATE, null)).toBeNull();
  });

  it("día sin hora: pide la fecha completa y aclara que no hay evento", () => {
    const block = buildCalendarStateBlock(
      { ...IDLE_CALENDAR_STATE, wantsEvent: true, summary: "demo", missing: ["datetime", "confirmation"] },
      null
    )!;

    expect(block).toContain("NO HAY NINGÚN EVENTO");
    expect(block).toContain("Falta la fecha");
    expect(block).toMatch(/ya lo agend/i); // está en la lista de prohibiciones
  });

  it("creado: confirma la fecha real", () => {
    const startsAt = new Date("2026-08-01T15:00:00Z").toISOString();
    const block = buildCalendarStateBlock(IDLE_CALENDAR_STATE, {
      startsAt,
      simulated: false,
    })!;

    expect(block).toContain("YA ESTÁ CREADO");
    expect(block).not.toContain("Modo prueba");
  });

  it("en test avisa que el calendario real no se tocó", () => {
    const block = buildCalendarStateBlock(IDLE_CALENDAR_STATE, {
      startsAt: new Date("2026-08-01T15:00:00Z").toISOString(),
      simulated: true,
    })!;

    expect(block).toContain("Modo prueba");
  });
});

describe("historial", () => {
  it("saca el mensaje que los webhooks ya guardaron, para no duplicarlo", () => {
    const history = [
      { role: "user" as const, content: "hola" },
      { role: "assistant" as const, content: "¡Hola!" },
      { role: "user" as const, content: "quiero una queja" },
    ];

    expect(stripTrailingUserMessage(history, "quiero una queja")).toHaveLength(2);
  });

  it("no toca el historial si el último no es el mensaje actual", () => {
    const history = [{ role: "assistant" as const, content: "¡Hola!" }];
    expect(stripTrailingUserMessage(history, "otra cosa")).toHaveLength(1);
  });

  it("tolera historial vacío y mensaje ausente", () => {
    expect(stripTrailingUserMessage([], "x")).toEqual([]);
    expect(stripTrailingUserMessage([{ role: "user", content: "a" }], undefined)).toHaveLength(1);
  });

  it("el contacto sale del canal, sea cual sea", () => {
    // WhatsApp: el channel_id ya es un teléfono usable
    expect(channelContactOf({ channel: "whatsapp", channel_id: "+5491122334455" })).toBe("+5491122334455");
    expect(channelContactOf({ channel: "telegram", channel_id: "12345" })).toBe("telegram:12345");
    // Canales que todavía no existen tienen que funcionar igual
    expect(channelContactOf({ channel: "facebook", channel_id: "psid_abc" })).toBe("facebook:psid_abc");
    expect(channelContactOf({ channel: "test", channel_id: "u1" })).toBe("test:u1");
    expect(channelContactOf(null)).toBeNull();
  });

  it("renderTranscript etiqueta los turnos", () => {
    expect(renderTranscript([
      { role: "user", content: "hola" },
      { role: "assistant", content: "buenas" },
    ])).toBe("Cliente: hola\nAgente: buenas");
  });
});

describe("cobro de pruebas (a costo, sin margen)", () => {
  // Costos medidos contra moonshot-v1-8k en julio 2026 (turno = extracción + respuesta).
  // 1 crédito = 0,1¢. llm_simple cobra 100 créditos = 10¢.
  const CASES = [
    { label: "turno corto (1.878 tokens)", cents: 0.2254, expected: 3 },
    { label: "turno largo (2.102 tokens)", cents: 0.2522, expected: 3 },
    { label: "turno + calendario (2.874 tokens)", cents: 0.3449, expected: 4 },
  ];

  for (const { label, cents, expected } of CASES) {
    it(`${label} → ${expected} créditos`, () => {
      expect(testCreditsForCost(cents)).toBe(expected);
    });
  }

  it("nunca cobra 0, ni con un costo ínfimo", () => {
    expect(testCreditsForCost(0)).toBe(1);
    expect(testCreditsForCost(0.001)).toBe(1);
  });

  it("cobra bastante menos que un uso normal (100 créditos)", () => {
    // El punto del cambio: la prueba compensa el LLM, no genera margen.
    expect(testCreditsForCost(0.3449)).toBeLessThan(100 / 10);
  });

  it("el estimado previo cubre el peor caso medido", () => {
    expect(TEST_CREDIT_ESTIMATE).toBeGreaterThanOrEqual(testCreditsForCost(0.3449));
  });

  it("escala con el costo: un prompt gordo cobra más", () => {
    // Base de conocimiento grande → ~10k tokens → 1,2¢ → 12 créditos
    expect(testCreditsForCost(1.2)).toBe(12);
  });
});

describe("acumulador de tokens del turno", () => {
  it("suma las llamadas de extracción y respuesta", () => {
    const usage = newUsage();
    expect(totalTokens(usage)).toBe(0);

    // Simula lo que hace callLLM en cada llamada del turno
    usage.inputTokens += 800; usage.outputTokens += 60; usage.calls += 1;  // extracción
    usage.inputTokens += 1000; usage.outputTokens += 90; usage.calls += 1; // respuesta

    expect(usage.calls).toBe(2);
    expect(totalTokens(usage)).toBe(1950);
  });

  it("cobra cada llamada al precio de SU modelo, no al del agente", () => {
    // Precios reales por 1k tokens, en centavos
    const price = (model: string, i: number, o: number) =>
      ((i + o) * (model === "moonshot-v1-128k" ? 0.48 : 0.12)) / 1000;

    // Un research agent responde en 128k, pero su extracción de intención corre en 8k
    const usage = newUsage();
    usage.entries.push({ model: "moonshot-v1-8k", inputTokens: 900, outputTokens: 100 });
    usage.entries.push({ model: "moonshot-v1-128k", inputTokens: 900, outputTokens: 100 });

    // 1.000 tokens a 0,12 + 1.000 a 0,48 = 0,12 + 0,48 = 0,60¢
    expect(usageCostCents(usage, price)).toBeCloseTo(0.6, 5);

    // Costear todo al modelo del agente daría 0,96¢: un 60% de sobrefacturación
    expect(usageCostCents(usage, price)).toBeLessThan(price("moonshot-v1-128k", 1800, 200));
  });

  it("un turno sin llamadas no cuesta nada", () => {
    expect(usageCostCents(newUsage(), () => 99)).toBe(0);
  });
});

describe("parseJsonResponse", () => {
  it("parsea json pelado", () => {
    expect(parseJsonResponse<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
  });

  it("parsea json envuelto en markdown", () => {
    expect(parseJsonResponse<{ a: number }>('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("rescata json rodeado de prosa", () => {
    expect(parseJsonResponse<{ a: number }>('Claro, acá va:\n{"a":1}\nEspero sirva.')).toEqual({ a: 1 });
  });

  it("devuelve null si no hay json", () => {
    expect(parseJsonResponse("no soy json")).toBeNull();
  });
});
