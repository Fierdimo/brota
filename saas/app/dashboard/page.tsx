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
  const [loading, setLoading] = useState(true);

  async function load() {
    const [agentsRes, accountRes, subsRes] = await Promise.all([
      fetch("/api/agents"),
      fetch("/api/me"),
      fetch("/api/subscriptions"),
    ]);

    const agentsData = await agentsRes.json();
    const accountData = await accountRes.json();
    const subsData = await subsRes.json();

    setAgents(agentsData.agents || []);
    setStats(agentsData.stats || null);
    setAccount(accountData.account || null);
    setSubscriptions(subsData.subscriptions || []);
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

  const activeBase = subscriptions.find(
    (s) => s.type === "base" && s.status === "active"
  );
  const activeAddons = subscriptions.filter(
    (s) => s.type === "addon" && s.status === "active"
  );

  if (loading) {
    return <div className="wrap"><p className="muted">Cargando...</p></div>;
  }

  return (
    <div className="wrap">
      <h1 style={{ marginBottom: 24 }}>Dashboard</h1>

      {/* Suscripción */}
      <div className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ fontSize: 14, color: "var(--muted)" }}>Plan actual</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>
              {activeBase ? PLAN_DISPLAY[activeBase.plan] || activeBase.plan : "Solo agentes independientes"}
            </div>
            {activeBase?.cancel_at_period_end && (
              <div style={{ fontSize: 12, color: "#eab308", marginTop: 4 }}>
                Se cancela el {new Date(activeBase.current_period_end!).toLocaleDateString("es")}
              </div>
            )}
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 14, color: "var(--muted)" }}>Uso este mes</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>
              {account?.usage_count || 0} <span style={{ fontSize: 14, color: "var(--muted)" }}>/ {account?.usage_limit || 0}</span>
            </div>
          </div>
        </div>

        {/* Addons */}
        {activeAddons.length > 0 && (
          <div style={{ marginTop: 12, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
            <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>Agentes activos:</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {activeAddons.map((a) => {
                const info = ADDON_DISPLAY[a.plan];
                return (
                  <span key={a.id} style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    padding: "4px 10px", background: "#1f2937", borderRadius: 6, fontSize: 13,
                  }}>
                    {info?.icon} {info?.name || a.plan}
                    {a.cancel_at_period_end && <span style={{ color: "#eab308", fontSize: 11 }}>(cancelando)</span>}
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
          {account?.status === "active" && (
            <button className="btn btn-ghost" onClick={openPortal} style={{ fontSize: 13 }}>
              Gestionar facturación
            </button>
          )}
        </div>
      </div>

      {/* Stats de agentes */}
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

      {/* Agentes activos */}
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
            <a href="/agents/new" className="btn" style={{ marginTop: 12, textDecoration: "none" }}>
              Crear primer agente
            </a>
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
                    padding: 16, background: "#11142a", borderRadius: 8,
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
                  <div style={{ width: 60, height: 6, background: "#1f2937", borderRadius: 3 }}>
                    <div style={{
                      height: "100%", width: `${Math.min(usagePercent, 100)}%`,
                      background: usagePercent > 80 ? "#ef4444" : "#3b82f6", borderRadius: 3,
                    }} />
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </div>

      {/* Accesos rápidos */}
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
