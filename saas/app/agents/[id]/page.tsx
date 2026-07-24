"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import {
  Card, CardHeader, CardBody, Button, ButtonLink, Badge, Banner, Progress,
  IconBox, Icon, Tabs, StatusDot, PageSkeleton, EmptyState, Drawer,
} from "@/components/ui";
import { agentMeta, usageTone, agentCan } from "@/lib/agent-meta";
import type { Agent, UsageStats, CreditBalance } from "./types";

import { SupportConfig, ContentConfig, LeadGenConfig } from "./sections/ConfigForms";
import { PromptTab } from "./sections/PromptTab";
import { KnowledgeDocs } from "@/components/KnowledgeDocs";
import { TicketsTab } from "./sections/TicketsTab";
import { ContentPiecesTab } from "./sections/ContentPieces";
import { LeadsPipelineTab } from "./sections/LeadsPipelineTab";
import { ConversationsTab } from "./sections/ConversationsTab";
import { TestTab } from "./sections/TestTab";
import { APITab } from "./sections/APITab";
import { CrmTab } from "./sections/CrmTab";
import { CalendarTab } from "./sections/CalendarTab";
import { ChannelsTab } from "./sections/ChannelsTab";
import Link from "next/link";

/**
 * Detalle de agente, en cuatro secciones.
 *
 * Antes eran once tabs planas en una sola barra (Configuración, Prompt IA,
 * Documentos, Canales, CRM, Calendario, API, Probar, Conversaciones, Tickets,
 * Contenido). Once destinos sin agrupar no se recuerdan: cada vez había que
 * leer la barra entera para encontrar dónde estaba lo que buscabas.
 *
 * El agrupamiento sigue la pregunta que trae al usuario a la página:
 *   Comportamiento — qué sabe y cómo responde el agente
 *   Integraciones  — con qué sistemas se conecta
 *   Actividad      — qué produjo (conversaciones, tickets, contenido)
 *   Probar         — verificarlo antes de mandarlo a producción
 *
 * Qué paneles aplican a cada tipo sale de `agentCan()` (lib/agent-meta.ts).
 * Una sección sin paneles no dibuja su tab: un agente de Contenido no tiene
 * por qué ver "Canales de mensajería" ni un chat de prueba.
 */

type Section = "behavior" | "channels" | "activity" | "test";

const fmt = (n: number) => n.toLocaleString("es");

