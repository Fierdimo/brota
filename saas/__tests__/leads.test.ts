import { describe, it, expect } from "vitest";

describe("plan y packs", () => {
  it("el plan tiene precio, cupo y features", async () => {
    const { PLAN } = await import("@/lib/plans");
    expect(PLAN.priceCents).toBeGreaterThan(0);
    expect(PLAN.credits).toBeGreaterThan(0);
    expect(PLAN.features.length).toBeGreaterThan(0);
  });

  it("isPlan reconoce solo el plan único", async () => {
    const { isPlan } = await import("@/lib/plans");
    expect(isPlan("brota")).toBe(true);
    // Los planes por tipo de agente del modelo viejo ya no existen.
    expect(isPlan("leadgen")).toBe(false);
    expect(isPlan("support")).toBe(false);
    expect(isPlan("starter")).toBe(false);
  });

  it("creditsFor devuelve el cupo del plan, sea cual sea el argumento", async () => {
    const { creditsFor, PLAN } = await import("@/lib/plans");
    expect(creditsFor()).toBe(PLAN.credits);
    expect(creditsFor("brota")).toBe(PLAN.credits);
  });

  it("los packs de tokens son coherentes", async () => {
    const { TOKEN_PACKS } = await import("@/lib/plans");
    expect(TOKEN_PACKS.length).toBeGreaterThan(0);
    for (const pack of TOKEN_PACKS) {
      expect(pack.credits).toBeGreaterThan(0);
      expect(pack.price).toBeGreaterThan(0);
    }
    // Packs más grandes = mejor precio por crédito; si esto se rompe, alguien
    // tocó un precio y dejó el pack grande más caro por unidad que el chico.
    const porCredito = TOKEN_PACKS.map((p) => p.price / p.credits);
    for (let i = 1; i < porCredito.length; i++) {
      expect(porCredito[i]).toBeLessThanOrEqual(porCredito[i - 1]);
    }
  });

  it("productFromPriceId distingue plan de recarga", async () => {
    const { productFromPriceId } = await import("@/lib/plans");
    expect(productFromPriceId("")).toBeNull();
    expect(productFromPriceId("price_inexistente")).toBeNull();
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
