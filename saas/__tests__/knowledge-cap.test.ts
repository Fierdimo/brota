import { describe, it, expect } from "vitest";
import { okfToContext, MAX_KNOWLEDGE_CHARS } from "@/lib/knowledge/okf";
import type { OkfDocument, OkfEntry } from "@/lib/knowledge/types";

const entry = (title: string, content: string): OkfEntry => ({
  id: title, title, content, source: "test",
});

const doc = (entries: OkfEntry[]): OkfDocument => ({
  format: "open-knowledge-format", version: "1.0",
  document: { id: "d", title: "d", source: "s", extracted_at: "", total_entries: entries.length },
  entries,
});

describe("tope del conocimiento inyectado", () => {
  it("sin exceder el tope, sale todo y sin aviso", () => {
    const ctx = okfToContext(doc([entry("Menú", "café $3"), entry("Horario", "9 a 18")]));
    expect(ctx).toContain("café $3");
    expect(ctx).toContain("9 a 18");
    expect(ctx).not.toContain("solo parte");
  });

  it("corta por entradas completas, no a la mitad", () => {
    // Tres entradas de ~50 chars, tope de 120: entran dos completas, no un pedazo de la tercera.
    const e = (n: number) => entry(`T${n}`, "x".repeat(40));
    const ctx = oktinyToContext(doc([e(1), e(2), e(3)]), 120);
    // Cada entrada elegida aparece entera (su contenido completo de 40 x).
    const trozos = ctx.split("---").filter((t) => t.includes("xxxx"));
    for (const t of trozos) expect(t).toContain("x".repeat(40));
    expect(ctx).toContain("solo parte");
  });

  it("un único documento gigante entra recortado en vez de desaparecer", () => {
    const ctx = okfToContext(doc([entry("Enorme", "y".repeat(50_000))]), 1000);
    expect(ctx.length).toBeLessThan(1200);
    expect(ctx).toContain("y");
    expect(ctx).toContain("solo parte");
  });

  it("el tope por defecto es el esperado", () => {
    expect(MAX_KNOWLEDGE_CHARS).toBe(12_000);
  });
});

// helper local para pasar un tope chico sin exponer un segundo nombre público
function oktinyToContext(d: OkfDocument, max: number) {
  return okfToContext(d, max);
}
