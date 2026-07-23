import { getAdmin } from "@/lib/admin";

/**
 * El negocio del usuario. Uno solo, siempre.
 *
 * Reemplaza a `areas`, que mezclaba dos cosas distintas: la identidad del
 * negocio (nombre, rubro, ciudad) y la config operativa de LeadGen
 * (fit_threshold, webhooks, estrategia de extracción). Peor todavía, esa
 * identidad estaba duplicada: `areas` la tenía para LeadGen y `agents.config`
 * la repetía para cada agente de los otros tipos, así que cambiar el nombre del
 * negocio en un lado no lo cambiaba en el otro.
 *
 * Acá vive una sola vez. La config operativa se fue a `agents.config`, que es
 * donde corresponde ahora que cada agente es una campaña.
 */

export type Business = {
  id: string;
  user_id: string;
  name: string;
  business_type: string;
  city: string;
  description: string;
  website: string | null;
  tone: string;
  created_at: string;
  updated_at: string;
};

export type BusinessInput = {
  name: string;
  business_type: string;
  city?: string;
  description?: string;
  website?: string | null;
  tone?: string;
};

export async function getBusiness(userId: string): Promise<Business | null> {
  const { data } = await getAdmin()
    .from("businesses")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  return (data as Business) ?? null;
}

/**
 * Crea o actualiza el negocio del usuario.
 *
 * Va por `user_id` y no por `id` a propósito: `businesses` tiene
 * `unique(user_id)`, así que el usuario no puede tener dos aunque el cliente
 * mande el id equivocado. El upsert con `onConflict: "user_id"` deja que sea la
 * base la que garantice el invariante en vez de un `if` que se puede olvidar.
 */
export async function upsertBusiness(userId: string, input: BusinessInput): Promise<Business> {
  const { data, error } = await getAdmin()
    .from("businesses")
    .upsert(
      {
        user_id: userId,
        name: input.name.trim(),
        business_type: input.business_type.trim(),
        city: input.city?.trim() ?? "",
        description: input.description?.trim() ?? "",
        website: input.website?.trim() || null,
        tone: input.tone?.trim() || "profesional",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )
    .select()
    .single();

  if (error) throw error;
  return data as Business;
}

/** Lo mínimo para que un negocio sirva: sin esto los prompts salen genéricos. */
export function isBusinessComplete(b: Business | null): boolean {
  return !!b && b.name.trim().length > 0 && b.business_type.trim().length > 0;
}

/**
 * Variables de plantilla del negocio, para los `{{business_name}}` y compañía
 * de lib/prompts.ts. Antes salían de `agentConfigToVars(agent.config)`, que es
 * justamente la duplicación que este módulo elimina.
 */
export function businessToVars(b: Business | null): Record<string, string> {
  if (!b) return { business_name: "", business_type: "", city: "", tone: "profesional" };
  return {
    business_name: b.name,
    business_type: b.business_type,
    city: b.city,
    description: b.description,
    website: b.website ?? "",
    tone: b.tone,
  };
}

/**
 * Bloque de perfil para el prompt. Va antes del conocimiento del negocio y del
 * brief de la campaña: de lo general a lo específico, para que lo específico
 * pueda pisar.
 *
 * Devuelve "" si no hay negocio cargado, así el caller no tiene que chequear.
 */
export function buildBusinessProfileBlock(b: Business | null): string {
  if (!b) return "";

  const lines = [`Nombre: ${b.name}`, `Rubro: ${b.business_type}`];
  if (b.city) lines.push(`Ciudad: ${b.city}`);
  if (b.website) lines.push(`Web: ${b.website}`);
  if (b.description) lines.push(`Sobre el negocio: ${b.description}`);
  lines.push(`Tono de la marca: ${b.tone}`);

  return `PERFIL DEL NEGOCIO
${lines.join("\n")}`;
}
