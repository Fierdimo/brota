"use client";

import { useState, useEffect } from "react";

type AgentType = "leadgen" | "support" | "content" | "research" | "invoice";
type AgentStatus = "inactive" | "active" | "paused";

type Agent = {
  id: string;
  type: AgentType;
  name: string;
  config: Record<string, unknown>;
  status: AgentStatus;
  usage_count: number;
  usage_limit: number;
  created_at: string;
};

type AgentStats = {
  total_agents: number;
  active_agents: number;
  total_usage: number;
  by_type: Record<AgentType, number>;
};

const AGENT_TYPE_INFO: Record<AgentType, { name: string; icon: string; description: string }> = {
  leadgen: { name: "LeadGen", icon: "🎯", description: "Captación automatizada de clientes" },
  support: { name: "Soporte", icon: "💬", description: "Atención al cliente por WhatsApp y web" },
  content: { name: "Contenido", icon: "📝", description: "Generación de contenido para redes" },
  research: { name: "Research", icon: "📊", description: "Análisis de mercado y reportes" },
  invoice: { name: "Invoice & Pay", icon: "💰", description: "Facturación y cobros automatizados" },
};

const STATUS_LABELS: Record<AgentStatus, string> = {
  active: "Activo",
  inactive: "Inactivo",
  paused: "Pausado",
};

const STATUS_COLORS: Record<AgentStatus, string> = {
  active: "#22c55e",
  inactive: "#6b7280",
  paused: "#eab308",
};

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [stats, setStats] = useState<AgentStats | null>(null);
  const [filter, setFilter] = useState<AgentType | "">("");
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/agents");
    const data = await res.json();
    setAgents(data.agents || []);
    setStats(data.stats || null);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleToggle(agentId: string) {
    setToggling(agentId);
    await fetch(`/api/agents/${agentId}/toggle`, { method: "POST" });
    await load();
    setToggling(null);
  }

  async function handleDelete(agentId: string) {
    if (!confirm("¿Eliminar este agente?")) return;
    await fetch(`/api/agents/${agentId}`, { method: "DELETE" });
    await load();
  }

  const filtered = filter
    ? agents.filter((a) => a.type === filter)
    : agents;

  return (
    <div className="wrap">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <h1>Mis Agentes</h1>
        <a href="/agents/new" className="btn" style={{ textDecoration: "none" }}>
          + Crear agente
        </a>
      </div>

      {/* Stats resumen */}
      {stats && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginBottom: 24 }}>
          <div className="card" style={{ textAlign: "center", padding: 16 }}>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{stats.total_agents}</div>
            <div className="muted" style={{ fontSize: 13 }}>Total agentes</div>
          </div>
          <div className="card" style={{ textAlign: "center", padding: 16 }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: "#22c55e" }}>{stats.active_agents}</div>
            <div className="muted" style={{ fontSize: 13 }}>Activos</div>
          </div>
          <div className="card" style={{ textAlign: "center", padding: 16 }}>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{stats.total_usage}</div>
            <div className="muted" style={{ fontSize: 13 }}>Usos totales</div>
          </div>
        </div>
      )}

      {/* Filtros */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span className="muted" style={{ fontSize: 13 }}>Filtrar:</span>
          <button
            className={`btn ${!filter ? "" : "btn-ghost"}`}
            onClick={() => setFilter("")}
            style={{ padding: "6px 12px", fontSize: 13 }}
          >
            Todos ({agents.length})
          </button>
          {(Object.keys(AGENT_TYPE_INFO) as AgentType[]).map((type) => (
            <button
              key={type}
              className={`btn ${filter === type ? "" : "btn-ghost"}`}
              onClick={() => setFilter(type)}
              style={{ padding: "6px 12px", fontSize: 13 }}
            >
              {AGENT_TYPE_INFO[type].icon} {AGENT_TYPE_INFO[type].name}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de agentes */}
      {loading ? (
        <p className="muted">Cargando...</p>
      ) : filtered.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: 40 }}>
          <p className="muted" style={{ fontSize: 18 }}>
            {filter ? "No hay agentes de este tipo" : "No tienes agentes aún"}
          </p>
          <p className="muted" style={{ marginTop: 8 }}>
            Crea tu primer agente para comenzar a automatizar tu negocio.
          </p>
          <a href="/agents/new" className="btn" style={{ marginTop: 16, textDecoration: "none" }}>
            Crear primer agente
          </a>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 16 }}>
          {filtered.map((agent) => {
            const info = AGENT_TYPE_INFO[agent.type];
            const usagePercent = agent.usage_limit > 0
              ? Math.round((agent.usage_count / agent.usage_limit) * 100)
              : 0;

            return (
              <div
                key={agent.id}
                className="card"
                style={{
                  padding: 20,
                  opacity: agent.status === "inactive" ? 0.7 : 1,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    <span style={{ fontSize: 32 }}>{info.icon}</span>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 16 }}>{agent.name}</div>
                      <div className="muted" style={{ fontSize: 13 }}>{info.name}</div>
                    </div>
                  </div>
                  <div
                    style={{
                      padding: "4px 10px",
                      borderRadius: 12,
                      fontSize: 12,
                      fontWeight: 500,
                      background: `${STATUS_COLORS[agent.status]}20`,
                      color: STATUS_COLORS[agent.status],
                    }}
                  >
                    {STATUS_LABELS[agent.status]}
                  </div>
                </div>

                <p className="muted" style={{ fontSize: 13, marginTop: 12, marginBottom: 12 }}>
                  {info.description}
                </p>

                {/* Uso */}
                {agent.usage_limit > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                      <span className="muted">Uso mensual</span>
                      <span>{agent.usage_count} / {agent.usage_limit}</span>
                    </div>
                    <div style={{ height: 6, background: "#1f2937", borderRadius: 3 }}>
                      <div
                        style={{
                          height: "100%",
                          width: `${Math.min(usagePercent, 100)}%`,
                          background: usagePercent > 80 ? "#ef4444" : "#3b82f6",
                          borderRadius: 3,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Acciones */}
                <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
                  <a
                    href={`/agents/${agent.id}`}
                    className="btn btn-ghost"
                    style={{ flex: 1, textAlign: "center", textDecoration: "none", fontSize: 13 }}
                  >
                    Configurar
                  </a>
                  <button
                    className={`btn ${agent.status === "active" ? "btn-ghost" : ""}`}
                    onClick={() => handleToggle(agent.id)}
                    disabled={toggling === agent.id}
                    style={{ fontSize: 13 }}
                  >
                    {toggling === agent.id ? "..." : agent.status === "active" ? "Pausar" : "Activar"}
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={() => handleDelete(agent.id)}
                    style={{ fontSize: 13, color: "#ef4444" }}
                  >
                    ✕
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
