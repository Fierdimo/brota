"use client";

import { useState, useEffect } from "react";

type AgentType = "leadgen" | "support" | "content" | "research" | "invoice";
type AgentStatus = "inactive" | "active" | "paused";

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

type Account = {
  plan: string;
  status: string;
  usage_count: number;
  usage_limit: number;
};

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

const AGENT_TYPE_INFO: Record<AgentType, { name: string; icon: string; color: string }> = {
  leadgen: { name: "LeadGen", icon: "🎯", color: "#3b82f6" },
  support: { name: "Soporte", icon: "💬", color: "#22c55e" },
  content: { name: "Contenido", icon: "📝", color: "#a855f7" },
  research: { name: "Research", icon: "📊", color: "#f59e0b" },
  invoice: { name: "Invoice & Pay", icon: "💰", color: "#ef4444" },
};

const PLAN_DISPLAY: Record<string, string> = {
  none: "Sin plan",
  starter: "Starter",
  growth: "Growth",
  enterprise: "Enterprise",
};

const ADDON_DISPLAY: Record<string, { name: string; icon: string }> = {
  support: { name: "Soporte", icon: "💬" },
  content: { name: "Contenido", icon: "📝" },
  research: { name: "Research", icon: "📊" },
  invoice: { name: "Invoice & Pay", icon: "💰" },
};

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

  async function load() {
    const [agentsRes, accountRes, subsRes, creditsRes, ticketsRes, packsRes] = await Promise.all([
      fetch("/api/agents"),
      fetch("/api/me"),
      fetch("/api/subscriptions"),
      fetch("/api/credit-balances"),
      fetch("/api/support-tickets?status=pending&limit=10"),
      fetch("/api/tokens/packs"),
    ]);

    const agentsData = await agentsRes.json();
    const accountData = await accountRes.json();
    const subsData = await subsRes.json();
    const creditsData = await creditsRes.json();
    const ticketsData = await ticketsRes.json();
    const packsData = await packsRes.json();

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

  useEffect(() => {
    load();
  }, []);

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

  // ── Derivar estado de suscripción ──────────────────────────────
  const activeBase = subscriptions.find(
    (s) => s.type === "base" && (s.status === "active" || s.status === "trialing")
  );
  const activeAddons = subscriptions.filter(
    (s) => s.type === "addon" && (s.status === "active" || s.status === "trialing")
  );

  // Suscripción en past_due con grace period
  const pastDueBase = subscriptions.find(
    (s) =>
      s.type === "base" &&
      s.status === "past_due" &&
      s.current_period_end &&
      new Date(s.current_period_end) > new Date()
  );

  // Suscripción cancelada pero aún vigente hasta fin de periodo
  const cancellingBase = subscriptions.find(
    (s) =>
      s.type === "base" &&
      s.cancel_at_period_end &&
      s.current_period_end &&
      new Date(s.current_period_end) > new Date()
  );

  // El plan efectivo: active > past_due (grace) > canceled (vigente)
  const effectiveBase = activeBase || pastDueBase || cancellingBase;

  // Addons en past_due o cancelando
  const pastDueAddons = subscriptions.filter(
    (s) =>
      s.type === "addon" &&
      s.status === "past_due" &&
      s.current_period_end &&
      new Date(s.current_period_end) > new Date()
  );
  const cancellingAddons = subscriptions.filter(
    (s) =>
      s.type === "addon" &&
      s.cancel_at_period_end &&
      s.current_period_end &&
      new Date(s.current_period_end) > new Date()
  );

  if (loading) {
    return <div className="wrap"><p className="muted">Cargando...</p></div>;
  }

  return (
    <div className="wrap">
      <h1 style={{ marginBottom: 24 }}>Dashboard</h1>

      {/* ── Banner de estado ──────────────────────────────────── */}
      {account?.status === "past_due" && (
        <div style={{
          padding: "14px 18px", marginBottom: 20, borderRadius: 8,
          background: "#fbf0dd", border: "1px solid #f0d9ac",
          display: "flex", justifyContent: "space-between", alignItems: "center",
        }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14, color: "var(--warm)" }}>
              ⚠️ Pago pendiente
            </div>
            <div style={{ fontSize: 13, color: "var(--warm)", marginTop: 2 }}>
              Tu acceso se mantiene hasta{" "}
              {pastDueBase?.current_period_end
                ? new Date(pastDueBase.current_period_end).toLocaleDateString("es", {
                    day: "numeric", month: "long",
                  })
                : "próxima fecha de cobro"}
              . Actualiza tu método de pago.
            </div>
          </div>
          <button
            className="btn"
            onClick={openPortal}
            style={{ fontSize: 13, background: "#f59e0b", color: "#000", whiteSpace: "nowrap" }}
          >
            Actualizar pago
          </button>
        </div>
      )}

      {account?.status === "canceled" && !effectiveBase && activeAddons.length === 0 && (
        <div style={{
          padding: "14px 18px", marginBottom: 20, borderRadius: 8,
          background: "var(--surface-2)", border: "1px solid var(--line-strong)",
          display: "flex", justifyContent: "space-between", alignItems: "center",
        }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              Suscripción cancelada
            </div>
            <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
              Tus agentes han sido desactivados. Elige un plan para reactivarlos.
            </div>
          </div>
          <a href="/planes" className="btn" style={{ fontSize: 13, textDecoration: "none", whiteSpace: "nowrap" }}>
            Elegir plan
          </a>
        </div>
      )}

      {cancellingBase && (
        <div style={{
          padding: "14px 18px", marginBottom: 20, borderRadius: 8,
          background: "#fbf0dd", border: "1px solid #f0d9ac",
          display: "flex", justifyContent: "space-between", alignItems: "center",
        }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14, color: "var(--warm)" }}>
              📅 Plan cancelado
            </div>
            <div style={{ fontSize: 13, color: "var(--warm)", marginTop: 2 }}>
              Tu plan sigue activo hasta el{" "}
              {new Date(cancellingBase.current_period_end!).toLocaleDateString("es", {
                day: "numeric", month: "long",
              })}.
            </div>
          </div>
          <a href="/planes" className="btn" style={{ fontSize: 13, textDecoration: "none", whiteSpace: "nowrap" }}>
            Reactivar
          </a>
        </div>
      )}

      {account?.status === "inactive" && (
        <div style={{
          padding: "14px 18px", marginBottom: 20, borderRadius: 8,
          background: "#e8f1fa", border: "1px solid #bcd9f0",
          display: "flex", justifyContent: "space-between", alignItems: "center",
        }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14, color: "var(--cold)" }}>
              Empieza automatizando tu negocio
            </div>
            <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 2 }}>
              Elige un plan base o contrata un agente independiente.
            </div>
          </div>
          <a href="/planes" className="btn" style={{ fontSize: 13, textDecoration: "none", whiteSpace: "nowrap" }}>
            Ver planes
          </a>
        </div>
      )}

      {/* ── Suscripción ───────────────────────────────────────── */}
      <div className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ fontSize: 14, color: "var(--muted)" }}>Plan actual</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>
              {effectiveBase
                ? PLAN_DISPLAY[effectiveBase.plan] || effectiveBase.plan
                : "Solo agentes independientes"}
            </div>
            {effectiveBase?.cancel_at_period_end && (
              <div style={{ fontSize: 12, color: "#eab308", marginTop: 4 }}>
                Se cancela el {new Date(effectiveBase.current_period_end!).toLocaleDateString("es")}
              </div>
            )}
          </div>
        </div>

        {/* ── Créditos por agente ──────────────────────────────── */}
        {creditBalances.length > 0 && (
          <div style={{ marginTop: 16, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Créditos por agente</div>
            <div style={{ display: "grid", gap: 12 }}>
              {creditBalances.map((cb) => {
                const info = AGENT_TYPE_INFO[cb.agentType as AgentType];
                return (
                  <div key={cb.agentType}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span>{info?.icon}</span>
                        <span style={{ fontSize: 13, fontWeight: 500 }}>{info?.name || cb.agentType}</span>
                      </div>
                      <span style={{ fontSize: 12, color: "var(--muted)" }}>
                        {cb.used.toLocaleString()} / {cb.limit.toLocaleString()}
                        {cb.purchasedCredits > 0 && (
                          <span style={{ color: "var(--brand)", marginLeft: 4 }}>
                            (+{cb.purchasedCredits.toLocaleString()} comprados)
                          </span>
                        )}
                      </span>
                    </div>
                    <div style={{ height: 6, background: "var(--surface-3)", borderRadius: 3 }}>
                      <div style={{
                        height: "100%",
                        width: `${Math.min(cb.percentage, 100)}%`,
                        background: cb.percentage > 80 ? "#ef4444" : "var(--brand)",
                        borderRadius: 3,
                        transition: "width 0.3s",
                      }} />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 2 }}>
                      <span className="muted">{cb.remaining.toLocaleString()} restantes</span>
                      <div style={{ display: "flex", gap: 8 }}>
                        {cb.subscriptionId && (
                          <button
                            onClick={() => buyTokens("tokens_10k", cb.subscriptionId)}
                            disabled={buyingTokens !== null}
                            style={{
                              background: "none", border: "none", color: "var(--brand)",
                              cursor: "pointer", fontSize: 11, fontWeight: 600, padding: 0,
                            }}
                          >
                            {buyingTokens === "tokens_10k" ? "Comprando..." : "Comprar +10k"}
                          </button>
                        )}
                        {cb.percentage > 80 && (
                          <a href="/planes" style={{ color: "#ef4444", textDecoration: "none", fontWeight: 600 }}>
                            Upgrade
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Addons activos */}
        {(activeAddons.length > 0 || pastDueAddons.length > 0 || cancellingAddons.length > 0) && (
          <div style={{ marginTop: 12, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>Agentes activos:</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {activeAddons.map((a) => {
                const info = ADDON_DISPLAY[a.plan];
                return (
                  <span key={a.id} style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    padding: "4px 10px", background: "var(--surface-3)", borderRadius: 6, fontSize: 13,
                  }}>
                    {info?.icon} {info?.name || a.plan}
                  </span>
                );
              })}
              {pastDueAddons.map((a) => {
                const info = ADDON_DISPLAY[a.plan];
                return (
                  <span key={a.id} style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    padding: "4px 10px", background: "#fbf0dd", borderRadius: 6, fontSize: 13, color: "var(--warm)",
                  }}>
                    {info?.icon} {info?.name || a.plan} ⚠️ pago pendiente
                  </span>
                );
              })}
              {cancellingAddons.map((a) => {
                const info = ADDON_DISPLAY[a.plan];
                return (
                  <span key={a.id} style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    padding: "4px 10px", background: "var(--surface-3)", borderRadius: 6, fontSize: 13,
                  }}>
                    {info?.icon} {info?.name || a.plan}
                    <span style={{ color: "#eab308", fontSize: 11 }}>(cancelando)</span>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <a href="/planes" className="btn btn-ghost" style={{ textDecoration: "none", fontSize: 13 }}>
            Cambiar plan
          </a>
          {(account?.status === "active" || account?.status === "past_due") && (
            <button className="btn btn-ghost" onClick={openPortal} style={{ fontSize: 13 }}>
              Gestionar facturación
            </button>
          )}
        </div>
      </div>

      {/* ── Stats de agentes ──────────────────────────────────── */}
      {stats && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 12, marginBottom: 20 }}>
          {(Object.keys(AGENT_TYPE_INFO) as AgentType[]).map((type) => {
            const info = AGENT_TYPE_INFO[type];
            const count = stats.by_type[type];
            return (
              <div key={type} className="card" style={{ padding: 16, textAlign: "center" }}>
                <div style={{ fontSize: 24 }}>{info.icon}</div>
                <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{count}</div>
                <div className="muted" style={{ fontSize: 12 }}>{info.name}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Agentes activos ───────────────────────────────────── */}
      <div className="card" style={{ padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, margin: 0 }}>Agentes Activos</h2>
          <a href="/agents" style={{ fontSize: 13, color: "var(--brand)", textDecoration: "none" }}>
            Ver todos →
          </a>
        </div>

        {agents.filter((a) => a.status === "active").length === 0 ? (
          <div style={{ textAlign: "center", padding: 30 }}>
            <p className="muted">No tienes agentes activos</p>
            {account?.status === "active" || account?.status === "past_due" ? (
              <a href="/agents/new" className="btn" style={{ marginTop: 12, textDecoration: "none" }}>
                Crear primer agente
              </a>
            ) : (
              <a href="/planes" className="btn" style={{ marginTop: 12, textDecoration: "none" }}>
                Elegir plan para empezar
              </a>
            )}
          </div>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {agents.filter((a) => a.status === "active").map((agent) => {
              const info = AGENT_TYPE_INFO[agent.type];
              const usagePercent = agent.usage_limit > 0
                ? Math.round((agent.usage_count / agent.usage_limit) * 100)
                : 0;

              return (
                <a
                  key={agent.id}
                  href={`/agents/${agent.id}`}
                  style={{
                    display: "flex", alignItems: "center", gap: 16,
                    padding: 16, background: "var(--surface-2)", borderRadius: 8,
                    textDecoration: "none", color: "var(--text)",
                  }}
                >
                  <div style={{
                    width: 40, height: 40, borderRadius: 8,
                    background: `${info.color}20`, display: "flex",
                    alignItems: "center", justifyContent: "center", fontSize: 20,
                  }}>
                    {info.icon}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{agent.name}</div>
                    <div className="muted" style={{ fontSize: 12 }}>{info.name}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 13 }}>{agent.usage_count} / {agent.usage_limit}</div>
                    <div className="muted" style={{ fontSize: 11 }}>usos</div>
                  </div>
                  <div style={{ width: 60, height: 6, background: "var(--surface-3)", borderRadius: 3 }}>
                    <div style={{
                      height: "100%", width: `${Math.min(usagePercent, 100)}%`,
                      background: usagePercent > 80 ? "#ef4444" : "var(--brand)", borderRadius: 3,
                    }} />
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Tickets de soporte pendientes ──────────────────────── */}
      {pendingTickets > 0 && (
        <div className="card" style={{ padding: 20, marginBottom: 20, border: "1px solid #f59e0b" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 20 }}>🎫</span>
              <h2 style={{ fontSize: 16, margin: 0 }}>Clientes esperando ayuda</h2>
              <span style={{
                padding: "2px 8px", borderRadius: 12, fontSize: 12, fontWeight: 600,
                background: "#f59e0b20", color: "#f59e0b",
              }}>
                {pendingTickets} pendiente{pendingTickets > 1 ? "s" : ""}
              </span>
            </div>
            <a href="/support-tickets" style={{ fontSize: 13, color: "var(--brand)", textDecoration: "none" }}>
              Ver todos →
            </a>
          </div>

          <div style={{ display: "grid", gap: 8 }}>
            {tickets.slice(0, 3).map((ticket) => (
              <div key={ticket.id} style={{
                display: "flex", justifyContent: "space-between", alignItems: "center",
                padding: 12, background: "var(--card)", borderRadius: 8,
              }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {ticket.customer_name || "Cliente anónimo"}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                    {ticket.customer_message.substring(0, 80)}...
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                    hace {Math.round((Date.now() - new Date(ticket.created_at).getTime()) / 60000)} min
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="btn btn-ghost"
                    onClick={async () => {
                      await fetch("/api/support-tickets", {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ ticket_id: ticket.id, status: "contacted" }),
                      });
                      load();
                    }}
                    style={{ fontSize: 11, padding: "4px 8px" }}
                  >
                    Contactado
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={async () => {
                      await fetch("/api/support-tickets", {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ ticket_id: ticket.id, status: "closed" }),
                      });
                      load();
                    }}
                    style={{ fontSize: 11, padding: "4px 8px" }}
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Accesos rápidos ───────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 20 }}>
        <a href="/leads" className="card" style={{ padding: 16, textDecoration: "none", textAlign: "center" }}>
          <div style={{ fontSize: 24 }}>📋</div>
          <div style={{ fontWeight: 600, marginTop: 8 }}>Pipeline</div>
          <div className="muted" style={{ fontSize: 12 }}>Ver leads capturados</div>
        </a>
        <a href="/settings" className="card" style={{ padding: 16, textDecoration: "none", textAlign: "center" }}>
          <div style={{ fontSize: 24 }}>⚙️</div>
          <div style={{ fontWeight: 600, marginTop: 8 }}>Configuración</div>
          <div className="muted" style={{ fontSize: 12 }}>Área de negocio</div>
        </a>
        <a href="/planes" className="card" style={{ padding: 16, textDecoration: "none", textAlign: "center" }}>
          <div style={{ fontSize: 24 }}>💎</div>
          <div style={{ fontWeight: 600, marginTop: 8 }}>Planes</div>
          <div className="muted" style={{ fontSize: 12 }}>Ver planes y addons</div>
        </a>
      </div>
    </div>
  );
}
