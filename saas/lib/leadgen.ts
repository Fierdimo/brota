import { getAdmin } from "@/lib/admin";
import type { ExtractionStrategy } from "@/lib/ai/strategy";
import type { Agent } from "@/lib/agents";

/**
 * Config operativa de un agente LeadGen, guardada en `agents.config`.
 *
 * Esto vivía en la tabla `areas`, que mezclaba dos cosas distintas: la
 * identidad del negocio (nombre, rubro, ciudad) y los parámetros de captación
 * (umbral de fit, estrategia de extracción, a dónde entregar los leads). La
 * identidad se fue a `businesses`, donde vale para todos los agentes; lo de acá
 * es lo único que era realmente de la campaña.
 *
 * Que sea `config` y no columnas propias es a propósito: cada tipo de agente
 * tiene parámetros distintos y no hay razón para que la tabla `agents` cargue
 * con la unión de todos.
 *
 * Ojo: `objective` es de la CAMPAÑA, no del negocio. Dos agentes LeadGen del
 * mismo negocio pueden buscar cosas distintas — uno agendar citas y otro
 * vender la promo del fin de semana.
 */

export type LeadGenObjective = "captar_clientes" | "agendar_citas" | "cotizar" | "vender";

export type LeadGenConfig = {
  objective: LeadGenObjective;
  /** Score mínimo (0-100) para considerar que un lead sirve. */
  fit_threshold: number;
  extraction_strategy: ExtractionStrategy | null;
  webhook_url: string | null;
  webhook_active: boolean;
  whatsapp_active: boolean;
  telegram_active: boolean;
  telegram_chat_id: string | null;
  /** Plantilla aprobada de Meta, obligatoria para escribirle primero a alguien. */
  whatsapp_template_name: string | null;
  whatsapp_template_lang: string;
};

export const DEFAULT_LEADGEN_CONFIG: LeadGenConfig = {
  objective: "captar_clientes",
  fit_threshold: 70,
  extraction_strategy: null,
  webhook_url: null,
  webhook_active: false,
  whatsapp_active: false,
  telegram_active: false,
  telegram_chat_id: null,
  whatsapp_template_name: null,
  whatsapp_template_lang: "es",
};

/** Lee la config con defaults. Nunca devuelve undefined en un campo. */
export function leadgenConfig(agent: Pick<Agent, "config">): LeadGenConfig {
  const c = (agent.config ?? {}) as Partial<LeadGenConfig>;
  return {
    objective: c.objective ?? DEFAULT_LEADGEN_CONFIG.objective,
    fit_threshold:
      typeof c.fit_threshold === "number" ? c.fit_threshold : DEFAULT_LEADGEN_CONFIG.fit_threshold,
    extraction_strategy: c.extraction_strategy ?? null,
    webhook_url: c.webhook_url ?? null,
    webhook_active: c.webhook_active ?? false,
    whatsapp_active: c.whatsapp_active ?? false,
    telegram_active: c.telegram_active ?? false,
    telegram_chat_id: c.telegram_chat_id ?? null,
    whatsapp_template_name: c.whatsapp_template_name ?? null,
    whatsapp_template_lang: c.whatsapp_template_lang ?? "es",
  };
}

/**
 * Guarda la estrategia de extracción dentro de `agents.config`.
 *
 * Lee y reescribe el objeto entero porque `config` es un JSONB: un update
 * parcial lo pisaría completo y se llevaría puesto el resto de la config.
 */
export async function saveExtractionStrategy(
  agentId: string,
  userId: string,
  strategy: ExtractionStrategy
): Promise<void> {
  const { data: agent } = await getAdmin()
    .from("agents")
    .select("config")
    .eq("id", agentId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!agent) throw new Error("Agente no encontrado");

  await getAdmin()
    .from("agents")
    .update({
      config: { ...(agent.config ?? {}), extraction_strategy: strategy },
      updated_at: new Date().toISOString(),
    })
    .eq("id", agentId)
    .eq("user_id", userId);
}
