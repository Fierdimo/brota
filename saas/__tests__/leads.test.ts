import { describe, it, expect } from "vitest";

describe("leads module", () => {
  it("plan limits are correct", async () => {
    const { getPlanLimit } = await import("@/lib/account");
    expect(getPlanLimit("none")).toBe(0);
    expect(getPlanLimit("starter")).toBe(50);
    expect(getPlanLimit("growth")).toBe(200);
    expect(getPlanLimit("enterprise")).toBe(999999);
  });

  it("plan definitions match", async () => {
    const { isPlan } = await import("@/lib/plans");
    expect(isPlan("starter")).toBe(true);
    expect(isPlan("growth")).toBe(true);
    expect(isPlan("enterprise")).toBe(true);
    expect(isPlan("none")).toBe(false);
    expect(isPlan("invalid")).toBe(false);
  });

  it("priceIdFor returns string or null", async () => {
    const { priceIdFor } = await import("@/lib/plans");
    const result = priceIdFor("starter");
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
