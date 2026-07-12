export type Lead = {
  nombre: string;
  industria: string;
  ciudad: string;
  web: string;
  telefono: string;
  notas: string;
  source: string;
  source_url?: string;
};

export type ExtractorResult = {
  source: string;
  leads: Lead[];
};
