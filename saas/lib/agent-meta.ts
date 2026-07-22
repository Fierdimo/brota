import type { IconName } from "@/components/ui/Icon";

/**
 * Metadata de presentación de los tipos de agente.
 *
 * Estaba duplicada (con variantes distintas) en dashboard, agents, agents/[id]
 * y planes: cada copia tenía su propio emoji y su propio hex. Una sola fuente
 * evita que "Soporte" sea verde en una página y azul en la siguiente.
 *
 * `accent` apunta a una CSS var, no a un hex, para que el color se adapte solo
 * en dark mode.
 */

export type AgentType = "leadgen" | "support" | "content" | "research" | "invoice";
export type AgentStatus = "inactive" | "active" | "paused";

export type AgentMeta = {
  name: string;
  icon: IconName;
  accent: string;
  tint: string;
  description: string;
  /**
   * `false` = no se vende ni se puede crear todavía; se muestra como
   * "Próximamente". Ver AVAILABILITY_NOTES para el porqué de cada uno.
   */
  available: boolean;
};

/**
 * Por qué un tipo no está disponible. Queda escrito acá para que quien lo
 * reactive sepa qué falta, en vez de descubrirlo cuando un cliente se queja.
 */
export const AVAILABILITY_NOTES: Partial<Record<AgentType, string>> = {
  research:
    "Su prompt promete investigar tendencias y citar fuentes, pero no hay búsqueda web " +
    "ni tool use en lib/ai/llm.ts: el modelo inventaría las fuentes. Requiere una API de " +
    "búsqueda antes de volver a venderse.",
  invoice:
    "No hay tabla de facturas, generación de documentos ni recordatorios programados. " +
    "El prompt dice 'registá estados de pago' y no hay dónde registrarlos.",
};

export const AGENT_META: Record<AgentType, AgentMeta> = {
  leadgen: {
    name: "LeadGen",
    icon: "leadgen",
    accent: "var(--agent-leadgen)",
    tint: "var(--agent-leadgen-tint)",
    description: "Captación automatizada de clientes",
    available: true,
  },
  support: {
    name: "Soporte",
    icon: "support",
    accent: "var(--agent-support)",
    tint: "var(--agent-support-tint)",
    description: "Atención al cliente por WhatsApp y web",
    available: true,
  },
  content: {
    name: "Contenido",
    icon: "content",
    accent: "var(--agent-content)",
    tint: "var(--agent-content-tint)",
    description: "Generación de contenido para redes",
    available: true,
  },
  research: {
    name: "Research",
    icon: "research",
    accent: "var(--agent-research)",
    tint: "var(--agent-research-tint)",
    description: "Análisis de mercado y reportes",
    available: false,
  },
  invoice: {
    name: "Invoice & Pay",
    icon: "invoice",
    accent: "var(--agent-invoice)",
    tint: "var(--agent-invoice-tint)",
    description: "Facturación y cobros automatizados",
    available: false,
  },
};

export const AGENT_TYPES = Object.keys(AGENT_META) as AgentType[];

export function agentMeta(type: string): AgentMeta {
  return AGENT_META[type as AgentType] ?? {
    name: type,
    icon: "agents",
    accent: "var(--muted)",
    tint: "var(--surface-3)",
    description: "",
    available: false,
  };
}

/** Tipos que hoy se venden y se pueden crear. */
export const AVAILABLE_AGENT_TYPES = AGENT_TYPES.filter((t) => AGENT_META[t].available);

export function isAgentTypeAvailable(type: string): boolean {
  return AGENT_META[type as AgentType]?.available ?? false;
}

/* ── Capacidades por tipo de agente ──────────────────────────────────────── */

/**
 * Qué paneles tiene sentido mostrarle a cada tipo de agente.
 *
 * Antes el detalle mostraba los mismos once paneles para todos y el filtrado
 * por tipo vivía adentro de cada uno, a medias: un agente de Contenido —que
 * genera posts y videos— ofrecía conectar WhatsApp, sincronizar un CRM y
 * agendar citas en Google Calendar. Peor todavía, "activar sync CRM" no
 * mostraba nada que sincronizar, porque los checkboxes estaban gateados a
 * leadgen y support.
 *
 * Declararlo acá arriba, en vez de esconderlo dentro de cada panel, hace que
 * agregar un tipo de agente obligue a decidir qué necesita.
 */
export type AgentCapability =
  | "messaging"      // WhatsApp / Telegram / Web / Email
  | "crm"
  | "calendar"
  | "conversations"
  | "tickets"
  | "contentPieces"
  | "leadPipeline"   // el pipeline de leads que produce este agente
  | "chatTest";      // el chat de prueba: solo sirve si el agente conversa

