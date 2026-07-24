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
};

type Subscription = {
  id: string;
  plan: string;
  status: string;
  current_period_end: string | null;
};

const STEPS = ["Tipo", "Encargo", "Confirmar"] as const;

export default function NewAgentPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedType, setSelectedType] = useState<AgentType | "">("");
  const [name, setName] = useState("");
  const [brief, setBrief] = useState("");
  const [config] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Una sola suscripción habilita los tres tipos: ya no hay acceso por tipo.
  const [hasSub, setHasSub] = useState(false);
  const [tiposDisponibles, setTiposDisponibles] = useState<AgentType[]>([...AGENT_TYPES]);
  const [loadingSubs, setLoadingSubs] = useState(true);

  useEffect(() => {
    fetch("/api/subscriptions")
      .then((r) => r.json())
      .then((data) => setHasSub(!!data.active))
      .finally(() => setLoadingSubs(false));

    // Qué tipos se pueden crear lo decide el server: el flag de Contenido vive
    // ahí, y duplicarlo en el cliente lo dejaría desincronizado.
    fetch("/api/agents")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.selectableTypes) setTiposDisponibles(d.selectableTypes); })
      .catch(() => {});
  }, []);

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
      body: JSON.stringify({ type: selectedType, name, brief, config }),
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
        subtitle="Tres pasos: elegís el tipo, contás de qué se encarga y lo confirmás."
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

      {!hasSub && (
        <Banner
          tone="info"
          title="Sin suscripción activa"
          action={<ButtonLink href="/planes" size="sm" variant="ghost">Ver planes</ButtonLink>}
        >
          Con una suscripción creás todos los agentes que quieras, de los tres tipos.
        </Banner>
      )}

      {/* ── Paso 1: tipo ────────────────────────────────────────────────── */}
      {step === 1 && (
        <div className="stack">
          <h2>¿Qué tipo de agente necesitás?</h2>

          <div className="stack">
            {tiposDisponibles.map((type) => {
              const meta = agentMeta(type);
              const isSelected = selectedType === type;
              const hasAccess = hasSub;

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

                    {!hasAccess && (
                      <div style={{ marginTop: "var(--sp-3)" }}>
                        <Badge tone="warn" icon="alert">Requiere suscripción</Badge>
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
            <h2>¿De qué se encarga?</h2>
            <p className="muted text-sm" style={{ marginTop: 2 }}>
              Cada agente es una campaña. Podés tener varios del mismo tipo, cada uno
              con su encargo.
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
              Ejemplos: «LeadGen promo 2x1», «Soporte PQR», «Contenido TikTok».
            </div>
          </div>

          {/* El brief es lo que distingue a ESTA campaña de otra del mismo tipo.
              Sin esto, dos agentes de contenido del mismo negocio generarían lo
              mismo: el prompt y el conocimiento que reciben son idénticos. */}
          <div className="field">
            <label htmlFor="agent-brief">Encargo de esta campaña</label>
            <textarea
              id="agent-brief"
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              rows={4}
              placeholder="ej: Promoción 2x1 en cafés, vigente hasta el 30. El gancho es el precio; apuntamos a oficinas del norte."
              style={{ resize: "vertical" }}
            />
            <div className="field-hint">
              Lo que este agente tiene que saber y que no vale para los demás. Los datos
              del negocio y sus documentos ya los comparten todos — esto es lo propio.
              Podés dejarlo vacío y completarlo después.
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
              {brief.trim() && (
                <div className="text-sm secondary" style={{ marginTop: 6 }}>{brief}</div>
              )}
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
