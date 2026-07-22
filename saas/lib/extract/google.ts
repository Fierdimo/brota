import type { ContactLink } from "./types";

const ENDPOINT = "https://www.googleapis.com/customsearch/v1";

// Detecta un canal de contacto que el propio negocio publicó — wa.me/, el "send" de la
// API de click-to-chat de WhatsApp, o un @usuario/canal de Telegram — en el resultado de
// búsqueda (link, snippet, metatags), sin fetch adicional a la página. Se busca en texto
// libre porque puede aparecer en cualquiera de esos campos según cómo Google indexó la
// página, no solo en `item.link`.
export function detectContactLink(text: string): ContactLink | null {
  const waMe = text.match(/wa\.me\/(\d{7,15})/i);
  if (waMe) return { channel: "whatsapp", value: waMe[1] };

  const waApi = text.match(/api\.whatsapp\.com\/send\/?\?[^\s"']*phone=(\d{7,15})/i);
  if (waApi) return { channel: "whatsapp", value: waApi[1] };

  // Excluye rutas que no son un usuario/canal real (joinchat = invite link privado,
  // share/s = utilidades del propio sitio de Telegram).
  const tMe = text.match(/t\.me\/([a-zA-Z0-9_]{4,32})/i);
  if (tMe && !["joinchat", "share", "s"].includes(tMe[1].toLowerCase())) {
    return { channel: "telegram", value: tMe[1] };
  }

  return null;
}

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

      const searchableText = [item.link, snippet, ...Object.values(meta)].filter(Boolean).join(" ");
      const contactLink = detectContactLink(searchableText);

      leads.push({
        nombre,
        industria,
        ciudad,
        web,
        telefono,
        notas: snippet.slice(0, 300),
        source: "google",
        source_url: item.link,
        contact_link: contactLink,
      });
    }
  }

  return { source: "google", leads };
}
