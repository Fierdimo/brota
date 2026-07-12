const ENDPOINT = "https://places.googleapis.com/v1/places:searchText";

const FIELDS = [
  "places.displayName",
  "places.formattedAddress",
  "places.websiteUri",
  "places.nationalPhoneNumber",
  "places.primaryTypeDisplayName",
  "places.types",
  "places.rating",
  "places.userRatingCount",
  "places.businessStatus",
  "nextPageToken",
].join(",");

type Place = {
  displayName?: { text?: string };
  primaryTypeDisplayName?: { text?: string };
  types?: string[];
  websiteUri?: string;
  nationalPhoneNumber?: string;
  rating?: number;
  userRatingCount?: number;
  formattedAddress?: string;
  businessStatus?: string;
};

export async function extractFromPlaces(
  queries: string[],
  ciudad: string,
  limit = 15,
): Promise<{ source: string; leads: import("./types").Lead[] }> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) return { source: "places", leads: [] };

  const region = (process.env.COUNTRY || "CO").toLowerCase();
  const seen = new Set<string>();
  const leads: import("./types").Lead[] = [];

  for (const query of queries) {
    if (leads.length >= limit) break;
    let pageToken: string | undefined;
    for (let page = 0; page < 2 && leads.length < limit; page++) {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask": FIELDS,
        },
        body: JSON.stringify({
          textQuery: `${query} en ${ciudad}`,
          languageCode: "es",
          regionCode: region,
          ...(pageToken ? { pageToken } : {}),
        }),
      });
      if (!res.ok) break;
      const data = (await res.json()) as { places?: Place[]; nextPageToken?: string };
      for (const place of data.places || []) {
        if (place.businessStatus && place.businessStatus !== "OPERATIONAL") continue;
        const nombre = place.displayName?.text || "";
        if (!nombre || seen.has(nombre)) continue;
        seen.add(nombre);
        const industria =
          place.primaryTypeDisplayName?.text ||
          (place.types?.[0] || "").replace(/_/g, " ");
        const tel = place.nationalPhoneNumber || "";
        const rating = place.rating != null ? `${place.rating}★` : "sin reseñas";
        const count = place.userRatingCount ?? 0;
        leads.push({
          nombre,
          industria,
          ciudad,
          web: place.websiteUri || "",
          telefono: tel,
          notas: `${industria} · ${rating} (${count} reseñas)${tel ? ` · Tel: ${tel}` : ""} · ${place.formattedAddress || ""}`,
          source: "places",
        });
        if (leads.length >= limit) break;
      }
      pageToken = data.nextPageToken;
      if (!pageToken) break;
    }
  }
  return { source: "places", leads };
}
