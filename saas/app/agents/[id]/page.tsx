"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import {
  Card, CardHeader, CardBody, Button, ButtonLink, Badge, Banner, Progress,
  IconBox, Icon, Tabs, StatusDot, PageSkeleton, EmptyState,
} from "@/components/ui";
import { agentMeta, usageTone, agentCan } from "@/lib/agent-meta";
import type { Agent, UsageStats, CreditBalance } from "./types";

import { SupportConfig, ContentConfig, ResearchConfig, InvoiceConfig, LeadGenConfig } from "./sections/ConfigForms";
import { PromptTab } from "./sections/PromptTab";
import { DocumentsTab } from "./sections/DocumentsTab";
import { TicketsTab } from "./sections/TicketsTab";
import { ContentPiecesTab } from "./sections/ContentPieces";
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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [message, setMessage] = useState("");
  const [section, setSection] = useState<Section>("behavior");
  const [usageStats, setUsageStats] = useState<UsageStats | null>(null);
  const [creditBalance, setCreditBalance] = useState<CreditBalance | null>(null);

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
        body: JSON.stringify({ name, config }),
      });
      if (res.ok) setMessage("Guardado correctamente");
      else {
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
  const showChatTest = can("chatTest");

  // La sección de integraciones existe siempre porque la API es una superficie
  // genérica y además guarda claves ya emitidas: esconderla dejaría
  // credenciales huérfanas, sin pantalla donde revocarlas.
  const hasActivity = showConversations || showTickets || showContent;

  const sections = [
    { key: "behavior" as Section, label: "Comportamiento", icon: "sparkles" as const },
    { key: "channels" as Section, label: "Integraciones", icon: "plug" as const },
    ...(hasActivity ? [{ key: "activity" as Section, label: "Actividad", icon: "inbox" as const }] : []),
    ...(showChatTest ? [{ key: "test" as Section, label: "Probar", icon: "play" as const }] : []),
  ];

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
            <Button icon="check" onClick={handleSave} loading={saving}>
              Guardar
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

      {/* ── Secciones ───────────────────────────────────────────────────── */}
      <div>
        <Tabs tabs={sections} active={section} onChange={setSection} />

        <div style={{ marginTop: "var(--sp-5)" }}>
          {section === "behavior" && (
            <div className="stack-lg">
              <Card flush>
                <CardHeader
                  title="Configuración"
                  subtitle="Qué hace este agente y con qué parámetros."
                  icon="settings"
                />
                <CardBody>
                  {agent.type === "leadgen" && <LeadGenConfig />}
                  {agent.type === "support" && <SupportConfig config={config} onChange={setConfig} />}
                  {agent.type === "content" && <ContentConfig config={config} onChange={setConfig} />}
                  {agent.type === "research" && <ResearchConfig config={config} onChange={setConfig} />}
                  {agent.type === "invoice" && <InvoiceConfig config={config} onChange={setConfig} />}
                  <div className="cluster" style={{ marginTop: "var(--sp-5)" }}>
                    <Button icon="check" onClick={handleSave} loading={saving}>
                      Guardar cambios
                    </Button>
                  </div>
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
                  title="Documentos"
                  subtitle="Material que el agente puede consultar para responder."
                  icon="knowledge"
                />
                <CardBody>
                  <DocumentsTab agentId={id} />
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
                  <CardBody><ChannelsTab agentId={id} /></CardBody>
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
                <Card flush>
                  <CardHeader title="Conversaciones" subtitle="Historial por canal." icon="messageSquare" />
                  <CardBody><ConversationsTab agentId={id} /></CardBody>
                </Card>
              )}
              {showTickets && (
                <Card flush>
                  <CardHeader title="Tickets de soporte" subtitle="Casos derivados a atención humana." icon="tickets" />
                  <CardBody><TicketsTab agentId={id} /></CardBody>
                </Card>
              )}
              {showContent && (
                <Card flush>
                  <CardHeader title="Piezas de contenido" subtitle="Libretos y videos generados." icon="content" />
                  <CardBody>
                    <ContentPiecesTab agentId={id} platforms={(config.platforms as string[]) || []} />
                  </CardBody>
                </Card>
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
    </div>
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
