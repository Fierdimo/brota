// Un link de contacto que el propio negocio publicó (wa.me/, api.whatsapp.com/send,
// t.me/) es una señal mucho más defendible que un teléfono sacado de un directorio: el
// negocio mismo eligió exponer ese canal para que le escriban por ahí. Se guarda aparte
// de `telefono` (que sigue siendo el dato scrapeado de Places/CSE) en vez de sobrecargar
// ese campo — son dos calidades de dato distintas.
export type ContactLink = { channel: "whatsapp" | "telegram"; value: string };

export type Lead = {
  nombre: string;
  industria: string;
  ciudad: string;
  web: string;
  telefono: string;
  notas: string;
  source: string;
  source_url?: string;
  contact_link?: ContactLink | null;
};

export type ExtractorResult = {
  source: string;
  leads: Lead[];
};
