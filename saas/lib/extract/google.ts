const ENDPOINT = "https://www.googleapis.com/customsearch/v1";

type SearchResult = {
  title: string;
  link: string;
  displayLink: string;
  snippet: string;
  pagemap?: {
    organization?: { name?: string; telephone?: string; url?: string }[];
    localbusiness?: { name?: string; telephone?: string; website?: string; description?: string }[];
    hcard?: { fn?: string; tel?: string; url?: string }[];
    metatags?: Record<string, string>[];
  };
};

export async function extractFromGoogle(
  queries: string[],
  ciudad: string,
  limit = 15,
): Promise<{ source: string; leads: import("./types").Lead[] }> {
  const key = process.env.GOOGLE_CSE_API_KEY;
  const cx = process.env.GOOGLE_CSE_CX;
  if (!key || !cx) return { source: "google", leads: [] };

  const leads: import("./types").Lead[] = [];
  const seen = new Set<string>();

  for (const query of queries) {
    if (leads.length >= limit) break;
    const site = process.env.GOOGLE_CSE_SITE || "";
    const siteFilter = site ? `site:${site} ` : "";
    const searchQuery = `${siteFilter}${query} ${ciudad}`;

    const url = `${ENDPOINT}?key=${key}&cx=${cx}&q=${encodeURIComponent(searchQuery)}&hl=es&num=10`;
    const res = await fetch(url);
    if (!res.ok) continue;
    const data = (await res.json()) as { items?: SearchResult[] };

    for (const item of data.items || []) {
      if (leads.length >= limit) break;
      const nombre = item.title?.replace(/\s*\|.*$/, "").trim() || "";
      if (!nombre || seen.has(nombre)) continue;
      seen.add(nombre);

      const pm = item.pagemap;
      const org = (pm?.organization?.[0] || pm?.localbusiness?.[0] || pm?.hcard?.[0] || {}) as Record<string, string | undefined>;
      const meta = pm?.metatags?.[0] || {};
      const telefono = org.telephone || org.tel || meta?.["business:phone_number"] || meta?.telephone || "";
      const web = org.url || org.website || org.uri || meta?.["og:url"] || item.link || "";
      const industria = query;
      const snippet = item.snippet || "";

      leads.push({
        nombre,
        industria,
        ciudad,
        web,
        telefono,
        notas: snippet.slice(0, 300),
        source: "google",
        source_url: item.link,
      });
    }
  }

  return { source: "google", leads };
}
