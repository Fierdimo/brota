import "dotenv/config";

export const config = {
  apiKey: process.env.MOONSHOT_API_KEY,
  model: process.env.LEADGEN_MODEL || "moonshot-v1-8k",
  baseURL: process.env.MOONSHOT_BASE_URL || "https://api.moonshot.ai/v1",
  port: Number(process.env.PORT) || 3000,
  // País activo del selector. El precio siempre es USD; el país cambia
  // fuente de leads, ciudades, ejemplos y nota legal. Ver countries.js.
  country: (process.env.COUNTRY || "CO").toUpperCase(),
  moneda: "USD",
  // Google Places API (New) — fuente de leads del producto. Ver sourcing.js.
  googlePlacesKey: process.env.GOOGLE_PLACES_API_KEY,
  // Marca y enlace al demo (a donde el bot de ventas manda al prospecto).
  brand: process.env.BRAND || "Brota",
  demoUrl: process.env.DEMO_URL || "http://localhost:3000/login",
  despacho: {
    nombre: process.env.DESPACHO_NOMBRE || "Tu Despacho Contable",
    ciudad: process.env.DESPACHO_CIUDAD || "Bogotá",
    propuesta:
      process.env.DESPACHO_PROPUESTA ||
      "Contabilidad, nómina y cumplimiento fiscal para PyMEs, con reportes mensuales claros.",
    remitente: process.env.DESPACHO_REMITENTE || "El equipo",
  },
  whatsapp: {
    // WhatsApp Cloud API (oficial de Meta). Ver README → sección WhatsApp.
    token: process.env.WHATSAPP_TOKEN,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || "leadgen-verify",
    apiVersion: process.env.WHATSAPP_API_VERSION || "v21.0",
  },
  telegram: {
    // Telegram Bot API. Crea un bot con @BotFather y obtén el token.
    token: process.env.TELEGRAM_BOT_TOKEN,
    verifyToken: process.env.TELEGRAM_VERIFY_TOKEN || "leadgen-verify",
  },
  // URL pública del servidor (ngrok, dominio real, etc.)
  // Se usa para auto-configurar el webhook de Telegram al iniciar.
  webhookUrl: process.env.WEBHOOK_URL,
  supabase: {
    url: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  },
  // Email del dueño del sistema. Se usa para auto-crear la cuenta si no existe.
  ownerEmail: process.env.OWNER_EMAIL || "admin@brota.com",
  // IDs opcionales para forzar un usuario/área específico
  userId: process.env.USER_ID,
  areaId: process.env.AREA_ID,
  // WhatsApp del vendedor para rutas alternas (proyectos custom, consultoría)
  vendorWhatsApp: process.env.VENDOR_WHATSAPP || "",
  websiteUrl: process.env.WEBSITE_URL || "https://brota.ai",
};

export function whatsappEnabled() {
  return Boolean(config.whatsapp.token && config.whatsapp.phoneNumberId);
}

export function telegramEnabled() {
  return Boolean(config.telegram.token);
}

export function supabaseEnabled() {
  return Boolean(config.supabase.url && config.supabase.serviceKey);
}

export function assertApiKey() {
  if (!config.apiKey) {
    throw new Error(
      "Falta MOONSHOT_API_KEY. Copia .env.example a .env y pon tu clave (https://platform.moonshot.cn/console/api-keys).",
    );
  }
}
