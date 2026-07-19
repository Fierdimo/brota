import { describe, it, expect } from "vitest";

describe("catálogo de agentes", () => {
  it("cada agente tiene precio y cupo de créditos", async () => {
    const { AGENT_PLANS, AGENT_PLAN_KEYS } = await import("@/lib/plans");
    for (const key of AGENT_PLAN_KEYS) {
      const plan = AGENT_PLANS[key];
      expect(plan.priceCents).toBeGreaterThan(0);
      expect(plan.credits).toBeGreaterThan(0);
      expect(plan.features.length).toBeGreaterThan(0);
    }
  });

  it("isAgentPlan reconoce los tipos de agente y nada más", async () => {
    const { isAgentPlan } = await import("@/lib/plans");
    expect(isAgentPlan("leadgen")).toBe(true);
    expect(isAgentPlan("support")).toBe(true);
    expect(isAgentPlan("content")).toBe(true);
    // Los planes base del modelo viejo ya no existen.
    expect(isAgentPlan("starter")).toBe(false);
    expect(isAgentPlan("growth")).toBe(false);
    expect(isAgentPlan("none")).toBe(false);
  });

  it("creditsFor coincide con el cupo del catálogo", async () => {
    const { creditsFor, AGENT_PLANS } = await import("@/lib/plans");
    expect(creditsFor("leadgen")).toBe(AGENT_PLANS.leadgen.credits);
    expect(creditsFor("support")).toBe(AGENT_PLANS.support.credits);
    expect(creditsFor("inexistente")).toBe(0);
  });

  it("priceIdFor devuelve string o null", async () => {
    const { priceIdFor } = await import("@/lib/plans");
    const result = priceIdFor("leadgen");
    expect(result === null || typeof result === "string").toBe(true);
  });
});

describe("delivery", () => {
  it("formats WhatsApp message correctly", async () => {
    const { formatWhatsApp } = await import("@/lib/delivery/whatsapp");
    const msg = formatWhatsApp({
      nombre: "Test Empresa",
      fit_score: 85,
      telefono: "555-0100",
      web: "https://test.com",
      source: "places",
    });
    expect(msg).toContain("Test Empresa");
    expect(msg).toContain("85");
    expect(msg).toContain("Fit score");
  });

  it("includes optional fields in whatsapp message", async () => {
    const { formatWhatsApp } = await import("@/lib/delivery/whatsapp");
    const msg = formatWhatsApp({
      nombre: "Test",
      fit_score: 90,
      opportunity_type: "cotización",
      opportunity_detail: "Construcción de local",
      estimated_value: 5000,
      telefono: "555-0100",
    });
    expect(msg).toContain("Construcción de local");
    expect(msg).toContain("$5,000");
    expect(msg).toContain("Oportunidad");
  });
});
