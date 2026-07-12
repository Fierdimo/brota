// Configuración por país (selector). El precio SIEMPRE es USD; el país solo
// cambia: fuente de leads, ciudades, ejemplos y la nota legal.
// País activo: variable COUNTRY en .env (por defecto CO).

export const countries = {
  CO: {
    codigo: "CO",
    nombre: "Colombia",
    ciudadPrincipal: "Bogotá",
    ciudades: ["Bogotá", "Medellín", "Cali", "Barranquilla", "Bucaramanga"],
    fuenteLeads:
      "Google Places API (global) + RUES/Confecámaras + datos.gov.co para filtrar por CIIU",
    notaLegal:
      "Ley 1581 de 2012 (Habeas Data), vigilada por la SIC. Usa datos comerciales de empresas; para datos personales se requiere consentimiento.",
    sampleLeads: [
      {
        nombre: "Clínica Dental Sonríe",
        industria: "Consultorio dental",
        empleados: 6,
        ciudad: "Bogotá",
        web: "sonriedental.co",
        notas: "Facturan a pacientes y EPS. Un solo dueño que lleva las cuentas en Excel.",
      },
      {
        nombre: "Arepas El Paisa",
        industria: "Restaurante / comida",
        empleados: 4,
        ciudad: "Medellín",
        notas: "Negocio familiar, manejo de efectivo, sin contabilidad formal.",
      },
      {
        nombre: "Constructora Vértice",
        industria: "Construcción",
        empleados: 25,
        ciudad: "Cali",
        web: "vertice-obra.co",
        notas: "Proyectos con anticipos, subcontratistas y retención en la fuente.",
      },
      {
        nombre: "Boutique Luna",
        industria: "Ecommerce / retail de ropa",
        empleados: 3,
        ciudad: "Barranquilla",
        web: "boutiqueluna.co",
        notas: "Venden por Shopify e Instagram. Crecen rápido, sin conciliación de pagos.",
      },
      {
        nombre: "Estudio de Arquitectura Ordóñez",
        industria: "Servicios profesionales / arquitectura",
        empleados: 8,
        ciudad: "Bucaramanga",
        notas: "Facturan por honorarios, tienen empleados y freelancers. La temporada de renta los rebasa.",
      },
    ],
  },

  MX: {
    codigo: "MX",
    nombre: "México",
    ciudadPrincipal: "Ciudad de México",
    ciudades: ["Ciudad de México", "Guadalajara", "Monterrey", "Puebla", "Querétaro"],
    fuenteLeads: "DENUE (INEGI, gratis, incluye tamaño de empresa) + Google Places API",
    notaLegal:
      "LFPDPPP. Usa datos comerciales de negocios; para datos personales se requiere consentimiento.",
    sampleLeads: [
      {
        nombre: "Clínica Dental Sonríe",
        industria: "Consultorio dental",
        empleados: 6,
        ciudad: "Ciudad de México",
        web: "sonriedental.mx",
        notas: "Facturan a pacientes y aseguradoras. Un solo dueño que lleva las cuentas en Excel.",
      },
      {
        nombre: "Tacos El Güero",
        industria: "Restaurante / comida",
        empleados: 4,
        ciudad: "Guadalajara",
        notas: "Negocio familiar, manejo de efectivo, sin RFC del negocio formalizado.",
      },
      {
        nombre: "Constructora Vértice",
        industria: "Construcción",
        empleados: 25,
        ciudad: "Monterrey",
        web: "vertice-obra.com",
        notas: "Proyectos con anticipos, subcontratistas y retenciones de ISR/IVA.",
      },
    ],
  },
};

export function getCountry(code) {
  return countries[(code || "CO").toUpperCase()] || countries.CO;
}

export function listCountries() {
  return Object.values(countries).map((c) => ({ codigo: c.codigo, nombre: c.nombre }));
}
