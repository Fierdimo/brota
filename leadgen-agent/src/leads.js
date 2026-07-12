// CRUD de leads en Supabase para el leadgen-agent.
// Auto-provisiona usuario + área del dueño si no existen.
import { getSupabase } from "./store.js";
import { config } from "./config.js";
import { getCountry } from "./countries.js";

// Re-exportar sampleLeads para el dashboard y CLI
export const sampleLeads = getCountry(config.country).sampleLeads;

let _defaults = null;

/**
 * Busca o crea la cuenta del owner en Supabase.
 * 1. Busca en accounts por OWNER_EMAIL
 * 2. Si no existe → crea auth user → crea account → crea área por defecto
 * 3. Cachea el resultado para no repetir
 */
async function resolveDefaults(sb, userId, areaId) {
  if (userId && areaId) return { userId, areaId };
  if (_defaults) return _defaults;

  let uid = userId;
  let aid = areaId;

  // Buscar cuenta del owner por email
  if (!uid) {
    const { data: account } = await sb
      .from("accounts")
      .select("id")
      .eq("email", config.ownerEmail)
      .single();

    if (account) {
      uid = account.id;
    } else {
      // No existe → crear auth user + account
      console.log(`Creando cuenta de owner: ${config.ownerEmail}`);
      const { data: authUser, error: authErr } = await sb.auth.admin.createUser({
        email: config.ownerEmail,
        email_confirm: true,
        password: crypto.randomUUID(), // contraseña aleatoria (no se usa, login es magic link)
      });

      if (authErr || !authUser?.user) {
        console.error("Error creando auth user:", authErr?.message);
        return { userId: null, areaId: null };
      }

      uid = authUser.user.id;

      // Crear account (el trigger handle_new_user puede ya haberlo creado)
      const { error: accountErr } = await sb
        .from("accounts")
        .upsert(
          { id: uid, email: config.ownerEmail, plan: "enterprise", status: "active", usage_limit: 999999 },
          { onConflict: "id", ignoreDuplicates: true },
        );

      if (accountErr) {
        console.error("Error creando account:", accountErr.message);
      }
    }
  }

  // Buscar área del owner
  if (!aid && uid) {
    const { data: areas } = await sb
      .from("areas")
      .select("id")
      .eq("user_id", uid)
      .limit(1);

    aid = areas?.[0]?.id;

    // Si no hay área, crear una por defecto
    if (!aid) {
      const { data: newArea } = await sb
        .from("areas")
        .insert({
          user_id: uid,
          business_type: "general",
          business_name: "Leads del Bot",
          city: "",
          description: "Leads generados automáticamente por el bot conversacional",
          objective: "captar_clientes",
        })
        .select("id")
        .single();
      aid = newArea?.id;
    }
  }

  if (uid && aid) {
    _defaults = { userId: uid, areaId: aid };
    console.log(`Owner resuelto: ${config.ownerEmail} → ${uid}`);
  }

  return _defaults || { userId: null, areaId: null };
}

/**
 * Crea un lead en Supabase desde una conversación del bot.
 */
export async function createLeadFromChat({
  userId,
  areaId,
  nombre,
  industria,
  ciudad,
  telefono,
  web,
  notas,
  source,
  channelId,
}) {
  const sb = getSupabase();
  if (!sb) return null;

  const resolved = await resolveDefaults(sb, userId, areaId);
  if (!resolved.userId || !resolved.areaId) {
    console.error("No se pudo resolver usuario/área. Verifica SUPABASE_URL y OWNER_EMAIL.");
    return null;
  }

  // Evitar duplicados
  const { data: existing } = await sb
    .from("leads")
    .select("id")
    .eq("area_id", resolved.areaId)
    .eq("nombre", nombre)
    .single();

  if (existing) {
    await sb
      .from("leads")
      .update({ notas: notas || undefined, updated_at: new Date().toISOString() })
      .eq("id", existing.id);
    return { id: existing.id, updated: true };
  }

  const lead = {
    user_id: resolved.userId,
    area_id: resolved.areaId,
    nombre,
    industria: industria || null,
    ciudad: ciudad || null,
    telefono: telefono || channelId || null,
    web: web || null,
    notas: notas || null,
    fit_score: 70,
    fit_label: "tibio",
    pipeline_state: "nuevo",
    source: `chat-${source}`,
    source_url: null,
    delivered_to: [],
  };

  const { data, error } = await sb
    .from("leads")
    .insert(lead)
    .select()
    .single();

  if (error) {
    console.error("Error creando lead:", error.message);
    return null;
  }

  return data;
}
