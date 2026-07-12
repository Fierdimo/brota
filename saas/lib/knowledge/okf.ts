import type { OkfDocument, OkfEntry } from "./types";

export function rawTextToOkf(
  text: string,
  source: string,
  title: string,
): OkfDocument {
  const blocks = splitIntoBlocks(text);
  const entries: OkfEntry[] = blocks.map((block, i) => ({
    id: `entry-${i + 1}`,
    title: extractTitle(block, i),
    content: block,
    source,
    category: inferCategory(block),
    tags: inferTags(block),
    confidence: 0.9,
    metadata: {
      block_index: i,
      word_count: block.split(/\s+/).length,
      extracted_at: new Date().toISOString(),
    },
  }));

  return {
    format: "open-knowledge-format",
    version: "1.0",
    document: {
      id: `doc-${Date.now()}`,
      title,
      source,
      extracted_at: new Date().toISOString(),
      total_entries: entries.length,
    },
    entries,
  };
}

export function okfToContext(doc: OkfDocument): string {
  return doc.entries
    .map(
      (e) =>
        `[${e.category || "general"}] ${e.title}\n${e.content}\n${e.tags?.length ? `Tags: ${e.tags.join(", ")}` : ""}`,
    )
    .join("\n\n---\n\n");
}

export function mergeOkfDocuments(docs: OkfDocument[]): OkfDocument {
  const allEntries = docs.flatMap((d) => d.entries);
  return {
    format: "open-knowledge-format",
    version: "1.0",
    document: {
      id: `merged-${Date.now()}`,
      title: "Conocimiento combinado",
      source: allEntries.map((e) => e.source).join(", "),
      extracted_at: new Date().toISOString(),
      total_entries: allEntries.length,
    },
    entries: allEntries,
  };
}

function splitIntoBlocks(text: string): string[] {
  const blocks = text
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter((b) => b.length > 30);
  return blocks.length > 0 ? blocks : [text];
}

function extractTitle(block: string, _index: number): string {
  const lines = block.split("\n").filter((l) => l.trim());
  const first = lines[0]?.trim() || "";
  return first.length < 100 ? first : first.slice(0, 100) + "...";
}

function inferCategory(block: string): string | undefined {
  const lower = block.toLowerCase();
  if (lower.includes("precio") || lower.includes("costo") || lower.includes("tarifa") || lower.includes("pago"))
    return "pricing";
  if (lower.includes("servicio") || lower.includes("ofrece") || lower.includes("producto"))
    return "services";
  if (lower.includes("contacto") || lower.includes("teléfono") || lower.includes("email") || lower.includes("dirección"))
    return "contact";
  if (lower.includes("horario") || lower.includes("lunes") || lower.includes("abierto"))
    return "schedule";
  if (lower.includes("nosotros") || lower.includes("empresa") || lower.includes("quienes"))
    return "about";
  return undefined;
}

function inferTags(block: string): string[] {
  const tags: string[] = [];
  const lower = block.toLowerCase();

  const keywords: Record<string, string[]> = {
    servicio: ["servicio", "atención", "consulta", "visita"],
    precio: ["precio", "costo", "$", "usd", "tarifa", "mensualidad"],
    contacto: ["teléfono", "whatsapp", "email", "correo", "contacto"],
    ubicacion: ["dirección", "ubicación", "ciudad", "bogotá", "medellín"],
    horario: ["horario", "lunes", "martes", "miércoles", "abierto", "24 horas"],
  };

  for (const [tag, words] of Object.entries(keywords)) {
    if (words.some((w) => lower.includes(w))) {
      tags.push(tag);
    }
  }

  return tags;
}
