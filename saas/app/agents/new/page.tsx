"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Card, Button, ButtonLink, Badge, Banner, IconBox, Icon, PageHeader, PageSkeleton,
} from "@/components/ui";
import { AGENT_TYPES, agentMeta, type AgentType } from "@/lib/agent-meta";

/** Lo que cada tipo sabe hacer. El nombre, icono y color salen de AGENT_META. */
const AGENT_FEATURES: Record<AgentType, string[]> = {
  leadgen: [
    "Extracción de negocios de Google Maps",
    "Análisis de fit score con IA",
    "Detección de pain points",
    "Pipeline de ventas automático",
  ],
  support: [
    "Respuestas automáticas con IA",
    "Base de conocimiento personalizada",
    "Escalación a humano",
    "Horario de atención configurable",
  ],
  content: [
    "Generación de posts con IA",
    "Programación de publicaciones",
    "Multi-plataforma",
    "Calendario de contenido",
  ],
  research: [
    "Análisis de competencia",
    "Reportes de mercado",
    "Tendencias del sector",
    "Oportunidades de negocio",
  ],
  invoice: [
    "Generación de facturas",
    "Recordatorios de pago",
    "Conciliación bancaria",
    "Reportes financieros",
  ],
};

// Mapa agente → addon requerido (null = requiere plan base)
const AGENT_ADDON_MAP: Record<AgentType, string | null> = {
  leadgen: null,
  support: "support",
  content: "content",
  research: "research",
  invoice: "invoice",
};

const ADDON_NAMES: Record<string, string> = {
  support: "Soporte",
  content: "Contenido",
  research: "Research",
  invoice: "Invoice & Pay",
};

type Subscription = {
  id: string;
  type: string;
  plan: string;
  status: string;
  current_period_end: string | null;
};

const STEPS = ["Tipo", "Nombre", "Confirmar"] as const;