/**
 * Cada entrada está atada a lo que el runtime realmente ejecuta, no a lo que
 * suena razonable:
 *
 * - `crm` → en `lib/runtime.ts`, el push de contactos corre solo si
 *   `type === "leadgen"`, y el de tickets solo cuando se crea un ticket (o sea,
 *   support). Para cualquier otro tipo, activar "sync CRM" no dispara nada.
 * - `calendar` → no está gateado por tipo, pero `extractCalendarState()` lee la
 *   conversación: sin conversación no hay nada de dónde sacar fecha ni motivo.
 * - `chatTest` → el chat de prueba recorre el mismo camino que producción, así
 *   que solo dice algo en agentes que conversan.
 */
const CAPABILITIES: Record<AgentType, AgentCapability[]> = {
  // Extrae negocios y arma pipeline, y contacta al prospecto por WhatsApp para guiarlo
  // hacia contratar (ver lib/leadgen-outreach.ts) — a diferencia de support, no es él
  // quien recibe mensajes espontáneos: la conversación siempre la abre el agente.
  leadgen: ["crm", "leadPipeline", "messaging", "conversations"],

  // El único que hace el recorrido completo: conversa, escala a ticket y agenda.
  support: ["messaging", "crm", "calendar", "conversations", "tickets", "chatTest"],

  // Produce piezas por el wizard (libreto → plataformas → video). No conversa
  // con clientes, no tiene contactos que sincronizar ni citas que agendar.
  content: ["contentPieces"],

  // Entrega reportes; tampoco conversa.
  research: [],

  // Manda recordatorios de cobro y responde sobre facturas. Sin CRM: el runtime
  // no sincroniza nada para este tipo.
  invoice: ["messaging", "calendar", "conversations", "chatTest"],
};

export function agentCan(type: AgentType, cap: AgentCapability): boolean {
  return (CAPABILITIES[type] ?? []).includes(cap);
}

/* ── Permisos de la API pública ──────────────────────────────────────────── */

/**
 * Qué puede hacer una clave de API, según el tipo de agente.
 *
 * Los dos permisos originales (`send_message` / `read_conversations`) asumen que
 * todo agente conversa. Para uno de Contenido eso no significa nada: su trabajo
 * es generar libretos y piezas, no responder mensajes. La UI ofrecía igual esos
 * dos toggles y un `curl` que posteaba `{"message": "Hola"}`.
 */
export type ApiPermission =
  | "send_message"
  | "read_conversations"
  | "generate_content"
  | "read_content";

export const API_PERMISSION_LABEL: Record<ApiPermission, { label: string; hint: string }> = {
  send_message: { label: "Enviar mensajes", hint: "Mandarle un mensaje al agente y recibir su respuesta" },
  read_conversations: { label: "Leer conversaciones", hint: "Consultar el historial de una conversación" },
  generate_content: { label: "Generar contenido", hint: "Crear libretos y piezas para tus plataformas" },
  read_content: { label: "Leer contenido", hint: "Listar los libretos y piezas ya generados" },
};

/**
 * Se deriva de qué endpoint sirve a cada tipo, no de la capacidad "conversa":
 *
 * - `send_message` → POST /api/v1/agent, que corre `runAgent` y devuelve su
 *   salida. Sirve para cualquier tipo salvo Contenido, donde una respuesta de
 *   chat no es lo que se busca (para eso está `generate_content`).
 * - `read_conversations` → GET /api/v1/agent, que lee historial persistido:
 *   solo tiene sentido donde hay conversaciones.
 * - `generate_content` / `read_content` → /api/v1/content.
 */
export function apiPermissionsFor(type: AgentType): ApiPermission[] {
  const perms: ApiPermission[] = [];
  if (agentCan(type, "contentPieces")) {
    perms.push("generate_content", "read_content");
  } else {
    perms.push("send_message");
    if (agentCan(type, "conversations")) perms.push("read_conversations");
  }
  return perms;
}

export const STATUS_META: Record<AgentStatus, { label: string; dot: string; badge: string }> = {
  active: { label: "Activo", dot: "dot-active", badge: "badge-success" },
  paused: { label: "Pausado", dot: "dot-paused", badge: "badge-warn" },
  inactive: { label: "Inactivo", dot: "dot-inactive", badge: "badge" },
};

/** Umbrales de consumo: por encima de 90% es rojo, de 75% ámbar. */
export function usageTone(percentage: number): "" | "is-warn" | "is-danger" {
  if (percentage >= 90) return "is-danger";
  if (percentage >= 75) return "is-warn";
  return "";
}

/** "hace 5 min" / "hace 3 h" / "hace 2 d" — más legible que un timestamp crudo. */
export function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "recién";
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `hace ${days} d`;
  return new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short" });
}
