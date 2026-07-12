// Conector de sourcing: descubre negocios reales con la Google Places API (New).
// Convierte al agente de "analizador" en "generador": tú das giro + ciudad y
// devuelve una lista de PyMEs lista para calificar. Global → sirve para
// Colombia, México y cualquier país (usa el regionCode del país activo).
import { config } from "./config.js";
import { getCountry } from "./countries.js";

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

export function placesEnabled() {
  return Boolean(config.googlePlacesKey);
}

function toLead(place, ciudad) {
  const nombre = place.displayName?.text || "Negocio sin nombre";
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
    nombre,
    industria,
    ciudad,
    web: place.websiteUri || "",
    telefono: tel,
    notas,
  };
}

/**
 * Busca negocios reales por giro + ciudad.
 * @param {{giro:string, ciudad:string, limit?:number}} params
 * @returns {Promise<Array>} leads normalizados (mismo shape que usa el agente)
 */
export async function sourceLeads({ giro, ciudad, limit = 15 } = {}) {
  if (!config.googlePlacesKey) {
    throw new Error(
      "Falta GOOGLE_PLACES_API_KEY en .env. Créala en https://console.cloud.google.com/ y habilita 'Places API (New)'.",
    );
  }
  if (!giro || !ciudad) {
    throw new Error(
      "Indica 'giro' y 'ciudad'. Ej: { giro: 'restaurantes', ciudad: 'Bogotá' }",
    );
  }

  const pais = getCountry(config.country);
  const leads = [];
  let pageToken;

  for (let page = 0; page < 3 && leads.length < limit; page++) {
    const body = {
      textQuery: `${giro} en ${ciudad}`,
      languageCode: "es",
      regionCode: pais.codigo.toLowerCase(),
      ...(pageToken ? { pageToken } : {}),
    };
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": config.googlePlacesKey,
        "X-Goog-FieldMask": FIELDS,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Places API falló (${res.status}): ${detail}`);
    }
    const data = await res.json();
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
