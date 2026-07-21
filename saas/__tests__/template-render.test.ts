import { describe, it, expect } from "vitest";
import { suggestAudioMood, isAudioMood } from "@/lib/video-providers/template-render";

describe("suggestAudioMood", () => {
  it("sugiere 'upbeat' para negocios de retail/comida/fitness", () => {
    expect(suggestAudioMood("Restaurante de comida rápida")).toBe("upbeat");
    expect(suggestAudioMood("Gimnasio")).toBe("upbeat");
    expect(suggestAudioMood("Tienda de ropa")).toBe("upbeat");
  });

  it("sugiere 'playful' para negocios informales/orientados a chicos", () => {
    expect(suggestAudioMood("Heladería")).toBe("playful");
    expect(suggestAudioMood("Tienda de juguetes para niños")).toBe("playful");
  });

  it("sugiere 'minimal' para negocios de tecnología/software", () => {
    expect(suggestAudioMood("Startup de software")).toBe("minimal");
  });

  it("por defecto sugiere 'ambient' (profesional/serio) si no matchea ninguna palabra clave", () => {
    expect(suggestAudioMood("Estudio contable")).toBe("ambient");
    expect(suggestAudioMood(null)).toBe("ambient");
    expect(suggestAudioMood(undefined)).toBe("ambient");
    expect(suggestAudioMood("")).toBe("ambient");
  });
});

describe("isAudioMood", () => {
  it("acepta los 4 valores válidos y rechaza cualquier otro", () => {
    expect(isAudioMood("ambient")).toBe(true);
    expect(isAudioMood("upbeat")).toBe(true);
    expect(isAudioMood("playful")).toBe(true);
    expect(isAudioMood("minimal")).toBe(true);
    expect(isAudioMood("dramatic")).toBe(false);
    expect(isAudioMood("")).toBe(false);
  });
});
