import { describe, it, expect } from "vitest";

describe("OKF conversion", () => {
  it("converts raw text to structured OKF", async () => {
    const { rawTextToOkf, okfToContext } = await import("@/lib/knowledge/okf");
    const result = rawTextToOkf(
      `Limpieza dental: $500\nBlanqueamiento: $1,500\nHorario: L-V 9am-6pm`,
      "servicios.pdf",
      "Servicios Dentales",
    );
    expect(result.format).toBe("open-knowledge-format");
    expect(result.entries.length).toBeGreaterThanOrEqual(1);

    const text = okfToContext(result);
    expect(text).toContain("$500");
    expect(text).toContain("Limpieza dental");
  });

  it("handles empty text", async () => {
    const { rawTextToOkf } = await import("@/lib/knowledge/okf");
    const result = rawTextToOkf("", "empty.pdf", "Vacío");
    expect(result.entries.length).toBe(1);
    expect(result.entries[0].content).toBe("");
  });

  it("generates unique tags", async () => {
    const { rawTextToOkf } = await import("@/lib/knowledge/okf");
    const text = `Precio: $100 por consulta\nTeléfono: 555-0100\nHorario: L-V 9am`;
    const result = rawTextToOkf(text, "doc.pdf", "Test");
    const tags = result.entries.flatMap((e) => e.tags);
    expect(new Set(tags).size).toBe(tags.length);
  });

  it("merges multiple OKF documents", async () => {
    const { rawTextToOkf, mergeOkfDocuments } = await import("@/lib/knowledge/okf");
    const a = rawTextToOkf("Precio: $100", "a.pdf", "Doc A");
    const b = rawTextToOkf("Horario: L-V", "b.pdf", "Doc B");
    const merged = mergeOkfDocuments([a, b]);
    expect(merged.entries.length).toBe(a.entries.length + b.entries.length);
    expect(merged.document.total_entries).toBe(merged.entries.length);
  });
});
