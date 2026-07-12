import { extractFromPlaces } from "./places";
import { extractFromGoogle } from "./google";
import type { Lead, ExtractorResult } from "./types";

const EXTRACTORS: Record<string, (queries: string[], ciudad: string, limit: number) => Promise<ExtractorResult>> = {
  places: extractFromPlaces,
  google: extractFromGoogle,
};

export async function extractLeads(
  sources: string[],
  queries: string[],
  ciudad: string,
  limit = 15,
): Promise<Lead[]> {
  const results: Lead[] = [];
  const seen = new Set<string>();

  const available = sources.filter((s) => EXTRACTORS[s]);
  const batches = await Promise.allSettled(
    available.map((s) => {
      const extractor = EXTRACTORS[s];
      return extractor(queries, ciudad, Math.ceil(limit / available.length));
    }),
  );

  for (const batch of batches) {
    if (batch.status !== "fulfilled") continue;
    for (const lead of batch.value.leads) {
      const key = `${lead.nombre}|${lead.ciudad}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push(lead);
      }
    }
  }

  return results.slice(0, limit);
}

export { extractFromPlaces } from "./places";
