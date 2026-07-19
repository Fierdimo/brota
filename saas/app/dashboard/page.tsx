"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import {
  Card, CardHeader, CardBody, CardSection, Button, ButtonLink, Badge, Banner,
  Progress, Stat, EmptyState, IconBox, Icon, PageSkeleton,
} from "@/components/ui";
import {
  AGENT_TYPES, agentMeta, PLAN_DISPLAY, usageTone, timeAgo,
  type AgentType, type AgentStatus,
} from "@/lib/agent-meta";

type Agent = {
  id: string;
  type: AgentType;
  name: string;
  status: AgentStatus;
  usage_count: number;
  usage_limit: number;
  updated_at: string;
};

type AgentStats = {
  total_agents: number;
  active_agents: number;
  total_usage: number;
  by_type: Record<AgentType, number>;
};

type Account = { plan: string; status: string; usage_count: number; usage_limit: number };

type Subscription = {
  id: string;
  type: string;
  plan: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
};

type CreditBalance = {
  used: number;
  limit: number;
  remaining: number;
  percentage: number;
  subscriptionId: string | null;
  agentType: string;
  baseCredits: number;
  purchasedCredits: number;
};

type TokenPack = {
  key: string;
  name: string;
  credits: number;
  priceFormatted: string;
  perCredit: number;
  savings?: string;
};

type SupportTicket = {
  id: string;
  agent_id: string;
  customer_name: string | null;
  customer_contact: string | null;
  customer_message: string;
  agent_summary: string | null;
  status: "pending" | "contacted" | "closed";
  created_at: string;
};

const ADDON_DISPLAY: Record<string, string> = {
  support: "Soporte",
  content: "Contenido",
  research: "Research",
  invoice: "Invoice & Pay",
};

const fmt = (n: number) => n.toLocaleString("es");

