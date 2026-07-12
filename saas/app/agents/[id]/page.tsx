"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";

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
  usage_percentage: number;
  created_at: string;
  last_active: string;
};

const AGENT_TYPE_INFO: Record<AgentType, { name: string; icon: string }> = {
  leadgen: { name: "LeadGen", icon: "🎯" },
  support: { name: "Soporte", icon: "💬" },
  content: { name: "Contenido", icon: "📝" },
  research: { name: "Research", icon: "📊" },
  invoice: { name: "Invoice & Pay", icon: "💰" },
};

// Configuración específica por tipo
function SupportConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Mensaje de bienvenida</label>
        <textarea
          value={(config.welcome_message as string) || ""}
          onChange={(e) => onChange({ ...config, welcome_message: e.target.value })}
          placeholder="¡Hola! ¿En qué puedo ayudarte?"
          rows={3}
          style={{ width: "100%", padding: 10, background: "#0d1020", border: "1px solid var(--line)", borderRadius: 6, color: "var(--text)", fontFamily: "inherit", resize: "vertical" }}
        />
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Horario de atención</label>
        <input
          type="text"
          value={(config.business_hours as string) || ""}
          onChange={(e) => onChange({ ...config, business_hours: e.target.value })}
          placeholder="Lun-Vie 9:00-18:00"
          style={{ width: "100%", padding: 10, background: "#0d1020", border: "1px solid var(--line)", borderRadius: 6, color: "var(--text)", fontFamily: "inherit" }}
        />
      </div>
      <div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={(config.auto_reply as boolean) || false}
            onChange={(e) => onChange({ ...config, auto_reply: e.target.checked })}
          />
          Respuesta automática fuera de horario
        </label>
      </div>
    </div>
  );
}

function ContentConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
  const platforms = (config.platforms as string[]) || [];
  const togglePlatform = (p: string) => {
    const next = platforms.includes(p) ? platforms.filter((x) => x !== p) : [...platforms, p];
    onChange({ ...config, platforms: next });
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Temas principales</label>
        <input
          type="text"
          value={(config.topics as string)?.join(", ") || ""}
          onChange={(e) => onChange({ ...config, topics: e.target.value.split(",").map((s) => s.trim()) })}
          placeholder="marketing, productos, tips"
          style={{ width: "100%", padding: 10, background: "#0d1020", border: "1px solid var(--line)", borderRadius: 6, color: "var(--text)", fontFamily: "inherit" }}
        />
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Tono</label>
        <select
          value={(config.tone as string) || "profesional"}
          onChange={(e) => onChange({ ...config, tone: e.target.value })}
          style={{ width: "100%", padding: 10, background: "#0d1020", border: "1px solid var(--line)", borderRadius: 6, color: "var(--text)", fontFamily: "inherit" }}
        >
          <option value="profesional">Profesional</option>
          <option value="casual">Casual</option>
          <option value="amigable">Amigable</option>
          <option value="formal">Formal</option>
        </select>
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Plataformas</label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {["instagram", "facebook", "linkedin", "tiktok", "twitter"].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => togglePlatform(p)}
              className={`btn ${platforms.includes(p) ? "" : "btn-ghost"}`}
              style={{ padding: "6px 12px", fontSize: 12, textTransform: "capitalize" }}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={(config.auto_publish as boolean) || false}
            onChange={(e) => onChange({ ...config, auto_publish: e.target.checked })}
          />
          Publicar automáticamente (sin revisión)
        </label>
      </div>
    </div>
  );
}

function ResearchConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Áreas de enfoque</label>
        <input
          type="text"
          value={(config.focus_areas as string)?.join(", ") || ""}
          onChange={(e) => onChange({ ...config, focus_areas: e.target.value.split(",").map((s) => s.trim()) })}
          placeholder="competidores, tendencias, precios"
          style={{ width: "100%", padding: 10, background: "#0d1020", border: "1px solid var(--line)", borderRadius: 6, color: "var(--text)", fontFamily: "inherit" }}
        />
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Competidores a monitorear</label>
        <input
          type="text"
          value={(config.competitors as string)?.join(", ") || ""}
          onChange={(e) => onChange({ ...config, competitors: e.target.value.split(",").map((s) => s.trim()) })}
          placeholder="competidor1.com, competitor2.com"
          style={{ width: "100%", padding: 10, background: "#0d1020", border: "1px solid var(--line)", borderRadius: 6, color: "var(--text)", fontFamily: "inherit" }}
        />
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Frecuencia de reportes</label>
        <select
          value={(config.report_frequency as string) || "semanal"}
          onChange={(e) => onChange({ ...config, report_frequency: e.target.value })}
          style={{ width: "100%", padding: 10, background: "#0d1020", border: "1px solid var(--line)", borderRadius: 6, color: "var(--text)", fontFamily: "inherit" }}
        >
          <option value="diario">Diario</option>
          <option value="semanal">Semanal</option>
          <option value="quincenal">Quincenal</option>
          <option value="mensual">Mensual</option>
        </select>
      </div>
    </div>
  );
}

function InvoiceConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Términos de pago (días)</label>
        <input
          type="number"
          value={(config.payment_terms as number) || 30}
          onChange={(e) => onChange({ ...config, payment_terms: Number(e.target.value) })}
          style={{ width: "100%", padding: 10, background: "#0d1020", border: "1px solid var(--line)", borderRadius: 6, color: "var(--text)", fontFamily: "inherit" }}
        />
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Días de recordatorio</label>
        <input
          type="text"
          value={(config.reminder_days as number[])?.join(", ") || "7, 3, 1"}
          onChange={(e) => onChange({ ...config, reminder_days: e.target.value.split(",").map((s) => Number(s.trim())) })}
          placeholder="7, 3, 1"
          style={{ width: "100%", padding: 10, background: "#0d1020", border: "1px solid var(--line)", borderRadius: 6, color: "var(--text)", fontFamily: "inherit" }}
        />
      </div>
      <div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={(config.auto_send as boolean) || false}
            onChange={(e) => onChange({ ...config, auto_send: e.target.checked })}
          />
          Enviar facturas automáticamente
        </label>
      </div>
    </div>
  );
}

function LeadGenConfig() {
  return (
    <div style={{ padding: 16, background: "#11142a", borderRadius: 8, fontSize: 13 }}>
      <p>El agente LeadGen se configura desde <a href="/settings" style={{ color: "var(--brand)" }}>Área de negocio</a>.</p>
      <p className="muted" style={{ marginTop: 8 }}>
        Define tu giro, ciudad, objetivos y umbrales de fit score para que el agente capture los mejores leads.
      </p>
    </div>
  );
}

export default function AgentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [agent, setAgent] = useState<Agent | null>(null);
  const [stats, setStats] = useState<AgentStats | null>(null);
  const [config, setConfig] = useState<Record<string, unknown>>({});
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    const res = await fetch(`/api/agents/${id}`);
    if (!res.ok) {
      router.push("/agents");
      return;
    }
    const data = await res.json();
    setAgent(data.agent);
    setConfig(data.agent.config || {});
    setName(data.agent.name);

    const statsRes = await fetch(`/api/agents/${id}/stats`);
    const statsData = await statsRes.json();
    setStats(statsData);

    setLoading(false);
  }

  useEffect(() => {
    load();
  }, [id]);

  async function handleSave() {
    setSaving(true);
    setMessage("");

    const res = await fetch(`/api/agents/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, config }),
    });

    if (res.ok) {
      setMessage("Guardado correctamente");
    } else {
      setMessage("Error al guardar");
    }

    setSaving(false);
  }

  async function handleToggle() {
    setToggling(true);
    const res = await fetch(`/api/agents/${id}/toggle`, { method: "POST" });
    const data = await res.json();
    if (agent) {
      setAgent({ ...agent, status: data.status });
    }
    setToggling(false);
  }

  if (loading) {
    return <div className="wrap"><p className="muted">Cargando...</p></div>;
  }

  if (!agent) {
    return <div className="wrap"><p className="muted">Agente no encontrado</p></div>;
  }

  const info = AGENT_TYPE_INFO[agent.type];

  return (
    <div className="wrap" style={{ maxWidth: 700, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 }}>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <span style={{ fontSize: 40 }}>{info.icon}</span>
          <div>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{
                fontSize: 20,
                fontWeight: 700,
                background: "transparent",
                border: "none",
                color: "var(--text)",
                fontFamily: "inherit",
                padding: 0,
              }}
            />
            <div className="muted" style={{ fontSize: 14 }}>{info.name}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            className={`btn ${agent.status === "active" ? "btn-ghost" : ""}`}
            onClick={handleToggle}
            disabled={toggling}
          >
            {toggling ? "..." : agent.status === "active" ? "Pausar" : "Activar"}
          </button>
          <a href="/agents" className="btn btn-ghost" style={{ textDecoration: "none" }}>
            ← Volver
          </a>
        </div>
      </div>

      {/* Stats */}
      {stats && (
        <div className="card" style={{ padding: 16, marginBottom: 20 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, textAlign: "center" }}>
            <div>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{agent.usage_count}</div>
              <div className="muted" style={{ fontSize: 12 }}>Usos este mes</div>
            </div>
            <div>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{agent.usage_limit}</div>
              <div className="muted" style={{ fontSize: 12 }}>Límite mensual</div>
            </div>
            <div>
              <div style={{ fontSize: 24, fontWeight: 700 }}>{stats.usage_percentage}%</div>
              <div className="muted" style={{ fontSize: 12 }}>Uso</div>
            </div>
          </div>
        </div>
      )}

      {/* Configuración */}
      <div className="card" style={{ padding: 20 }}>
        <h2 style={{ fontSize: 16, marginBottom: 16 }}>Configuración</h2>

        {agent.type === "leadgen" && <LeadGenConfig />}
        {agent.type === "support" && <SupportConfig config={config} onChange={setConfig} />}
        {agent.type === "content" && <ContentConfig config={config} onChange={setConfig} />}
        {agent.type === "research" && <ResearchConfig config={config} onChange={setConfig} />}
        {agent.type === "invoice" && <InvoiceConfig config={config} onChange={setConfig} />}

        {message && (
          <div
            style={{
              marginTop: 16,
              padding: 10,
              background: message.includes("Error") ? "#3b1c1c" : "#1c3b1c",
              borderRadius: 6,
              fontSize: 13,
            }}
          >
            {message}
          </div>
        )}

        <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
          <button className="btn" onClick={handleSave} disabled={saving}>
            {saving ? "Guardando..." : "Guardar cambios"}
          </button>
        </div>
      </div>
    </div>
  );
}
