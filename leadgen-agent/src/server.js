import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { appendFile } from "node:fs/promises";
import { analyzeLead, analyzeLeads } from "./agent.js";
import { sampleLeads } from "./leads.js";
import { config, whatsappEnabled, telegramEnabled } from "./config.js";
import { verifyWebhook, handleIncoming } from "./whatsapp.js";
import { verifyWebhook as verifyTelegram, handleIncoming as handleTelegram, setWebhook as setTelegramWebhook } from "./telegram.js";
import { initSupabase } from "./store.js";
import { getCountry, listCountries } from "./countries.js";
import { sourceLeads, placesEnabled } from "./sourcing.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = Fastify({ logger: true });

await app.register(fastifyStatic, {
  root: join(__dirname, "..", "public"),
});

// CORS abierto para las rutas /api (la landing puede vivir en otro dominio).
app.addHook("onRequest", async (request, reply) => {
  reply.header("access-control-allow-origin", "*");
  reply.header("access-control-allow-headers", "content-type");
  reply.header("access-control-allow-methods", "GET,POST,OPTIONS");
});
app.options("/*", async (_request, reply) => reply.code(204).send());

// Captura de leads desde la landing. Guarda en leads-capturados.jsonl.
app.post("/api/lead", async (request, reply) => {
  const { nombre, contacto } = request.body || {};
  if (!nombre || !contacto) {
    reply.code(400);
    return { error: "Faltan 'nombre' y 'contacto'." };
  }
  const row = JSON.stringify({
    ...request.body,
    recibido: new Date().toISOString(),
  });
  await appendFile(join(__dirname, "..", "leads-capturados.jsonl"), row + "\n");
  return { ok: true };
});

// Info del despacho + leads de ejemplo (para prellenar el dashboard).
app.get("/api/config", async () => {
  const pais = getCountry(config.country);
  return {
    despacho: config.despacho,
    model: config.model,
    moneda: config.moneda,
    pais: { codigo: pais.codigo, nombre: pais.nombre, fuenteLeads: pais.fuenteLeads },
    paisesDisponibles: listCountries(),
    sourcingActivo: placesEnabled(),
    sampleLeads,
  };
});

// Descubre negocios reales con Google Places. Body: { giro, ciudad, limit? }
app.post("/api/source", async (request, reply) => {
  try {
    const leads = await sourceLeads(request.body || {});
    return { leads };
  } catch (err) {
    reply.code(400);
    return { error: err.message };
  }
});

// Descubre + califica en un paso. Body: { giro, ciudad, limit? }
app.post("/api/source-and-analyze", async (request, reply) => {
  try {
    const leads = await sourceLeads(request.body || {});
    if (leads.length === 0) return { results: [] };
    return { results: await analyzeLeads(leads) };
  } catch (err) {
    reply.code(400);
    return { error: err.message };
  }
});

// Analiza un solo lead. Body: { nombre, industria?, empleados?, ciudad?, web?, notas? }
app.post("/api/analyze", async (request, reply) => {
  try {
    const result = await analyzeLead(request.body);
    return result;
  } catch (err) {
    reply.code(400);
    return { error: err.message };
  }
});

// Analiza varios leads. Body: { leads: [...] }
app.post("/api/analyze-batch", async (request, reply) => {
  try {
    const leads = request.body?.leads;
    if (!Array.isArray(leads) || leads.length === 0) {
      reply.code(400);
      return { error: "Envía { leads: [...] } con al menos un lead." };
    }
    return { results: await analyzeLeads(leads) };
  } catch (err) {
    reply.code(400);
    return { error: err.message };
  }
});

// --- WhatsApp Cloud API ---

// Verificación del webhook (Meta hace un GET al configurarlo).
app.get("/webhook/whatsapp", async (request, reply) => {
  const { ok, challenge } = verifyWebhook(request.query);
  if (ok) {
    reply.type("text/plain");
    return challenge;
  }
  reply.code(403);
  return "Verificación fallida";
});

// Recepción de mensajes. Respondemos 200 de inmediato y procesamos en segundo
// plano (WhatsApp reintenta si tardamos; el agente tarda unos segundos).
app.post("/webhook/whatsapp", async (request, reply) => {
  reply.code(200).send("EVENT_RECEIVED");
  handleIncoming(request.body).catch((err) =>
    app.log.error("WhatsApp incoming: " + err.message),
  );
});

// --- Telegram Bot API ---

// Recepción de mensajes de Telegram.
app.post("/webhook/telegram", async (request, reply) => {
  const { ok } = verifyTelegram(request.headers);
  if (!ok) {
    reply.code(403);
    return "Verificación fallida";
  }
  reply.code(200).send("OK");
  handleTelegram(request.body).catch((err) =>
    app.log.error("Telegram incoming: " + err.message),
  );
});

try {
  await app.listen({ port: config.port, host: "0.0.0.0" });
  console.log(`\n🤖 LeadGen Agent en http://localhost:${config.port}`);
  console.log(
    placesEnabled()
      ? `🔎 Sourcing (Places): ACTIVO`
      : `🔎 Sourcing (Places): inactivo (falta GOOGLE_PLACES_API_KEY en .env)`,
  );
  console.log(
    whatsappEnabled()
      ? `📱 WhatsApp: ACTIVO · webhook /webhook/whatsapp`
      : `📱 WhatsApp: inactivo (faltan WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID en .env)`,
  );
  console.log(
    telegramEnabled()
      ? `✈️  Telegram: ACTIVO · webhook /webhook/telegram`
      : `✈️  Telegram: inactivo (falta TELEGRAM_BOT_TOKEN en .env)`,
  );

  // Inicializar Supabase para persistencia de conversaciones
  const sb = await initSupabase();
  console.log(
    sb
      ? `💾 Supabase: ACTIVO (conversaciones persistidas)`
      : `💾 Supabase: inactivo (sin persistencia, historial in-memory)`,
  );

  // Auto-configurar webhook de Telegram si hay token y WEBHOOK_URL
  if (telegramEnabled() && config.webhookUrl) {
    const webhookFull = `${config.webhookUrl}/webhook/telegram`;
    try {
      const result = await setTelegramWebhook(webhookFull);
      console.log(
        result.ok
          ? `🔗 Telegram webhook configurado: ${webhookFull}`
          : `⚠️  Telegram webhook falló: ${JSON.stringify(result)}`,
      );
    } catch (e) {
      console.error(`⚠️  Telegram webhook error: ${e.message}`);
    }
  }

  console.log();
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