export default function DashboardPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [stats, setStats] = useState<AgentStats | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [creditBalances, setCreditBalances] = useState<CreditBalance[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [pendingTickets, setPendingTickets] = useState(0);
  const [loading, setLoading] = useState(true);
  const [tokenPacks, setTokenPacks] = useState<TokenPack[]>([]);
  const [buyingTokens, setBuyingTokens] = useState<string | null>(null);
  const [resolving, setResolving] = useState<string | null>(null);

  async function load() {
    const [agentsRes, accountRes, subsRes, creditsRes, ticketsRes, packsRes] = await Promise.all([
      fetch("/api/agents"),
      fetch("/api/me"),
      fetch("/api/subscriptions"),
      fetch("/api/credit-balances"),
      fetch("/api/support-tickets?status=pending&limit=10"),
      fetch("/api/tokens/packs"),
    ]);

    const [agentsData, accountData, subsData, creditsData, ticketsData, packsData] = await Promise.all([
      agentsRes.json(), accountRes.json(), subsRes.json(),
      creditsRes.json(), ticketsRes.json(), packsRes.json(),
    ]);

    setAgents(agentsData.agents || []);
    setStats(agentsData.stats || null);
    setAccount(accountData.account || null);
    setSubscriptions(subsData.subscriptions || []);
    setCreditBalances(creditsData.balances || []);
    setTickets(ticketsData.tickets || []);
    setPendingTickets(ticketsData.pendingCount || 0);
    setTokenPacks(packsData.packs || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function openPortal() {
    const res = await fetch("/api/portal", { method: "POST" });
    const data = await res.json();
    if (data.url) window.location.href = data.url;
  }

  async function buyTokens(packKey: string, subscriptionId: string | null) {
    if (!subscriptionId) {
      alert("Necesitás una suscripción activa para comprar créditos adicionales.");
      return;
    }
    setBuyingTokens(packKey);
    try {
      const res = await fetch("/api/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pack: packKey, subscription_id: subscriptionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Error al procesar la compra");
        setBuyingTokens(null);
        return;
      }
      window.location.href = data.url;
    } catch {
      alert("Error de conexión");
      setBuyingTokens(null);
    }
  }

  async function resolveTicket(id: string, status: "contacted" | "closed") {
    setResolving(id);
    await fetch("/api/support-tickets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket_id: id, status }),
    });
    await load();
    setResolving(null);
  }

  // ── Derivar estado de suscripción ────────────────────────────────────────
  const stillValid = (s: Subscription) =>
    s.current_period_end && new Date(s.current_period_end) > new Date();

  const activeBase = subscriptions.find(
    (s) => s.type === "base" && (s.status === "active" || s.status === "trialing")
  );
  const activeAddons = subscriptions.filter(
    (s) => s.type === "addon" && (s.status === "active" || s.status === "trialing")
  );
  const pastDueBase = subscriptions.find(
    (s) => s.type === "base" && s.status === "past_due" && stillValid(s)
  );
  const cancellingBase = subscriptions.find(
    (s) => s.type === "base" && s.cancel_at_period_end && stillValid(s)
  );

  // Plan efectivo: active > past_due (grace) > canceled (vigente)
  const effectiveBase = activeBase || pastDueBase || cancellingBase;

  const pastDueAddons = subscriptions.filter(
    (s) => s.type === "addon" && s.status === "past_due" && stillValid(s)
  );
  const cancellingAddons = subscriptions.filter(
    (s) => s.type === "addon" && s.cancel_at_period_end && stillValid(s)
  );

  if (loading) return <PageSkeleton />;

  const activeAgents = agents.filter((a) => a.status === "active");
  const totalRemaining = creditBalances.reduce((sum, c) => sum + c.remaining, 0);
  const totalLimit = creditBalances.reduce((sum, c) => sum + c.limit, 0);
  const creditsPct = totalLimit > 0 ? ((totalLimit - totalRemaining) / totalLimit) * 100 : 0;
  const lowCredits = creditBalances.filter((c) => c.percentage >= 75);
  const canCreate = account?.status === "active" || account?.status === "past_due";

  const fecha = (iso: string) =>
    new Date(iso).toLocaleDateString("es", { day: "numeric", month: "long" });

  return (
    <div className="wrap stack-lg">
      <PageHeaderRow canCreate={canCreate} />

      {/* ── Avisos de cuenta ────────────────────────────────────────────── */}
      <div className="stack">
        {account?.status === "past_due" && (
          <Banner
            tone="warn"
            title="Pago pendiente"
            action={<Button size="sm" onClick={openPortal}>Actualizar pago</Button>}
          >
            Tu acceso se mantiene hasta el{" "}
            {pastDueBase?.current_period_end ? fecha(pastDueBase.current_period_end) : "próximo cobro"}.
          </Banner>
        )}

        {account?.status === "canceled" && !effectiveBase && activeAddons.length === 0 && (
          <Banner
            tone="danger"
            title="Suscripción cancelada"
            action={<ButtonLink href="/planes" size="sm">Elegir plan</ButtonLink>}
          >
            Tus agentes fueron desactivados. Elegí un plan para reactivarlos.
          </Banner>
        )}

        {cancellingBase && (
          <Banner
            tone="warn"
            icon="calendar"
            title="Plan cancelado"
            action={<ButtonLink href="/planes" size="sm" variant="ghost">Reactivar</ButtonLink>}
          >
            Tu plan sigue activo hasta el {fecha(cancellingBase.current_period_end!)}.
          </Banner>
        )}

        {account?.status === "inactive" && (
          <Banner
            tone="info"
            icon="sparkles"
            title="Empezá automatizando tu negocio"
            action={<ButtonLink href="/planes" size="sm">Ver planes</ButtonLink>}
          >
            Elegí un plan base o contratá un agente independiente.
          </Banner>
        )}

        {lowCredits.length > 0 && (
          <Banner
            tone="warn"
            icon="zap"
            title={`Créditos bajos en ${lowCredits.length} agente${lowCredits.length > 1 ? "s" : ""}`}
            action={<ButtonLink href="/planes" size="sm" variant="ghost">Ampliar</ButtonLink>}
          >
            {lowCredits.map((c) => agentMeta(c.agentType).name).join(", ")} —
            {" "}por encima del 75% del consumo del período.
          </Banner>
        )}
      </div>

      {/* ── KPIs ────────────────────────────────────────────────────────────
          Cuatro números que responden "¿cómo viene todo?" sin hacer scroll.
          Antes había cinco tiles con el conteo por tipo de agente, que es un
          dato de inventario, no de operación: se movió a /agents. */}
      <div className="grid-auto" style={{ ["--min" as string]: "200px" }}>
        <Stat
          label="Agentes activos"
          value={activeAgents.length}
          meta={stats ? `de ${stats.total_agents} creados` : undefined}
          icon="agents"
          accent="var(--brand)"
          tint="var(--brand-tint)"
          href="/agents"
        />
        <Stat
          label="Tickets pendientes"
          value={pendingTickets}
          meta={pendingTickets > 0 ? "esperando respuesta" : "todo al día"}
          icon="tickets"
          accent={pendingTickets > 0 ? "var(--warn)" : "var(--success)"}
          tint={pendingTickets > 0 ? "var(--warn-tint)" : "var(--success-tint)"}
          href="/support-tickets"
        />
        <Stat
          label="Créditos restantes"
          value={fmt(totalRemaining)}
          meta={totalLimit > 0 ? `de ${fmt(totalLimit)} del período` : "sin plan activo"}
          icon="zap"
          accent="var(--info)"
          tint="var(--info-tint)"
        />
        <Stat
          label="Plan actual"
          value={effectiveBase ? PLAN_DISPLAY[effectiveBase.plan] || effectiveBase.plan : "Sin plan base"}
          meta={
            effectiveBase?.cancel_at_period_end
              ? `Se cancela el ${fecha(effectiveBase.current_period_end!)}`
              : activeAddons.length > 0
                ? `+${activeAddons.length} agente${activeAddons.length > 1 ? "s" : ""} independiente${activeAddons.length > 1 ? "s" : ""}`
                : undefined
          }
          icon="plans"
          accent="var(--agent-content)"
          tint="var(--agent-content-tint)"
          href="/planes"
        />
      </div>

      {/* ── Requiere atención ───────────────────────────────────────────────
          Va primero de todo lo accionable. Antes renderizaba debajo de la
          lista de agentes: lo urgente quedaba fuera de la primera pantalla
          justo cuando había clientes esperando. */}
      {pendingTickets > 0 && (
        <Card flush accent="var(--warn)">
          <CardHeader
            title="Clientes esperando ayuda"
            subtitle={`${pendingTickets} sin responder`}
            icon="tickets"
            action={
              <ButtonLink href="/support-tickets" variant="subtle" size="sm" iconRight="arrowRight">
                Ver todos
              </ButtonLink>
            }
          />
          <div className="list">
            {tickets.slice(0, 4).map((ticket) => (
              <div key={ticket.id} className="list-item">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="cluster" style={{ gap: "var(--sp-2)" }}>
                    <span className="strong text-sm">{ticket.customer_name || "Cliente anónimo"}</span>
                    <span className="text-xs faint">{timeAgo(ticket.created_at)}</span>
                  </div>
                  <div className="text-sm muted clamp-2" style={{ marginTop: 1 }}>
                    {ticket.agent_summary || ticket.customer_message}
                  </div>
                </div>
                <div className="cluster" style={{ flexWrap: "nowrap" }}>
                  <Button
                    variant="ghost" size="sm" icon="check"
                    onClick={() => resolveTicket(ticket.id, "contacted")}
                    loading={resolving === ticket.id}
                  >
                    Contactado
                  </Button>
                  <Button
                    variant="subtle" size="sm"
                    onClick={() => resolveTicket(ticket.id, "closed")}
                    disabled={resolving === ticket.id}
                  >
                    Cerrar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ── Operación: agentes + créditos lado a lado ───────────────────── */}
      <div className="dash-split">
        <Card flush>
          <CardHeader
            title="Agentes activos"
            icon="agents"
            action={
              <ButtonLink href="/agents" variant="subtle" size="sm" iconRight="arrowRight">
                Ver todos
              </ButtonLink>
            }
          />
          {activeAgents.length === 0 ? (
            <EmptyState
              icon="agents"
              title="No tenés agentes activos"
              text={
                canCreate
                  ? "Creá tu primer agente y empezá a automatizar tareas hoy."
                  : "Elegí un plan para crear y activar agentes."
              }
              action={
                canCreate
                  ? <ButtonLink href="/agents/new" icon="plus">Crear primer agente</ButtonLink>
                  : <ButtonLink href="/planes" icon="plans">Elegir plan</ButtonLink>
              }
            />
          ) : (
            <div className="list">
              {activeAgents.map((agent) => {
                const meta = agentMeta(agent.type);
                const pct = agent.usage_limit > 0
                  ? Math.round((agent.usage_count / agent.usage_limit) * 100)
                  : 0;
                return (
                  <Link key={agent.id} href={`/agents/${agent.id}`} className="list-item">
                    <IconBox name={meta.icon} accent={meta.accent} tint={meta.tint} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="strong truncate">{agent.name}</div>
                      <div className="text-sm muted">{meta.name}</div>
                    </div>
                    <div style={{ width: 108 }}>
                      <div className="cluster-between text-xs muted tnum" style={{ marginBottom: 3 }}>
                        <span>{fmt(agent.usage_count)}</span>
                        <span>{fmt(agent.usage_limit)}</span>
                      </div>
                      <Progress value={pct} tone={usageTone(pct)} small />
                    </div>
                    <Icon name="chevronRight" size={15} style={{ color: "var(--faint)" }} />
                  </Link>
                );
              })}
            </div>
          )}
        </Card>

        <div className="stack">
          {/* Los créditos son la métrica que se mira a diario. Antes estaban
              enterrados dentro de la card de suscripción, debajo del plan. */}
          <Card flush>
            <CardHeader title="Créditos por agente" icon="zap" />
            <CardBody>
              {creditBalances.length === 0 ? (
                <p className="text-sm muted">Sin suscripciones activas.</p>
              ) : (
                <>
                  <div className="cluster-between" style={{ marginBottom: "var(--sp-2)" }}>
                    <span className="text-sm secondary strong">Total del período</span>
                    <span className="text-sm muted tnum">{fmt(totalRemaining)} restantes</span>
                  </div>
                  <Progress value={creditsPct} tone={usageTone(creditsPct)} />

                  <div className="stack" style={{ gap: "var(--sp-4)", marginTop: "var(--sp-5)" }}>
                    {creditBalances.map((cb) => {
                      const meta = agentMeta(cb.agentType);
                      return (
                        <div key={cb.agentType}>
                          <div className="cluster-between" style={{ marginBottom: 5 }}>
                            <span className="cluster text-sm" style={{ gap: "var(--sp-2)" }}>
                              <Icon name={meta.icon} size={14} style={{ color: meta.accent }} />
                              <span style={{ fontWeight: 550 }}>{meta.name}</span>
                            </span>
                            <span className="text-xs muted tnum">
                              {fmt(cb.used)} / {fmt(cb.limit)}
                            </span>
                          </div>
                          <Progress value={cb.percentage} tone={usageTone(cb.percentage)} small />
                          <div className="cluster-between text-xs" style={{ marginTop: 4 }}>
                            <span className="faint tnum">
                              {fmt(cb.remaining)} restantes
                              {cb.purchasedCredits > 0 && (
                                <span style={{ color: "var(--brand)" }}> · +{fmt(cb.purchasedCredits)} comprados</span>
                              )}
                            </span>
                            {cb.subscriptionId && (
                              <button
                                className="btn-link text-xs"
                                onClick={() => buyTokens("tokens_10k", cb.subscriptionId)}
                                disabled={buyingTokens !== null}
                              >
                                {buyingTokens === "tokens_10k" ? "Procesando…" : "Comprar +10k"}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </CardBody>
          </Card>

          <Card>
            <div className="eyebrow" style={{ marginBottom: "var(--sp-3)" }}>Suscripción</div>
            <div className="cluster-between">
              <div>
                <div className="text-sm muted">Plan base</div>
                <div className="strong" style={{ fontSize: "var(--fs-md)" }}>
                  {effectiveBase ? PLAN_DISPLAY[effectiveBase.plan] || effectiveBase.plan : "Ninguno"}
                </div>
              </div>
              {effectiveBase && (
                <Badge tone={pastDueBase ? "warn" : cancellingBase ? "neutral" : "success"}>
                  {pastDueBase ? "Pago pendiente" : cancellingBase ? "Cancelando" : "Activo"}
                </Badge>
              )}
            </div>

            {(activeAddons.length > 0 || pastDueAddons.length > 0 || cancellingAddons.length > 0) && (
              <CardSection>
                <div className="text-sm muted" style={{ marginBottom: "var(--sp-2)" }}>
                  Agentes independientes
                </div>
                <div className="cluster">
                  {activeAddons.map((a) => (
                    <Badge key={a.id} tone="brand" icon={agentMeta(a.plan).icon}>
                      {ADDON_DISPLAY[a.plan] || a.plan}
                    </Badge>
                  ))}
                  {pastDueAddons.map((a) => (
                    <Badge key={a.id} tone="warn" icon="alert">
                      {ADDON_DISPLAY[a.plan] || a.plan}
                    </Badge>
                  ))}
                  {cancellingAddons.map((a) => (
                    <Badge key={a.id} tone="outline">
                      {ADDON_DISPLAY[a.plan] || a.plan} · cancelando
                    </Badge>
                  ))}
                </div>
              </CardSection>
            )}

            <div className="cluster" style={{ marginTop: "var(--sp-4)" }}>
              <ButtonLink href="/planes" variant="ghost" size="sm">Cambiar plan</ButtonLink>
              {(account?.status === "active" || account?.status === "past_due") && (
                <Button variant="subtle" size="sm" icon="creditCard" onClick={openPortal}>
                  Facturación
                </Button>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function PageHeaderRow({ canCreate }: { canCreate: boolean }) {
  return (
    <header className="cluster-between" style={{ alignItems: "flex-start" }}>
      <div>
        <h1>Inicio</h1>
        <p className="muted" style={{ marginTop: 2 }}>
          Resumen de tu operación y tus agentes.
        </p>
      </div>
      {canCreate && (
        <ButtonLink href="/agents/new" icon="plus">Crear agente</ButtonLink>
      )}
    </header>
  );
}