export default function NewAgentPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedType, setSelectedType] = useState<AgentType | "">("");
  const [name, setName] = useState("");
  const [config] = useState<Record<string, unknown>>({});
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
          !!s.current_period_end &&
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
    return `Requiere el agente ${ADDON_NAMES[requiredAddon]}`;
  }

  async function handleCreate() {
    if (!selectedType || !name) {
      setError("Elegí un tipo y escribí un nombre");
      return;
    }
    setLoading(true);
    setError("");

    const res = await fetch("/api/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: selectedType, name, config }),
    });
    const data = await res.json();

    if (!res.ok) {
      setError(data.error || "Error creando agente");
      setLoading(false);
      return;
    }
    router.push(`/agents/${data.agent.id}`);
  }

  if (loadingSubs) return <PageSkeleton />;

  const selectedMeta = selectedType ? agentMeta(selectedType) : null;

  return (
    <div className="wrap wrap-narrow stack-lg">
      <PageHeader
        title="Crear nuevo agente"
        subtitle="Tres pasos: elegís el tipo, le ponés nombre y lo confirmás."
        breadcrumb={[{ label: "Mis agentes", href: "/agents" }]}
      />

      {/* Pasos con etiqueta. Tres barras sin texto no dicen en cuál estás
          ni cuánto falta; con nombre, el progreso se lee de un vistazo. */}
      <ol className="steps">
        {STEPS.map((label, i) => {
          const n = (i + 1) as 1 | 2 | 3;
          const state = step === n ? "is-current" : step > n ? "is-done" : "";
          return (
            <li key={label} className={`step ${state}`}>
              <span className="step-marker">
                {step > n ? <Icon name="check" size={12} strokeWidth={2.6} /> : n}
              </span>
              <span className="step-label">{label}</span>
            </li>
          );
        })}
      </ol>

      {!hasAccessToType("leadgen") && (
        <Banner
          tone="info"
          title="Sin suscripción activa"
          action={<ButtonLink href="/planes" size="sm" variant="ghost">Ver planes</ButtonLink>}
        >
          Algunos tipos de agente requieren un plan base o un agente independiente.
        </Banner>
      )}

      {/* ── Paso 1: tipo ────────────────────────────────────────────────── */}
      {step === 1 && (
        <div className="stack">
          <h2>¿Qué tipo de agente necesitás?</h2>

          <div className="stack">
            {AGENT_TYPES.map((type) => {
              const meta = agentMeta(type);
              const isSelected = selectedType === type;
              // "Próximamente" gana sobre la falta de suscripción: no tiene
              // sentido mandar a contratar un addon que no se puede comprar.
              const comingSoon = !meta.available;
              const hasAccess = !comingSoon && hasAccessToType(type);

              return (
                <button
                  key={type}
                  onClick={() => hasAccess && setSelectedType(type)}
                  disabled={!hasAccess}
                  aria-pressed={isSelected}
                  className={`choice ${isSelected ? "is-selected" : ""}`}
                >
                  <IconBox name={meta.icon} accent={meta.accent} tint={meta.tint} size="lg" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cluster-between">
                      <span className="cluster" style={{ gap: "var(--sp-2)" }}>
                        <span className="strong" style={{ fontSize: "var(--fs-md)" }}>{meta.name}</span>
                        {comingSoon && <Badge tone="outline" icon="clock">Próximamente</Badge>}
                      </span>
                      {isSelected && <Icon name="checkCircle" size={17} style={{ color: "var(--brand)" }} />}
                    </div>
                    <div className="text-sm muted">{meta.description}</div>

                    <ul className="feature-list">
                      {AGENT_FEATURES[type].map((f) => (
                        <li key={f}>
                          <Icon name="check" size={12} strokeWidth={2.4} />
                          {f}
                        </li>
                      ))}
                    </ul>

                    {!hasAccess && !comingSoon && (
                      <div style={{ marginTop: "var(--sp-3)" }}>
                        <Badge tone="warn" icon="alert">{getMissingPlanLabel(type)}</Badge>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <Button
            block
            iconRight="arrowRight"
            onClick={() => selectedType && setStep(2)}
            disabled={!selectedType}
          >
            Continuar
          </Button>
        </div>
      )}

      {/* ── Paso 2: nombre ──────────────────────────────────────────────── */}
      {step === 2 && (
        <Card className="stack">
          <div>
            <h2>¿Cómo se va a llamar?</h2>
            <p className="muted text-sm" style={{ marginTop: 2 }}>
              Un nombre que reconozcas después, cuando tengas varios.
            </p>
          </div>

          <div className="field">
            <label htmlFor="agent-name">Nombre del agente</label>
            <input
              id="agent-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={selectedMeta ? `Ej: ${selectedMeta.name} de mi negocio` : "Nombre del agente"}
              autoFocus
              onKeyDown={(e) => { if (e.key === "Enter" && name) setStep(3); }}
            />
            <div className="field-hint">
              Ejemplos: «Soporte Restaurante», «LeadGen Contadores», «Blog semanal».
            </div>
          </div>

          <div className="cluster" style={{ flexWrap: "nowrap" }}>
            <Button variant="ghost" block icon="chevronRight" onClick={() => setStep(1)}
              className="btn-back">
              Atrás
            </Button>
            <Button block iconRight="arrowRight" onClick={() => name && setStep(3)} disabled={!name}>
              Continuar
            </Button>
          </div>
        </Card>
      )}

      {/* ── Paso 3: confirmar ───────────────────────────────────────────── */}
      {step === 3 && selectedMeta && (
        <div className="stack">
          <h2>Confirmar creación</h2>

          <Card accent={selectedMeta.accent} className="cluster" style={{ gap: "var(--sp-4)", flexWrap: "nowrap" }}>
            <IconBox name={selectedMeta.icon} accent={selectedMeta.accent} tint={selectedMeta.tint} size="lg" />
            <div style={{ minWidth: 0 }}>
              <div className="strong" style={{ fontSize: "var(--fs-md)" }}>{name}</div>
              <div className="text-sm muted">{selectedMeta.name}</div>
            </div>
          </Card>

          <p className="text-sm muted">
            Se va a crear inactivo. Vas a poder ajustar su prompt, documentos y canales
            antes de activarlo.
          </p>

          {error && <Banner tone="danger" title={error} />}

          <div className="cluster" style={{ flexWrap: "nowrap" }}>
            <Button variant="ghost" block icon="chevronRight" onClick={() => setStep(2)}
              className="btn-back">
              Atrás
            </Button>
            <Button block icon="plus" onClick={handleCreate} loading={loading}>
              Crear agente
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
