"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

type AgentType = "leadgen" | "support" | "content" | "research" | "invoice";

const AGENT_OPTIONS: Record<AgentType, { name: string; icon: string; description: string; features: string[] }> = {
  leadgen: {
    name: "LeadGen",
    icon: "🎯",
    description: "Captación automatizada de clientes potenciales",
    features: ["Extracción de negocios de Google Maps", "Análisis de fit score con IA", "Detección de pain points", "Pipeline de ventas automático"],
  },
  support: {
    name: "Soporte",
    icon: "💬",
    description: "Atención al cliente por WhatsApp y web",
    features: ["Respuestas automáticas con IA", "Base de conocimiento personalizada", "Escalación a humano", "Horario de atención configurable"],
  },
  content: {
    name: "Contenido",
    icon: "📝",
    description: "Generación y publicación de contenido para redes",
    features: ["Generación de posts con IA", "Programación de publicaciones", "Multi-plataforma", "Calendario de contenido"],
  },
  research: {
    name: "Research",
    icon: "📊",
    description: "Análisis de mercado y reportes competitivos",
    features: ["Análisis de competencia", "Reportes de mercado", "Tendencias del sector", "Oportunidades de negocio"],
  },
  invoice: {
    name: "Invoice & Pay",
    icon: "💰",
    description: "Facturación y cobros automatizados",
    features: ["Generación de facturas", "Recordatorios de pago", "Conciliación bancaria", "Reportes financieros"],
  },
};

// Mapa agente → addon requerido (null = requiere plan base)
const AGENT_ADDON_MAP: Record<AgentType, string | null> = {
  leadgen: null,
  support: "support",
  content: "content",
  research: "research",
  invoice: "invoice",
};

type Subscription = {
  id: string;
  type: string;
  plan: string;
  status: string;
  current_period_end: string | null;
};

