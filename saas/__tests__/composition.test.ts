import { describe, it, expect } from "vitest";
import {
  parseCompositionOutput,
  validateComposition,
  ensureAudioElement,
  buildFallbackVideoComposition,
  buildFallbackImageCard,
  clampDuration,
  injectBackground,
  PHOTO_ASSET_REF,
  DEFAULT_COMPOSITION_DURATION_S,
} from "@/lib/video-providers/composition";

const SPEC = {
  keyMessage: "Tu declaración de renta sin estrés",
  talkingPoints: ["Nosotros los números", "Todo digital", "Respondemos en 24h"],
  hashtags: ["contabilidad", "impuestos"],
  cta: "Agendá tu consulta gratis",
  businessName: "Estudio Vega",
};

describe("parseCompositionOutput", () => {
  it("separa html/duration/photoQuery/caption/hashtags por marcadores y limpia el fence ```html", () => {
    const raw = `intro\n===HTML===\n\`\`\`html\n<!doctype html><html></html>\n\`\`\`\n===DURATION===\n14\n===PHOTO_QUERY===\noficina contable\n===CAPTION===\nMirá esto 👇\n===HASHTAGS===\n#uno, dos , #tres`;
    const p = parseCompositionOutput(raw);
    expect(p.html).toBe("<!doctype html><html></html>");
    expect(p.durationSeconds).toBe(14);
    expect(p.photoQuery).toBe("oficina contable");
    expect(p.caption).toBe("Mirá esto 👇");
    expect(p.hashtags).toEqual(["uno", "dos", "tres"]);
  });

  it("sin marcadores devuelve vacío (el caller cae al fallback)", () => {
    const p = parseCompositionOutput("el modelo se mandó un texto suelto");
    expect(p.html).toBe("");
    expect(p.hashtags).toEqual([]);
    expect(p.durationSeconds).toBeNull();
    expect(p.photoQuery).toBe("");
  });
});

describe("injectBackground", () => {
  const llmHtml = `<!doctype html><html><head><style>body{background:#111}</style></head><body><div id="stage"><div class="clip">hola</div></div></body></html>`;

  it("con foto: inserta el <img> del fondo y fuerza el stage transparente", () => {
    const out = injectBackground(llmHtml, PHOTO_ASSET_REF);
    expect(out).toContain(`src="${PHOTO_ASSET_REF}"`);
    expect(out).toContain("#stage{background:transparent");
    expect(out.indexOf("hf-bg")).toBeLessThan(out.indexOf('class="clip"')); // el fondo va antes del contenido
  });

  it("sin foto: inserta el fondo de gradiente (no un img)", () => {
    const out = injectBackground(llmHtml, null);
    expect(out).toContain("hf-bg");
    expect(out).not.toContain("<img");
  });
});

describe("clampDuration", () => {
  it("acota al rango [8,25] y default si falta", () => {
    expect(clampDuration(14)).toBe(14);
    expect(clampDuration(3)).toBe(8);
    expect(clampDuration(999)).toBe(25);
    expect(clampDuration(null)).toBe(DEFAULT_COMPOSITION_DURATION_S);
    expect(clampDuration(undefined)).toBe(DEFAULT_COMPOSITION_DURATION_S);
  });
});

describe("validateComposition", () => {
  it("rechaza un video sin timeline registrado", () => {
    const html = `<!doctype html><html><head><meta data-composition-id="promo"></head><body></body></html>`;
    const v = validateComposition(html, "video");
    expect(v.ok).toBe(false);
    expect(v.errors.join(" ")).toMatch(/__timelines/);
  });

  it("rechaza recursos remotos (que no sean gsap)", () => {
    const html = buildFallbackVideoComposition(SPEC).replace(
      "</body>",
      '<img src="https://cdn.tld/foto.png"></body>'
    );
    const v = validateComposition(html, "video");
    expect(v.ok).toBe(false);
    expect(v.errors.join(" ")).toMatch(/remoto/i);
  });

  it("acepta la composición de fallback (cumple el contrato al pie)", () => {
    expect(validateComposition(buildFallbackVideoComposition(SPEC), "video").ok).toBe(true);
  });
});

describe("buildFallbackVideoComposition", () => {
  it("es determinista: mismo mensaje → mismo tema/HTML", () => {
    expect(buildFallbackVideoComposition(SPEC)).toBe(buildFallbackVideoComposition(SPEC));
  });

  it("registra la timeline como 'promo' y usa gsap local", () => {
    const html = buildFallbackVideoComposition(SPEC);
    expect(html).toContain('window.__timelines["promo"]');
    expect(html).toContain("./gsap.min.js");
  });

  it("no genera tween de kicker para slides sin kicker (evita warnings de GSAP)", () => {
    // Slides sin kicker: los talking points y el CTA. Solo el primer slide (businessName) lo tiene.
    const html = buildFallbackVideoComposition(SPEC);
    const kickerTweens = (html.match(/\.kicker",\{opacity:0/g) || []).length;
    expect(kickerTweens).toBe(1);
  });
});

describe("ensureAudioElement", () => {
  it("inserta un <audio> apuntando al asset local si no hay ninguno", () => {
    const html = ensureAudioElement("<html><body></body></html>", 20);
    expect(html).toMatch(/<audio[^>]+src="\.\/audio\.mp3"/);
  });

  it("respeta un <audio> que ya venía en la composición", () => {
    const withAudio = `<html><body><audio src="./audio.mp3"></audio></body></html>`;
    expect(ensureAudioElement(withAudio, 20)).toBe(withAudio);
  });
});

describe("buildFallbackImageCard", () => {
  it("arma una tarjeta con el headline y sin GSAP", () => {
    const html = buildFallbackImageCard({ headline: "Abrimos sábados", subtext: "Reservá tu turno", hashtags: ["promo"] });
    expect(html).toContain("Abrimos sábados");
    expect(html).not.toContain("gsap");
  });
});
