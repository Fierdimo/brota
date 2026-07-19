"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import {
  Card, Button, ButtonLink, IconButton, Badge, Banner, Progress,
  EmptyState, IconBox, Icon, PageHeader, PageSkeleton, StatusDot,
} from "@/components/ui";
import {
  AGENT_TYPES, agentMeta, STATUS_META, usageTone,
  type AgentType, type AgentStatus,
} from "@/lib/agent-meta";

type Agent = {
  id: string;
  type: AgentType;
  name: string;
  config: Record<string, unknown>;
  status: AgentStatus;
  usage_count: number;
  usage_limit: number;
  created_at: string;
  /** false = todavía corre con el template por defecto de su tipo. */
  prompt_customized?: boolean;
};

type AgentStats = {
  total_agents: number;
  active_agents: number;
  total_usage: number;
  by_type: Record<AgentType, number>;
};

type Subscription = {
  id: string;
  type: string;
  plan: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
};

const fmt = (n: number) => n.toLocaleString("es");

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [stats, setStats] = useState<AgentStats | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [filter, setFilter] = useState<AgentType | "">("");
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState<string | null>(null);

  async function load() {
    const [agentsRes, subsRes] = await Promise.all([
      fetch("/api/agents"),
      fetch("/api/subscriptions"),
    ]);
    const agentsData = await agentsRes.json();
    const subsData = await subsRes.json();
    setAgents(agentsData.agents || []);
    setStats(agentsData.stats || null);
    setSubscriptions(subsData.subscriptions || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const isDev = process.env.NODE_ENV !== "production";

  const subIsLive = (s: Subscription) =>
    s.status === "active" ||
    s.status === "trialing" ||
    (isDev && s.status === "past_due") ||
    (s.status === "past_due" && !!s.current_period_end && new Date(s.current_period_end) > new Date());

  const isSubscriptionActive = (agentType: string) =>
    subscriptions.some((s) => {
      if (!subIsLive(s)) return false;
      if (s.type === "base" && agentType === "leadgen") return true;
      if (s.type === "addon" && s.plan === agentType) return true;
      return false;
    });

  const hasAnyActiveSub = subscriptions.some(subIsLive);

  async function handleToggle(agentId: string) {
    setToggling(agentId);
    await fetch(`/api/agents/${agentId}/toggle`, { method: "POST" });
    await load();
    setToggling(null);
  }

  async function handleDelete(agentId: string, name: string) {
    if (!confirm(`¿Eliminar el agente "${name}"? Esta acción no se puede deshacer.`)) return;
    await fetch(`/api/agents/${agentId}`, { method: "DELETE" });
    await load();
  }

  if (loading) return <PageSkeleton />;

  const filtered = filter ? agents.filter((a) => a.type === filter) : agents;
  const countOf = (type: AgentType) => agents.filter((a) => a.type === type).length;

  return (
    <div className="wrap stack-lg">
      <PageHeader
        title="Mis agentes"
        subtitle={
          stats
            ? `${stats.active_agents} activos de ${stats.total_agents} · ${fmt(stats.total_usage)} usos acumulados`
            : undefined
        }
        action={
          hasAnyActiveSub
            ? <ButtonLink href="/agents/new" icon="plus">Crear agente</ButtonLink>
            : <ButtonLink href="/planes" icon="plans">Elegir plan</ButtonLink>
        }
      />

      {!hasAnyActiveSub && (
        <Banner
          tone="info"
          title="Sin suscripción activa"
          action={<ButtonLink href="/planes" size="sm" variant="ghost">Ver planes</ButtonLink>}
        >
          Necesitás un plan base o un agente independiente para crear y activar agentes.
        </Banner>
      )}

      {/* Filtros como chips con conteo. Antes era una card entera con seis
          botones sólidos que competían visualmente con la acción primaria. */}
      {agents.length > 0 && (
        <div className="cluster" style={{ gap: "var(--sp-2)" }}>
          <FilterChip active={!filter} onClick={() => setFilter("")} count={agents.length}>
            Todos
          </FilterChip>
          {AGENT_TYPES.map((type) => {
            const n = countOf(type);
            if (n === 0) return null;
            const meta = agentMeta(type);
            return (
              <FilterChip key={type} active={filter === type} onClick={() => setFilter(type)} count={n}>
                <Icon name={meta.icon} size={14} style={{ color: filter === type ? "inherit" : meta.accent }} />
                {meta.name}
              </FilterChip>
            );
          })}
        </div>
      )}

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon="agents"
            title={filter ? "No hay agentes de este tipo" : "Todavía no tenés agentes"}
            text={
              filter
                ? "Probá con otro filtro o creá uno nuevo."
                : "Creá tu primer agente y empezá a automatizar tareas de tu negocio."
            }
            action={
              filter
                ? <Button variant="ghost" onClick={() => setFilter("")}>Ver todos</Button>
                : hasAnyActiveSub
                  ? <ButtonLink href="/agents/new" icon="plus">Crear primer agente</ButtonLink>
                  : <ButtonLink href="/planes" icon="plans">Elegir plan</ButtonLink>
            }
          />
        </Card>
      ) : (
        <div className="grid-auto" style={{ ["--min" as string]: "320px" }}>
          {filtered.map((agent) => {
            const meta = agentMeta(agent.type);
            const status = STATUS_META[agent.status];
            const pct = agent.usage_limit > 0
              ? Math.round((agent.usage_count / agent.usage_limit) * 100)
              : 0;
            const blocked = agent.status === "inactive" && !isSubscriptionActive(agent.type);

            return (
              <Card key={agent.id} accent={meta.accent} interactive className="stack">
                <div className="cluster-between" style={{ alignItems: "flex-start" }}>
                  <div className="cluster" style={{ gap: "var(--sp-3)", flexWrap: "nowrap", minWidth: 0 }}>
                    <IconBox name={meta.icon} accent={meta.accent} tint={meta.tint} size="lg" />
                    <div style={{ minWidth: 0 }}>
                      <Link
                        href={`/agents/${agent.id}`}
                        className="strong truncate"
                        style={{ color: "var(--text)", fontSize: "var(--fs-md)", display: "block" }}
                      >
                        {agent.name}
                      </Link>
                      <div className="text-sm muted">{meta.name}</div>
                    </div>
                  </div>
                  <span className="cluster" style={{ gap: 5, flexWrap: "nowrap" }}>
                    <StatusDot status={agent.status} />
                    <span className="text-xs muted" style={{ fontWeight: 550 }}>{status.label}</span>
                  </span>
                </div>

                <p className="text-sm muted">{meta.description}</p>

                {blocked && (
                  <div className="banner banner-info" style={{ padding: "var(--sp-2) var(--sp-3)" }}>
                    <span className="banner-icon"><Icon name="info" size={14} /></span>
                    <span className="text-sm" style={{ flex: 1 }}>Sin suscripción para este tipo</span>
                    <Link href="/planes" className="text-sm strong">Ver planes</Link>
                  </div>
                )}

                {/* El agente funciona con el template de su tipo, pero el valor
                    está en afinarlo al nicho. Sin esta señal responde, parece
                    listo, y se queda genérico para siempre. */}
                {agent.prompt_customized === false && !blocked && (
                  <Link
                    href={`/agents/${agent.id}`}
                    className="banner banner-warn"
                    style={{ padding: "var(--sp-2) var(--sp-3)", color: "inherit" }}
                  >
                    <span className="banner-icon"><Icon name="sparkles" size={14} /></span>
                    <span className="text-sm" style={{ flex: 1 }}>Usando el prompt por defecto</span>
                    <span className="text-sm strong">Personalizar</span>
                  </Link>
                )}

                {agent.usage_limit > 0 && (
                  <div>
                    <div className="cluster-between text-xs" style={{ marginBottom: 4 }}>
                      <span className="muted">Uso del período</span>
                      <span className="tnum secondary">
                        {fmt(agent.usage_count)} / {fmt(agent.usage_limit)}
                      </span>
                    </div>
                    <Progress value={pct} tone={usageTone(pct)} />
                  </div>
                )}

                <div className="cluster" style={{ gap: "var(--sp-2)", flexWrap: "nowrap" }}>
                  <ButtonLink
                    href={`/agents/${agent.id}`}
                    variant="ghost"
                    size="sm"
                    icon="settings"
                    className="btn-block"
                  >
                    Configurar
                  </ButtonLink>
                  <Button
                    variant={agent.status === "active" ? "subtle" : "primary"}
                    size="sm"
                    icon={agent.status === "active" ? "pause" : "play"}
                    onClick={() => handleToggle(agent.id)}
                    loading={toggling === agent.id}
                    disabled={agent.status === "inactive" && !hasAnyActiveSub}
                  >
                    {agent.status === "active" ? "Pausar" : "Activar"}
                  </Button>
                  {/* Destructiva: icono discreto y separado, no un ✕ del mismo
                      tamaño que las acciones que se usan todos los días. */}
                  <IconButton
                    name="trash"
                    label={`Eliminar ${agent.name}`}
                    size="sm"
                    onClick={() => handleDelete(agent.id, agent.name)}
                  />
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function FilterChip({
  children,
  active,
  count,
  onClick,
}: {
  children: React.ReactNode;
  active: boolean;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`btn btn-sm ${active ? "" : "btn-ghost"}`}
      style={{ borderRadius: "var(--radius-full)", paddingInline: 12 }}
    >
      {children}
      <span
        className="tnum"
        style={{ opacity: 0.6, fontVariantNumeric: "tabular-nums" }}
      >
        {count}
      </span>
    </button>
  );
}
