// Descubre negocios reales con Google Places API (New). Portado de leadgen-agent.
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

export type Lead = {
  nombre: string;
  industria: string;
  ciudad: string;
  web: string;
  telefono: string;
  notas: string;
};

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

function toLead(place: Place, ciudad: string): Lead {
  const industria =
    place.primaryTypeDisplayName?.text ||
    (place.types?.[0] || "").replace(/_/g, " ");
  const tel = place.nationalPhoneNumber || "";
  const rating = place.rating != null ? `${place.rating}★` : "sin reseñas";
  const count = place.userRatingCount ?? 0;
  const notas = [
    industria && `Giro: ${industria}`,
    `${rating} (${count} reseñas)`,
    tel && `Tel: ${tel}`,
    place.formattedAddress,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    nombre: place.displayName?.text || "Negocio sin nombre",
    industria,
    ciudad,
    web: place.websiteUri || "",
    telefono: tel,
    notas,
  };
}

export async function sourceLeads({
  giro,
  ciudad,
  limit = 10,
}: {
  giro: string;
  ciudad: string;
  limit?: number;
}): Promise<Lead[]> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new Error("Falta GOOGLE_PLACES_API_KEY.");
  if (!giro || !ciudad) throw new Error("Indica giro y ciudad.");

  const region = (process.env.COUNTRY || "CO").toLowerCase();
  const leads: Lead[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 3 && leads.length < limit; page++) {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": FIELDS,
      },
      body: JSON.stringify({
        textQuery: `${giro} en ${ciudad}`,
        languageCode: "es",
        regionCode: region,
        ...(pageToken ? { pageToken } : {}),
      }),
    });
    if (!res.ok) {
      throw new Error(`Places API falló (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as { places?: Place[]; nextPageToken?: string };
    for (const place of data.places || []) {
      if (place.businessStatus && place.businessStatus !== "OPERATIONAL") continue;
      leads.push(toLead(place, ciudad));
      if (leads.length >= limit) break;
    }
    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }

  return leads;
}
