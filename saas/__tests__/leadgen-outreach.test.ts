import { describe, it, expect } from "vitest";
import { buildOutreachInstructions } from "@/lib/leadgen-outreach";
import { detectContactLink } from "@/lib/extract/google";

describe("buildOutreachInstructions", () => {
  const baseCtx = {
    leadName: "Clínica Dental Sonrisa",
    painPoints: ["Agenda manual por teléfono", "Sin recordatorios de citas"],
    opportunityDetail: "Automatizar el agendado de citas",
    businessName: "Brota Dental Systems",
    businessDescription: "software de agendado para clínicas",
  };

  it("incluye el nombre del lead, del negocio y su descripción", () => {
    const block = buildOutreachInstructions(baseCtx);
    expect(block).toContain("Clínica Dental Sonrisa");
    expect(block).toContain("Brota Dental Systems");
    expect(block).toContain("software de agendado para clínicas");
  });

  it("lista los pain points detectados", () => {
    const block = buildOutreachInstructions(baseCtx);
    expect(block).toContain("Agenda manual por teléfono");
    expect(block).toContain("Sin recordatorios de citas");
  });

  it("degrada con una nota clara si no hay pain points", () => {
    const block = buildOutreachInstructions({ ...baseCtx, painPoints: [] });
    expect(block).toContain("no se detectaron necesidades específicas");
  });

  it("incluye la oportunidad concreta solo si viene", () => {
    const withOpp = buildOutreachInstructions(baseCtx);
    expect(withOpp).toContain("Automatizar el agendado de citas");

    const withoutOpp = buildOutreachInstructions({ ...baseCtx, opportunityDetail: null });
    expect(withoutOpp).not.toContain("Oportunidad concreta identificada");
  });

  it("prohíbe explícitamente inventar que ya se agendó algo o inventar datos", () => {
    const block = buildOutreachInstructions(baseCtx);
    expect(block).toMatch(/Nunca digas que ya se agendó/);
    expect(block).toMatch(/No inventes precios/);
  });

  it("instruye respetar un pedido de no recibir más mensajes", () => {
    const block = buildOutreachInstructions(baseCtx);
    expect(block).toMatch(/STOP/);
  });
});

describe("detectContactLink", () => {
  it("detecta un link wa.me y extrae el número", () => {
    const link = detectContactLink("Contactanos en https://wa.me/5215512345678 para más info");
    expect(link).toEqual({ channel: "whatsapp", value: "5215512345678" });
  });

  it("detecta un link api.whatsapp.com/send y extrae el número del query param", () => {
    const link = detectContactLink("Escribinos: https://api.whatsapp.com/send?phone=5215512345678&text=hola");
    expect(link).toEqual({ channel: "whatsapp", value: "5215512345678" });
  });

  it("detecta un canal de Telegram", () => {
    const link = detectContactLink("Seguinos en t.me/miNegocio para novedades");
    expect(link).toEqual({ channel: "telegram", value: "miNegocio" });
  });

  it("ignora rutas de Telegram que no son un usuario/canal real", () => {
    expect(detectContactLink("link de invitación t.me/joinchat/AbC123")).toBeNull();
  });

  it("prioriza whatsapp sobre telegram si aparecen los dos", () => {
    const link = detectContactLink("wa.me/5215512345678 o t.me/miNegocio");
    expect(link?.channel).toBe("whatsapp");
  });

  it("devuelve null si no hay ningún patrón conocido", () => {
    expect(detectContactLink("Visitanos en nuestra tienda física de siempre")).toBeNull();
  });
});