export default function NewAgentPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedType, setSelectedType] = useState<AgentType | "">("");
  const [name, setName] = useState("");
  const [config, setConfig] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(true);

  useEffect(() => {
    fetch("/api/subscriptions")
      .then((r) => r.json())
      .then((data) => {
        setSubscriptions(data.subscriptions || []);
        setLoadingSubs(false);
      });
  }, []);

  const isDev = process.env.NODE_ENV !== "production";

  function hasAccessToType(type: AgentType): boolean {
    const requiredAddon = AGENT_ADDON_MAP[type];
    return subscriptions.some((s) => {
      const isActive =
        s.status === "active" ||
        s.status === "trialing" ||
        (isDev && s.status === "past_due") ||
        (s.status === "past_due" &&
          s.current_period_end &&
          new Date(s.current_period_end) > new Date());
      if (!isActive) return false;
      if (requiredAddon === null && s.type === "base") return true;
      if (requiredAddon !== null && s.type === "addon" && s.plan === requiredAddon) return true;
      return false;
    });
  }

  function getMissingPlanLabel(type: AgentType): string {
    const requiredAddon = AGENT_ADDON_MAP[type];
    if (requiredAddon === null) return "Requiere plan base (Starter, Growth o Enterprise)";
    const addonNames: Record<string, string> = {
      support: "Soporte",
      content: "Contenido",
      research: "Research",
      invoice: "Invoice & Pay",
    };
    return `Requiere addon: ${addonNames[requiredAddon]}`;
  }

  async function handleCreate() {
    if (!selectedType || !name) {
      setError("Selecciona un tipo y escribe un nombre");
      return;
    }

    setLoading(true);
    setError("");

    const res = await fetch("/api/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: selectedType,
        name,
        config,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      setError(data.error || "Error creando agente");
      setLoading(false);
      return;
    }

    router.push(`/agents/${data.agent.id}`);
  }

  if (loadingSubs) {
    return <div className="wrap" style={{ maxWidth: 600, margin: "0 auto" }}><p className="muted">Cargando...</p></div>;
  }

  return (
    <div className="wrap" style={{ maxWidth: 600, margin: "0 auto" }}>
      <h1 style={{ marginBottom: 24 }}>Crear nuevo agente</h1>

      {/* Warning sin suscripción */}
      {!hasAccessToType("leadgen") && (
        <div style={{
          padding: "12px 16px", marginBottom: 20, borderRadius: 8,
          background: "#e8f1fa", border: "1px solid #bcd9f0",
        }}>
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
            <strong style={{ color: "var(--cold)" }}>Sin suscripción activa.</strong>{" "}
            Algunos tipos de agente requieren un plan o addon específico.
          </div>
          <a href="/planes" style={{ color: "var(--cold)", textDecoration: "none", fontWeight: 600, fontSize: 13 }}>
            Ver planes →
          </a>
        </div>
      )}

      {/* Progress */}
      <div style={{ display: "flex", gap: 8, marginBottom: 32 }}>
        {[1, 2, 3].map((s) => (
          <div
            key={s}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              background: step >= s ? "var(--brand)" : "var(--surface-3)",
            }}
          />
        ))}
      </div>

      {/* Step 1: Seleccionar tipo */}
      {step === 1 && (
        <div>
          <h2 style={{ marginBottom: 16, fontSize: 18 }}>¿Qué tipo de agente necesitas?</h2>
          <div style={{ display: "grid", gap: 12 }}>
            {(Object.keys(AGENT_OPTIONS) as AgentType[]).map((type) => {
              const opt = AGENT_OPTIONS[type];
              const isSelected = selectedType === type;
              const hasAccess = hasAccessToType(type);
              return (
                <button
                  key={type}
                  onClick={() => hasAccess && setSelectedType(type)}
                  disabled={!hasAccess}
                  style={{
                    display: "flex",
                    gap: 16,
                    alignItems: "flex-start",
                    padding: 16,
                    background: isSelected ? "var(--brand-tint)" : "var(--card)",
                    border: `2px solid ${isSelected ? "var(--brand)" : "var(--line)"}`,
                    borderRadius: 8,
                    cursor: hasAccess ? "pointer" : "not-allowed",
                    textAlign: "left",
                    width: "100%",
                    fontFamily: "inherit",
                    color: "var(--text)",
                    opacity: hasAccess ? 1 : 0.5,
                  }}
                >
                  <span style={{ fontSize: 32 }}>{opt.icon}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 16 }}>{opt.name}</div>
                    <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>{opt.description}</div>
                    <ul style={{ margin: "8px 0 0 0", padding: "0 0 0 16px", fontSize: 12, color: "var(--muted)" }}>
                      {opt.features.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                    {!hasAccess && (
                      <div style={{
                        marginTop: 8, padding: "4px 8px", borderRadius: 4,
                        background: "#fbf0dd", color: "var(--warm)", fontSize: 11,
                        display: "inline-block",
                      }}>
                        🔒 {getMissingPlanLabel(type)}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          <button
            className="btn"
            onClick={() => selectedType && setStep(2)}
            disabled={!selectedType}
            style={{ marginTop: 20, width: "100%" }}
          >
            Continuar
          </button>
        </div>
      )}

      {/* Step 2: Nombre */}
      {step === 2 && (
        <div>
          <h2 style={{ marginBottom: 16, fontSize: 18 }}>¿Cómo se llamará tu agente?</h2>
          <p className="muted" style={{ marginBottom: 12, fontSize: 13 }}>
            Ejemplo: &quot;Mi LeadGen&quot;, &quot;Soporte Restaurante&quot;, &quot;Blog Posts&quot;
          </p>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre del agente"
            style={{
              width: "100%",
              padding: "12px 16px",
              background: "var(--card)",
              border: "1px solid var(--line-strong)",
              borderRadius: 8,
              color: "var(--text)",
              fontSize: 16,
              fontFamily: "inherit",
              boxSizing: "border-box",
            }}
          />
          <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
            <button className="btn btn-ghost" onClick={() => setStep(1)} style={{ flex: 1 }}>
              ← Atrás
            </button>
            <button className="btn" onClick={() => name && setStep(3)} disabled={!name} style={{ flex: 1 }}>
              Continuar
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Confirmar */}
      {step === 3 && (
        <div>
          <h2 style={{ marginBottom: 16, fontSize: 18 }}>Confirmar creación</h2>
          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
              <span style={{ fontSize: 32 }}>{AGENT_OPTIONS[selectedType as AgentType]?.icon}</span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 16 }}>{name}</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  {AGENT_OPTIONS[selectedType as AgentType]?.name}
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div style={{ padding: 12, background: "#fbeae8", borderRadius: 8, marginBottom: 16, fontSize: 13 }}>
              {error}
            </div>
          )}

          <div style={{ display: "flex", gap: 12 }}>
            <button className="btn btn-ghost" onClick={() => setStep(2)} style={{ flex: 1 }}>
              ← Atrás
            </button>
            <button className="btn" onClick={handleCreate} disabled={loading} style={{ flex: 1 }}>
              {loading ? "Creando..." : "Crear agente"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
