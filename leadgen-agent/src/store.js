// Persistencia compartida de conversaciones.
// Primario: Supabase (persiste entre reinicios y procesos).
// Fallback: memoria en proceso (sobrevive entre turnos aunque Supabase falle,
// p. ej. si faltan GRANTs/RLS en las tablas). Usado por whatsapp.js y telegram.js.
import { config, supabaseEnabled } from "./config.js";

let _supabase = null;
let _persistWarned = false;

const MAX_TURNS = 20;

// Fallback en memoria: `${channel}:${channelId}` -> [{ role, content }]
const _memory = new Map();
// Fallback de memoria estructurada: `${channel}:${channelId}` -> { giro, ciudad, ... }
const _structMemory = new Map();

function key(channel, channelId) {
  return `${channel}:${channelId}`;
}

// Loguea el fallo de persistencia UNA vez (no en cada mensaje) para no ruidear.
function warnPersist(op, err) {
  if (_persistWarned) return;
  _persistWarned = true;
  console.error(
    `⚠️  Persistencia Supabase falló (${op}): ${err?.message || err}\n` +
      `   Se usa memoria en proceso como fallback (se pierde al reiniciar).\n` +
      `   Revisa GRANTs/RLS de las tablas 'conversations' y 'messages' para service_role.`,
  );
}

export function getSupabase() {
  return _supabase;
}

export async function initSupabase() {
  if (!supabaseEnabled()) return null;
  try {
    const { createClient } = await import("@supabase/supabase-js");
    _supabase = createClient(config.supabase.url, config.supabase.serviceKey);

    // Probar acceso real a la tabla: tener credenciales no garantiza permisos.
    const { error } = await _supabase
      .from("conversations")
      .select("id", { head: true, count: "exact" })
      .limit(1);
    if (error) {
      console.error(
        `⚠️  Supabase conecta pero NO puede leer 'conversations': ${error.message}\n` +
          `   Corre en el SQL editor:\n` +
          `   GRANT SELECT, INSERT, UPDATE ON public.conversations, public.messages TO service_role;\n` +
          `   Mientras tanto el bot usa memoria en proceso (sin persistencia).`,
      );
      _persistWarned = true;
    }
    return _supabase;
  } catch (err) {
    console.error("Supabase init error:", err.message);
    return null;
  }
}

/**
 * Carga el historial de mensajes + memoria estructurada de una conversación.
 * Devuelve { history: [...], memory: { giro, ciudad, ... } }
 */
export async function getConversation(channel, channelId) {
  const k = key(channel, channelId);
  const defaultMemory = { giro: null, ciudad: null, nombre_negocio: null, web: null, stage: "greeting" };

  const sb = getSupabase();
  if (sb) {
    try {
      const { data: conv, error: cErr } = await sb
        .from("conversations")
        .select("id, memory")
        .eq("channel", channel)
        .eq("channel_id", channelId)
        .maybeSingle();
      if (cErr) throw cErr;

      if (conv) {
        const { data: msgs, error: mErr } = await sb
          .from("messages")
          .select("role, content")
          .eq("conversation_id", conv.id)
          .order("created_at", { ascending: true })
          .limit(MAX_TURNS);
        if (mErr) throw mErr;
        if (msgs && msgs.length > 0) {
          return {
            history: msgs,
            memory: { ...defaultMemory, ...(conv.memory || {}) },
          };
        }
      }
    } catch (err) {
      warnPersist("leer conversación", err);
    }
  }

  return {
    history: (_memory.get(k) || []).slice(-MAX_TURNS),
    memory: { ...defaultMemory, ...(_structMemory.get(k) || {}) },
  };
}

/**
 * Guarda un mensaje y actualiza la memoria estructurada.
 * @param {string} channel
 * @param {string} channelId
 * @param {string} role - 'user' | 'assistant'
 * @param {string} content
 * @param {object} memory - { giro, ciudad, nombre_negocio, web, stage }
 */
export async function saveMessage(channel, channelId, role, content, memory = null) {
  // Siempre guarda en memoria primero
  const k = key(channel, channelId);
  const arr = _memory.get(k) || [];
  arr.push({ role, content });
  _memory.set(k, arr.slice(-MAX_TURNS));

  if (memory) {
    _structMemory.set(k, memory);
  }

  const sb = getSupabase();
  if (!sb) return;

  try {
    // Upsert conversation con memoria
    const updateFields = { updated_at: new Date().toISOString() };
    if (memory) {
      updateFields.memory = memory;
    }

    const { data: conv, error: cErr } = await sb
      .from("conversations")
      .upsert(
        { channel, channel_id: channelId, ...updateFields },
        { onConflict: "channel,channel_id", ignoreDuplicates: false },
      )
      .select("id")
      .single();
    if (cErr) throw cErr;
    if (!conv) return;

    const { error: iErr } = await sb.from("messages").insert({
      conversation_id: conv.id,
      role,
      content,
    });
    if (iErr) throw iErr;
  } catch (err) {
    warnPersist("guardar mensaje", err);
  }
}
