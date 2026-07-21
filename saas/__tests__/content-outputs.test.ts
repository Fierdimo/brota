import { describe, it, expect } from "vitest";
import { parseLlmOutput, parseImageOutput, scriptToAvatarText, scriptToVisualPrompt, estimateGenerationCost } from "@/lib/content-outputs";

const VALID_SCRIPT_JSON = JSON.stringify({
  hook: "¿Sabías que...?",
  scenes: [
    { number: 1, visual: "Primer plano del producto", dialogue: "Esto te va a cambiar el día", on_screen_text: "" },
    { number: 2, visual: "Cliente sonriendo", dialogue: "Mirá lo fácil que es", on_screen_text: "Fácil y rápido" },
  ],
  caption: "No te lo pierdas 👇",
  hashtags: ["negocio", "tips"],
});

describe("parseLlmOutput", () => {
  it("post: extrae body y hashtags del JSON", () => {
    const raw = JSON.stringify({ body: "Un post bien armado.", hashtags: ["marketing"] });
    const parsed = parseLlmOutput(raw, "post");
    expect(parsed.body).toBe("Un post bien armado.");
    expect(parsed.script_scenes).toBeNull();
    expect(parsed.hashtags).toEqual(["marketing"]);
  });

  it("video_script: arma script_scenes y un body legible con las escenas", () => {
    const parsed = parseLlmOutput(VALID_SCRIPT_JSON, "video_script");
    expect(parsed.script_scenes?.hook).toBe("¿Sabías que...?");
    expect(parsed.script_scenes?.scenes).toHaveLength(2);
    expect(parsed.caption).toBe("No te lo pierdas 👇");
    expect(parsed.body).toContain("HOOK: ¿Sabías que...?");
    expect(parsed.body).toContain("Escena 1:");
  });

  it("tolera \\`\\`\\`json alrededor del JSON (parseJsonResponse ya lo limpia)", () => {
    const wrapped = "```json\n" + VALID_SCRIPT_JSON + "\n```";
    const parsed = parseLlmOutput(wrapped, "avatar_video");
    expect(parsed.script_scenes?.scenes).toHaveLength(2);
  });

  it("degrada a texto crudo si el LLM no devolvió el JSON esperado (no pierde la generación)", () => {
    const parsed = parseLlmOutput("esto no es JSON para nada", "post");
    expect(parsed.body).toBe("esto no es JSON para nada");
    expect(parsed.script_scenes).toBeNull();
    expect(parsed.hashtags).toEqual([]);
  });
});

describe("parseImageOutput", () => {
  it("extrae headline/subtext/hashtags del JSON", () => {
    const raw = JSON.stringify({ headline: "Abrimos sábados", subtext: "Reservá tu turno", hashtags: ["promo"] });
    const parsed = parseImageOutput(raw);
    expect(parsed.headline).toBe("Abrimos sábados");
    expect(parsed.subtext).toBe("Reservá tu turno");
    expect(parsed.hashtags).toEqual(["promo"]);
  });

  it("tolera \\`\\`\\`json alrededor del JSON (parseJsonResponse ya lo limpia)", () => {
    const wrapped = "```json\n" + JSON.stringify({ headline: "Nuevo menú", subtext: "", hashtags: [] }) + "\n```";
    const parsed = parseImageOutput(wrapped);
    expect(parsed.headline).toBe("Nuevo menú");
  });

  it("degrada usando el texto crudo como headline si el LLM no devolvió el JSON esperado", () => {
    const parsed = parseImageOutput("esto no es JSON para nada");
    expect(parsed.headline).toBe("esto no es JSON para nada");
    expect(parsed.subtext).toBe("");
    expect(parsed.hashtags).toEqual([]);
  });
});

describe("scriptToAvatarText / scriptToVisualPrompt", () => {
  const script = {
    hook: "¿Sabías que...?",
    scenes: [
      { number: 1, visual: "Primer plano del producto", dialogue: "Esto te va a cambiar el día", on_screen_text: "" },
      { number: 2, visual: "Cliente sonriendo", dialogue: "Mirá lo fácil que es", on_screen_text: "Fácil y rápido" },
    ],
  };

  it("scriptToAvatarText junta hook + diálogo (lo que el avatar dice), sin descripciones visuales", () => {
    const text = scriptToAvatarText(script);
    expect(text).toContain("¿Sabías que...?");
    expect(text).toContain("Esto te va a cambiar el día");
    expect(text).toContain("Mirá lo fácil que es");
    expect(text).not.toContain("Primer plano del producto");
  });

  it("scriptToVisualPrompt junta hook + descripciones visuales, sin diálogo", () => {
    const prompt = scriptToVisualPrompt(script);
    expect(prompt).toContain("Primer plano del producto");
    expect(prompt).toContain("Cliente sonriendo");
    expect(prompt).not.toContain("Esto te va a cambiar el día");
  });
});

describe("estimateGenerationCost", () => {
  it("post y video_script no tienen costo de proveedor externo", () => {
    expect(estimateGenerationCost("post")).toBe(0);
    expect(estimateGenerationCost("video_script")).toBe(0);
  });

  it("template_image y template_video son gratis (self-hosted, sin proveedor externo)", () => {
    expect(estimateGenerationCost("template_image")).toBe(0);
    expect(estimateGenerationCost("template_video")).toBe(0);
  });

  it("avatar_video y generative_clip cobran créditos > 0, escalando con la duración", () => {
    const short = estimateGenerationCost("avatar_video", 15);
    const long = estimateGenerationCost("avatar_video", 60);
    expect(short).toBeGreaterThan(0);
    expect(long).toBeGreaterThan(short);

    expect(estimateGenerationCost("generative_clip", 10)).toBeGreaterThan(0);
  });
});