export default function AgentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [agent, setAgent] = useState<Agent | null>(null);
  const [config, setConfig] = useState<Record<string, unknown>>({});
  const [name, setName] = useState("");
  const [brief, setBrief] = useState("");
  const [businessTone, setBusinessTone] = useState("profesional");
  const [contentOn, setContentOn] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [message, setMessage] = useState("");
  const [section, setSection] = useState<Section>("behavior");
  const [usageStats, setUsageStats] = useState<UsageStats | null>(null);
  const [creditBalance, setCreditBalance] = useState<CreditBalance | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  async function load() {
    try {
      const res = await fetch(`/api/agents/${id}`);
      if (!res.ok) {
        router.push("/agents");
        return;
      }
      const data = await res.json();
      setAgent(data.agent);
      setConfig(data.agent.config || {});
      setName(data.agent.name);
      setBrief(data.agent.brief || "");

      // Para poder decir de qué tono hereda el agente cuando no define el suyo.
      fetch("/api/agents")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d && typeof d.contentEnabled === "boolean") setContentOn(d.contentEnabled); })
        .catch(() => {});

      fetch("/api/business")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d?.business?.tone) setBusinessTone(d.business.tone); })
        .catch(() => {});

      const statsRes = await fetch(`/api/agents/${id}/run`);
      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setUsageStats(statsData.stats);
        setCreditBalance(statsData.creditBalance);
      }
    } catch {
      setMessage("Error de conexión");
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, [id]);

  async function handleSave() {
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch(`/api/agents/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, brief, config }),
      });
      if (res.ok) {
        setMessage("Guardado correctamente");
        // Sincronizar el agente local: de lo contrario `configDirty` sigue en
        // true y el aviso de "cambios sin guardar" queda pegado tras guardar.
        setAgent((prev) => (prev ? { ...prev, name, brief, config } : prev));
      } else {
        const data = await res.json();
        setMessage(data.error || "Error al guardar");
      }
    } catch {
      setMessage("Error de conexión");
    }
    setSaving(false);
  }

  async function handleToggle() {
    setToggling(true);
    try {
      const res = await fetch(`/api/agents/${id}/toggle`, { method: "POST" });
      const data = await res.json();
      if (agent) setAgent({ ...agent, status: data.status });
    } catch { /* ignore */ }
    setToggling(false);
  }

  if (loading) return <PageSkeleton />;
  if (!agent) {
    return (
      <div className="wrap">
        <Card>
          <EmptyState
            icon="alertCircle"
            title="Agente no encontrado"
            text="Puede que haya sido eliminado."
            action={<ButtonLink href="/agents" icon="agents">Ver mis agentes</ButtonLink>}
          />
        </Card>
      </div>
    );
  }

  const meta = agentMeta(agent.type);
  const can = (c: Parameters<typeof agentCan>[1]) => agentCan(agent.type, c);

  const showMessaging = can("messaging");
  const showCrm = can("crm");
  const showCalendar = can("calendar");
  const showConversations = can("conversations");
  const showTickets = can("tickets");
  const showContent = can("contentPieces");
  const showLeadPipeline = can("leadPipeline");
  const showChatTest = can("chatTest");

  // La sección de integraciones existe siempre porque la API es una superficie
  // genérica y además guarda claves ya emitidas: esconderla dejaría
  // credenciales huérfanas, sin pantalla donde revocarlas.
  const activityPanels = [showConversations, showTickets, showContent, showLeadPipeline].filter(Boolean).length;
  const hasActivity = activityPanels > 0;

  const sections = [
    { key: "behavior" as Section, label: "Comportamiento", icon: "sparkles" as const },
    { key: "channels" as Section, label: "Integraciones", icon: "plug" as const },
    ...(hasActivity ? [{ key: "activity" as Section, label: "Actividad", icon: "inbox" as const }] : []),
    ...(showChatTest ? [{ key: "test" as Section, label: "Probar", icon: "play" as const }] : []),
  ];

  // Agentes cuyo valor es un entregable concreto: el flujo va primero y la
  // configuración pasa a un panel. Hoy solo Contenido; Soporte no entra porque
  // ahí configurar y atender conversaciones sí son tareas distintas.
  // Un agente de Contenido creado antes de apagar el flag sigue existiendo. No
  // se le muestra el flujo de generación —sus APIs devuelven 403— sino el aviso
  // de que la función está desactivada. Mostrar botones que fallan es peor que
  // no mostrarlos.
  const contentBloqueado = showContent && !contentOn;
  const workflowFirst = showContent && contentOn;

  // El wizard usa la config GUARDADA: `generateDraft` la lee de la base, así que
  // ofrecer plataformas recién tipeadas y todavía sin guardar generaría el
  // libreto con un tono y unos temas distintos de los que muestra la pantalla.
  const savedPlatforms = ((agent.config?.platforms as string[]) ?? []);

  // Hay ediciones en pantalla que todavía no se guardaron: el agente va a
  // generar con lo viejo hasta que se apriete Guardar.
  const configDirty =
    JSON.stringify(agent.config ?? {}) !== JSON.stringify(config) ||
    (agent.brief ?? "") !== brief;

  const creditPct = creditBalance?.percentage ?? 0;

  return (
    <div className="wrap stack-lg">
      {/* ── Cabecera ────────────────────────────────────────────────────── */}
      <header className="stack">
        <nav className="cluster" style={{ gap: "var(--sp-1)" }}>
          <Link href="/agents" className="text-sm muted cluster" style={{ gap: 5, fontWeight: 500 }}>
            <Icon name="chevronRight" size={13} style={{ transform: "rotate(180deg)" }} />
            Mis agentes
          </Link>
        </nav>

        <div className="cluster-between" style={{ alignItems: "flex-start" }}>
          <div className="cluster" style={{ gap: "var(--sp-4)", flexWrap: "nowrap", minWidth: 0 }}>
            <IconBox name={meta.icon} accent={meta.accent} tint={meta.tint} size="lg" />
            <div style={{ minWidth: 0 }}>
              {/* Editable en el lugar: el nombre es del usuario, no un título
                  fijo, pero tampoco merece un campo de formulario aparte. */}
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label="Nombre del agente"
                className="title-input"
              />
              <div className="cluster text-sm muted" style={{ gap: "var(--sp-2)" }}>
                <span>{meta.name}</span>
                <span className="cluster" style={{ gap: 5 }}>
                  <StatusDot status={agent.status} />
                  {agent.status === "active" ? "Activo" : agent.status === "paused" ? "Pausado" : "Inactivo"}
                </span>
              </div>
            </div>
          </div>

          <div className="cluster" style={{ flexWrap: "nowrap" }}>
            <Button
              variant={agent.status === "active" ? "ghost" : "primary"}
              icon={agent.status === "active" ? "pause" : "play"}
              onClick={handleToggle}
              loading={toggling}
            >
              {agent.status === "active" ? "Pausar" : "Activar"}
            </Button>
          </div>
        </div>
      </header>

      {message && (
        <Banner
          tone={message.includes("Error") ? "danger" : "success"}
          title={message}
        />
      )}

      {/* ── Métricas del agente ─────────────────────────────────────────── */}
      {usageStats && (
        <Card flush>
          <div className="metric-row">
            <Metric label="Usos" value={fmt(agent.usage_count)} icon="zap" />
            <Metric
              label="Tokens del mes"
              value={usageStats.month_tokens > 0 ? `${(usageStats.month_tokens / 1000).toFixed(0)}k` : "0"}
              icon="trendingUp"
            />
            <Metric
              label="Costo del mes"
              value={`$${(usageStats.month_cost_cents / 1000).toFixed(2)}`}
              icon="creditCard"
            />
            <Metric label="Ejecuciones" value={fmt(usageStats.month_jobs)} icon="refresh" />
          </div>

          {creditBalance && creditBalance.limit > 0 && (
            <div style={{ padding: "var(--sp-4) var(--sp-5)", borderTop: "1px solid var(--line)" }}>
              <div className="cluster-between" style={{ marginBottom: 6 }}>
                <span className="text-sm secondary strong">Créditos del plan</span>
                <span className="text-sm tnum muted">
                  {fmt(creditBalance.used)} / {fmt(creditBalance.limit)}
                </span>
              </div>
              <Progress value={creditPct} tone={usageTone(creditPct)} />
              <div className="cluster-between text-xs" style={{ marginTop: 4 }}>
                <span className="faint tnum">{fmt(creditBalance.remaining)} restantes</span>
                {creditPct >= 75 && (
                  <Link href="/planes" className="strong" style={{ color: "var(--warn)" }}>
                    Ampliar plan
                  </Link>
                )}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ── Flujo principal, para agentes cuyo valor es un entregable ─────
          El agente de Contenido existe para producir piezas. Con la config
          repartida en tabs al mismo nivel, lo que se hace todos los días
          quedaba escondido detrás de lo que se configura una vez — y el wizard
          dependía de plataformas elegidas en otra pantalla, sin decirlo. */}
      {contentBloqueado ? (
        <Banner tone="info" title="El agente de Contenido está desactivado">
          Esta versión se enfoca en LeadGen y Soporte. El agente y sus piezas siguen
          guardados: cuando Contenido vuelva, van a estar donde los dejaste.
        </Banner>
      ) : workflowFirst ? (
        <div className="stack-lg">
          <ConfigStrip config={agent.config ?? {}} dirty={configDirty} onEdit={() => setSettingsOpen(true)} />
          <ContentPiecesTab agentId={id} platforms={savedPlatforms} />
        </div>
      ) : (
      <div>
        <div className="tabbar">
          <Tabs tabs={sections} active={section} onChange={setSection} />
          {section === "behavior" && (
            <div className="tabbar-actions">
              <Button size="sm" icon="check" onClick={handleSave} loading={saving}>
                Guardar
              </Button>
            </div>
          )}
        </div>

        <div>
          {section === "behavior" && (
            <div className="stack-lg">
              {/* El brief va PRIMERO: es lo que distingue a esta campaña de otra
                  del mismo tipo. El perfil del negocio y sus documentos los
                  comparten todos los agentes; esto es lo único propio. */}
              <Card flush>
                <CardHeader
                  title="Encargo de esta campaña"
                  subtitle="Lo propio de este agente, que no vale para los demás."
                  icon="sparkles"
                />
                <CardBody>
                  <textarea
                    id="agent-brief"
                    value={brief}
                    onChange={(e) => setBrief(e.target.value)}
                    rows={4}
                    style={{ resize: "vertical", width: "100%" }}
                    placeholder="ej: Promoción 2x1 en cafés, vigente hasta el 30. El gancho es el precio; apuntamos a oficinas del norte."
                  />
                  <p className="text-xs muted" style={{ marginTop: 6 }}>
                    Se inyecta al final del prompt, después del conocimiento del negocio,
                    así que manda sobre lo general cuando hay conflicto.{" "}
                    <Link href="/negocio">Los datos del negocio</Link> se configuran aparte
                    y los comparten todos tus agentes.
                  </p>

                  <div style={{ marginTop: "var(--sp-4)" }}>
                    <ToneField
                      value={config.tone as string | undefined}
                      businessTone={businessTone}
                      onChange={(v) => {
                        const next = { ...config };
                        if (v) next.tone = v; else delete next.tone;
                        setConfig(next);
                      }}
                    />
                  </div>
                </CardBody>
              </Card>

              <Card flush>
                <CardHeader
                  title="Configuración"
                  subtitle="Qué hace este agente y con qué parámetros."
                  icon="settings"
                />
                <CardBody>
                  {agent.type === "leadgen" && <LeadGenConfig agentId={id} config={config} onChange={setConfig} />}
                  {agent.type === "support" && <SupportConfig config={config} onChange={setConfig} />}
                  {agent.type === "content" && <ContentConfig config={config} onChange={setConfig} />}
                </CardBody>
              </Card>

              <Card flush>
                <CardHeader
                  title="Prompt IA"
                  subtitle="Cómo se comporta y con qué tono responde."
                  icon="sparkles"
                />
                <CardBody>
                  <PromptTab agentId={id} agentType={agent.type} config={config} onConfigChange={setConfig} />
                </CardBody>
              </Card>

              <Card flush>
                <CardHeader
                  title="Documentos de esta campaña"
                  subtitle="Se suman al conocimiento del negocio, que ya tiene."
                  icon="knowledge"
                />
                <CardBody>
                  <KnowledgeDocs agentId={id} />
                </CardBody>
              </Card>
            </div>
          )}

          {section === "channels" && (
            <div className="stack-lg">
              {showMessaging && (
                <Card flush>
                  <CardHeader
                    title="Canales de mensajería"
                    subtitle="Por dónde le escriben tus clientes."
                    icon="messageSquare"
                  />
                  <CardBody><ChannelsTab agentId={id} agentType={agent.type} /></CardBody>
                </Card>
              )}

              {showCrm && (
                <Card flush>
                  <CardHeader title="CRM" subtitle="Dónde se registran los contactos." icon="users" />
                  <CardBody><CrmTab agentId={id} agentType={agent.type} /></CardBody>
                </Card>
              )}

              {showCalendar && (
                <Card flush>
                  <CardHeader title="Google Calendar" subtitle="Agendado automático de citas." icon="calendar" />
                  <CardBody><CalendarTab agentId={id} agentType={agent.type} /></CardBody>
                </Card>
              )}

              <Card flush>
                <CardHeader title="API" subtitle="Integrá el agente en tus propios sistemas." icon="code" />
                <CardBody><APITab agentId={id} agentType={agent.type} /></CardBody>
              </Card>
            </div>
          )}

          {section === "activity" && (
            <div className="stack-lg">
              {showConversations && (
                <Panel single={activityPanels === 1} title="Conversaciones" subtitle="Historial por canal." icon="messageSquare">
                  <ConversationsTab agentId={id} />
                </Panel>
              )}
              {showTickets && (
                <Panel single={activityPanels === 1} title="Tickets de soporte" subtitle="Casos derivados a atención humana." icon="tickets">
                  <TicketsTab agentId={id} />
                </Panel>
              )}
              {showContent && (
                <Panel single={activityPanels === 1} title="Piezas de contenido" subtitle="Libretos y videos generados." icon="content">
                  <ContentPiecesTab agentId={id} platforms={(config.platforms as string[]) || []} />
                </Panel>
              )}
              {showLeadPipeline && (
                <Panel single={activityPanels === 1} title="Pipeline de leads" subtitle="Prospectos capturados por este agente." icon="pipeline">
                  <LeadsPipelineTab agentId={id} />
                </Panel>
              )}
            </div>
          )}

          {section === "test" && (
            <Card flush>
              <CardHeader
                title="Probar agente"
                subtitle="Conversá con él como lo haría un cliente real."
                icon="play"
              />
              <CardBody><TestTab agentId={id} agentName={agent.name} /></CardBody>
            </Card>
          )}
        </div>
      </div>
      )}

      {/* ── Ajustes en panel lateral (solo en modo flujo) ────────────────── */}
      {workflowFirst && (
        <Drawer
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          title="Ajustes del agente"
          subtitle="Definen la voz y el alcance de todo lo que genere."
          footer={
            <>
              <Button variant="ghost" onClick={() => setSettingsOpen(false)}>Cerrar</Button>
              <Button icon="check" onClick={handleSave} loading={saving}>Guardar</Button>
            </>
          }
        >
          {/* El brief va primero también acá. En modo flujo la sección
              "Comportamiento" no se dibuja, así que sin esto un agente de
              Contenido no tendría dónde editar su encargo. */}
          <Card flush>
            <CardHeader
              title="Encargo de esta campaña"
              subtitle="Lo propio de este agente, que no vale para los demás."
              icon="sparkles"
            />
            <CardBody>
              <textarea
                id="agent-brief"
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
                rows={4}
                style={{ resize: "vertical", width: "100%" }}
                placeholder="ej: Solo TikTok. Videos verticales, tono divertido, promo del café de origen."
              />
              <p className="text-xs muted" style={{ marginTop: 6 }}>
                Se inyecta al final del prompt, así que manda sobre lo general.{" "}
                <Link href="/negocio">Los datos del negocio</Link> los comparten todos
                tus agentes.
              </p>

              <div style={{ marginTop: "var(--sp-4)" }}>
                <ToneField
                  value={config.tone as string | undefined}
                  businessTone={businessTone}
                  onChange={(v) => {
                    const next = { ...config };
                    if (v) next.tone = v; else delete next.tone;
                    setConfig(next);
                  }}
                />
              </div>
            </CardBody>
          </Card>

          <Card flush>
            <CardHeader title="Configuración" subtitle="Temas, tono y plataformas." icon="settings" />
            <CardBody><ContentConfig config={config} onChange={setConfig} /></CardBody>
          </Card>

          <Card flush>
            <CardHeader title="Prompt" subtitle="Lo propio de tu negocio y tu nicho." icon="sparkles" />
            <CardBody>
              <PromptTab agentId={id} agentType={agent.type} config={config} onConfigChange={setConfig} />
            </CardBody>
          </Card>

          <Card flush>
            <CardHeader title="Documentos" subtitle="Material de referencia." icon="knowledge" />
            <CardBody><KnowledgeDocs agentId={id} /></CardBody>
          </Card>

          <Card flush>
            <CardHeader title="API" subtitle="Generá piezas desde tus sistemas." icon="code" />
            <CardBody><APITab agentId={id} agentType={agent.type} /></CardBody>
          </Card>
        </Drawer>
      )}
    </div>
  );
}

/**
 * Qué configuración va a usar el agente al generar, mostrada donde se genera.
 *
 * La config vive en el panel de ajustes; sin esto no había forma de saber con
 * qué tono ni hacia qué plataformas iba a salir la pieza. Peor: si no había
 * plataformas elegidas, el wizard recién lo avisaba en el paso 3 de 4 — después
 * de haber cobrado los créditos del libreto.
 */
function ConfigStrip({
  config,
  dirty,
  onEdit,
}: {
  config: Record<string, unknown>;
  dirty: boolean;
  onEdit: () => void;
}) {
  const topics = Array.isArray(config.topics) ? (config.topics as string[]).filter(Boolean) : [];
  const platforms = Array.isArray(config.platforms) ? (config.platforms as string[]) : [];
  const tone = (config.tone as string) || "profesional";

  return (
    <div className="config-strip">
      <span className="config-chip">
        <Icon name="sparkles" size={14} />
        Tono <strong style={{ fontWeight: 600, textTransform: "capitalize" }}>{tone}</strong>
      </span>

      <span className={`config-chip ${platforms.length === 0 ? "is-missing" : ""}`}>
        <Icon name={platforms.length === 0 ? "alert" : "send"} size={14} />
        {platforms.length > 0
          ? platforms.map((p) => p[0].toUpperCase() + p.slice(1)).join(", ")
          : "Sin plataformas — elegí al menos una para poder publicar"}
      </span>

      {topics.length > 0 && (
        <span className="config-chip">
          <Icon name="content" size={14} />
          {topics.length} tema{topics.length > 1 ? "s" : ""}
        </span>
      )}

      {dirty && (
        <span className="config-chip is-missing">
          <Icon name="alert" size={14} />
          Cambios sin guardar
        </span>
      )}

      <span className="spacer" />
      <Button variant="ghost" size="sm" icon="settings" onClick={onEdit}>
        Ajustes
      </Button>
    </div>
  );
}

/**
 * Un panel dentro de una sección. Cuando es el único, no dibuja el marco de
 * card: la tab ya lo nombra y el header repetía el mismo texto alrededor de,
 * a veces, un solo botón.
 */
function Panel({
  single, title, subtitle, icon, children,
}: {
  single: boolean;
  title: string;
  subtitle: string;
  icon: React.ComponentProps<typeof CardHeader>["icon"];
  children: React.ReactNode;
}) {
  if (single) return <>{children}</>;
  return (
    <Card flush>
      <CardHeader title={title} subtitle={subtitle} icon={icon} />
      <CardBody>{children}</CardBody>
    </Card>
  );
}

function Metric({ label, value, icon }: { label: string; value: string; icon: "zap" | "trendingUp" | "creditCard" | "refresh" }) {
  return (
    <div className="metric-cell">
      <div className="cluster text-sm muted" style={{ gap: 6 }}>
        <Icon name={icon} size={14} />
        {label}
      </div>
      <div className="metric tnum">{value}</div>
    </div>
  );
}

/** Los mismos que ofrece /negocio. */
const TONES = ["profesional", "cercano", "divertido", "formal", "directo"];

/**
 * Tono de ESTE agente, con herencia del negocio.
 *
 * El negocio define la voz por defecto, pero no todos los agentes hablan igual:
 * uno de Contenido para TikTok y uno de Soporte para PQR comparten el negocio y
 * no el tono. Heredar es el default para no obligar a elegir en cada agente
 * cuando la voz sí es una sola.
 */
function ToneField({
  value,
  businessTone,
  onChange,
}: {
  value: string | undefined;
  businessTone: string;
  onChange: (v: string | undefined) => void;
}) {
  return (
    <div>
      <label className="text-sm secondary strong" style={{ display: "block", marginBottom: 6 }}>
        Tono
      </label>
      <div className="cluster" style={{ gap: "var(--sp-2)" }}>
        <button
          type="button"
          onClick={() => onChange(undefined)}
          aria-pressed={!value}
          className={`btn btn-sm ${!value ? "" : "btn-ghost"}`}
          style={{ borderRadius: "var(--radius-full)" }}
        >
          Como el negocio ({businessTone})
        </button>
        {TONES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onChange(t)}
            aria-pressed={value === t}
            className={`btn btn-sm ${value === t ? "" : "btn-ghost"}`}
            style={{ borderRadius: "var(--radius-full)", textTransform: "capitalize" }}
          >
            {t}
          </button>
        ))}
      </div>
      <p className="text-xs muted" style={{ marginTop: 4 }}>
        {value
          ? "Este agente habla distinto del resto."
          : "Hereda la voz definida en Mi negocio."}
      </p>
    </div>
  );
}
