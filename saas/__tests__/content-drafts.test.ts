import { describe, it, expect } from "vitest";
import { parseDraftOutput } from "@/lib/content-drafts";

describe("parseDraftOutput", () => {
  it("extrae key_message, talking_points, hashtags y cta del JSON", () => {
    const raw = JSON.stringify({
      key_message: "Nuestro nuevo servicio ahorra tiempo",
      talking_points: ["Rápido de configurar", "Sin costo de instalación", "Soporte 24/7"],
      hashtags: ["negocio", "productividad"],
      cta: "Escribinos para una demo",
    });
    const parsed = parseDraftOutput(raw, "el objetivo original");
    expect(parsed.key_message).toBe("Nuestro nuevo servicio ahorra tiempo");
    expect(parsed.talking_points).toHaveLength(3);
    expect(parsed.hashtags).toEqual(["negocio", "productividad"]);
    expect(parsed.cta).toBe("Escribinos para una demo");
  });

  it("cta vacío del LLM se guarda como null, no como string vacío", () => {
    const raw = JSON.stringify({
      key_message: "Mensaje central",
      talking_points: ["punto 1"],
      hashtags: [],
      cta: "",
    });
    const parsed = parseDraftOutput(raw, "objetivo");
    expect(parsed.cta).toBeNull();
  });

  it("degrada al objetivo original si el LLM no devolvió el JSON esperado (no pierde la generación)", () => {
    const parsed = parseDraftOutput("esto no es JSON para nada", "promocionar el menú de la semana");
    expect(parsed.key_message).toBe("promocionar el menú de la semana");
    expect(parsed.talking_points).toEqual([]);
    expect(parsed.hashtags).toEqual([]);
    expect(parsed.cta).toBeNull();
  });

  it("degrada también si talking_points viene vacío (el spec pide 3-5 puntos)", () => {
    const raw = JSON.stringify({ key_message: "Mensaje", talking_points: [], hashtags: [], cta: "" });
    const parsed = parseDraftOutput(raw, "objetivo original");
    expect(parsed.key_message).toBe("objetivo original");
  });
});
