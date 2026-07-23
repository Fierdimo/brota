import { describe, it, expect } from "vitest";
import {
  parseVideoContent,
  parseImageContent,
  ensureAudioElement,
  buildVideoComposition,
  buildFallbackVideoComposition,
  buildFallbackImageCard,
  slidesFromSpec,
  clampDuration,
  DEFAULT_COMPOSITION_DURATION_S,
} from "@/lib/video-providers/composition";

const SPEC = {
  keyMessage: "Tu declaración de renta sin estrés",
  talkingPoints: ["Nosotros los números", "Todo digital", "Respondemos en 24h"],
  hashtags: ["contabilidad", "impuestos"],
  cta: "Agendá tu consulta gratis",
  businessName: "Estudio Vega",
};

describe("parseVideoContent", () => {
  it("separa slides/photoQuery/duration/caption/hashtags y limpia viñetas", () => {
    const raw = `intro\n===SLIDES===\n- Uno\n2. Dos\n• Tres\n===PHOTO_QUERY===\noficina contable\n===DURATION===\n14\n===CAPTION===\nMirá esto 👇\n===HASHTAGS===\n#a, b , #c`;
    const p = parseVideoContent(raw);
    expect(p.slides).toEqual(["Uno", "Dos", "Tres"]);
    expect(p.photoQuery).toBe("oficina contable");
    expect(p.durationSeconds).toBe(14);
    expect(p.caption).toBe("Mirá esto 👇");
    expect(p.hashtags).toEqual(["a", "b", "c"]);
  });

  it("sin marcadores devuelve slides vacío (el caller usa el libreto)", () => {
    const p = parseVideoContent("texto suelto");
    expect(p.slides).toEqual([]);
    expect(p.durationSeconds).toBeNull();
    expect(p.photoQuery).toBe("");
  });
});

describe("parseImageContent", () => {
  it("extrae headline/subtext/hashtags", () => {
    const raw = `===HEADLINE===\nAbrimos sábados\n===SUBTEXT===\nReservá tu turno\n===HASHTAGS===\nturnos, salud`;
    const p = parseImageContent(raw);
    expect(p.headline).toBe("Abrimos sábados");
    expect(p.subtext).toBe("Reservá tu turno");
    expect(p.hashtags).toEqual(["turnos", "salud"]);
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

describe("buildVideoComposition", () => {
  const slides = [
    { kicker: "Estudio Vega", text: "Tu declaración sin estrés" },
    { kicker: "", text: "Todo digital" },
  ];

  it("registra la timeline 'promo', usa gsap local y textos grandes", () => {
    const html = buildVideoComposition({ slides, themeSeed: "x" });
    expect(html).toContain('window.__timelines["promo"]');
    expect(html).toContain("./gsap.min.js");
    expect(html).toContain("Tu declaración sin estrés");
    // El tamaño del titular lo controlamos nosotros (grande), no el modelo.
    expect(html).toMatch(/\.headline\{font-size:\d{2,3}px/);
  });

  it("con foto usa el <img> de fondo; sin foto, gradiente", () => {
    expect(buildVideoComposition({ slides, themeSeed: "x", photoFile: "./bg.jpg" })).toContain('src="./bg.jpg"');
    expect(buildVideoComposition({ slides, themeSeed: "x" })).not.toContain("<img");
  });

  it("solo genera tween de kicker para slides con kicker", () => {
    const html = buildVideoComposition({ slides, themeSeed: "x" });
    expect((html.match(/\.kicker",\{opacity:0/g) || []).length).toBe(1);
  });
});

describe("buildFallbackVideoComposition / slidesFromSpec", () => {
  it("deriva los slides del libreto (mensaje + puntos + cta)", () => {
    const s = slidesFromSpec(SPEC);
    expect(s[0]).toEqual({ kicker: "Estudio Vega", text: "Tu declaración de renta sin estrés" });
    expect(s.map((x) => x.text)).toContain("Agendá tu consulta gratis");
  });

  it("es determinista y registra la timeline", () => {
    expect(buildFallbackVideoComposition(SPEC)).toBe(buildFallbackVideoComposition(SPEC));
    expect(buildFallbackVideoComposition(SPEC)).toContain('window.__timelines["promo"]');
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
