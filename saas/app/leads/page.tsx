"use client";

import { useState, useEffect } from "react";
import {
  Card, Badge, EmptyState, Icon, PageHeader, ButtonLink, Stat, Skeleton,
} from "@/components/ui";

type Lead = {
  id: string;
  nombre: string;
  industria: string | null;
  ciudad: string | null;
  web: string | null;
  telefono: string | null;
  notas: string | null;
  fit_score: number;
  fit_label: string;
  pain_points: string[] | null;
  reasoning: string | null;
  opportunity_type: string | null;
  opportunity_detail: string | null;
  estimated_value: number | null;
  pipeline_state: string;
  source: string;
  delivered_to: string[];
  created_at: string;
};

const STATES = ["nuevo", "contactado", "agendado", "cerrado_ganado", "cerrado_perdido"] as const;
type State = (typeof STATES)[number];

type Tone = "neutral" | "success" | "warn" | "danger" | "info" | "brand" | "outline";

const STATE_META: Record<State, { label: string; short: string; tone: Tone; accent: string }> = {
  nuevo: { label: "Nuevo", short: "Nuevos", tone: "info", accent: "var(--info)" },
  contactado: { label: "Contactado", short: "Contactados", tone: "brand", accent: "var(--brand)" },
  agendado: { label: "Agendado / Cotizado", short: "Agendados", tone: "warn", accent: "var(--warn)" },
  cerrado_ganado: { label: "Cerrado ganado", short: "Ganados", tone: "success", accent: "var(--success)" },
  cerrado_perdido: { label: "Cerrado perdido", short: "Perdidos", tone: "outline", accent: "var(--faint)" },
};

/** El fit venía como emoji de clima (🔥🌤️❄️). Un punto de color con etiqueta
 *  se lee igual de rápido y no cambia de forma según el sistema operativo. */
const FIT_META: Record<string, { tone: Tone; accent: string }> = {
  caliente: { tone: "danger", accent: "var(--danger)" },
  tibio: { tone: "warn", accent: "var(--warn)" },
  frío: { tone: "info", accent: "var(--info)" },
};

const money = (n: number) => `$${n.toLocaleString("es-CO")}`;

export default function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [filter, setFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    const params = new URLSearchParams();
    if (filter) params.set("state", filter);
    const res = await fetch(`/api/leads?${params}`);
    const data = await res.json();
    setLeads(data.leads || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, [filter]);

  async function changeState(leadId: string, state: string) {
    // Optimista: el select ya se movió en pantalla, esperar el round-trip para
    // repintarlo hace sentir lenta una acción que se repite decenas de veces.
    setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, pipeline_state: state } : l)));
    await fetch("/api/leads/state", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lead_id: leadId, state }),
    });
    load();
  }

  const groups = STATES.reduce((acc, s) => {
    acc[s] = leads.filter((l) => l.pipeline_state === s);
    return acc;
  }, {} as Record<State, Lead[]>);

  const openValue = leads
    .filter((l) => l.pipeline_state !== "cerrado_perdido" && l.estimated_value)
    .reduce((sum, l) => sum + (l.estimated_value || 0), 0);
  const wonValue = groups.cerrado_ganado
    ?.reduce((sum, l) => sum + (l.estimated_value || 0), 0) ?? 0;
  const hot = leads.filter((l) => l.fit_label === "caliente").length;

  return (
    <div className="wrap stack-lg">
      <PageHeader
        title="Pipeline de leads"
        subtitle="Prospectos capturados por el agente LeadGen."
        action={
          <ButtonLink href="/settings" variant="ghost" icon="settings">
            Configurar área
          </ButtonLink>
        }
      />

      {/* El resumen estaba al final de la página: había que pasar todos los
          leads para ver el valor del pipeline, que es el número que importa. */}
      {leads.length > 0 && (
        <div className="grid-auto" style={{ ["--min" as string]: "190px" }}>
          <Stat
            label="Valor en pipeline"
            value={money(openValue)}
            meta="oportunidades abiertas"
            icon="trendingUp" accent="var(--brand)" tint="var(--brand-tint)"
          />
          <Stat
            label="Ganado"
            value={money(wonValue)}
            meta={`${groups.cerrado_ganado?.length || 0} cerrados`}
            icon="checkCircle" accent="var(--success)" tint="var(--success-tint)"
          />
          <Stat
            label="Leads calientes"
            value={hot}
            meta={`de ${leads.length} totales`}
            icon="zap" accent="var(--danger)" tint="var(--danger-tint)"
          />
          <Stat
            label="Sin contactar"
            value={groups.nuevo?.length || 0}
            meta="esperando primer contacto"
            icon="inbox" accent="var(--info)" tint="var(--info-tint)"
          />
        </div>
      )}

      <div className="cluster" style={{ gap: "var(--sp-2)" }}>
        <FilterChip active={!filter} onClick={() => setFilter("")} count={leads.length}>
          Todos
        </FilterChip>
        {STATES.map((s) => (
          <FilterChip
            key={s}
            active={filter === s}
            onClick={() => setFilter(s)}
            count={groups[s]?.length || 0}
            dot={STATE_META[s].accent}
          >
            {STATE_META[s].short}
          </FilterChip>
        ))}
      </div>

      {loading ? (
        <div className="grid-auto" style={{ ["--min" as string]: "290px" }}>
          {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} height={190} radius={15} />)}
        </div>
      ) : leads.length === 0 ? (
        <Card>
          <EmptyState
            icon="pipeline"
            title={filter ? "Sin leads en este estado" : "Todavía no hay leads"}
            text={
              filter
                ? "Probá con otro estado del pipeline."
                : "Configurá tu área de negocio y dejá que el agente LeadGen extraiga tus primeros prospectos."
            }
            action={
              filter
                ? <button className="btn btn-ghost" onClick={() => setFilter("")}>Ver todos</button>
                : <ButtonLink href="/settings" icon="settings">Configurar área</ButtonLink>
            }
          />
        </Card>
      ) : (
        <div className="grid-auto" style={{ ["--min" as string]: "290px" }}>
          {leads.map((lead) => {
            const fit = FIT_META[lead.fit_label] ?? { tone: "outline" as Tone, accent: "var(--muted)" };
            const state = STATE_META[lead.pipeline_state as State];

            return (
              <Card key={lead.id} accent={fit.accent} className="stack-sm">
                <div className="cluster-between" style={{ alignItems: "flex-start" }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="strong truncate" style={{ fontSize: "var(--fs-md)" }}>
                      {lead.nombre}
                    </div>
                    {(lead.industria || lead.ciudad) && (
                      <div className="text-sm muted truncate">
                        {[lead.industria, lead.ciudad].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </div>
                  <Badge tone={fit.tone}>{lead.fit_score}/100</Badge>
                </div>

                {(lead.opportunity_detail || lead.estimated_value) && (
                  <div className="quote" style={{ borderLeftColor: "var(--brand)" }}>
                    {lead.opportunity_detail && (
                      <div className="text-sm">{lead.opportunity_detail}</div>
                    )}
                    {lead.estimated_value && (
                      <div className="strong tnum" style={{ marginTop: 2, color: "var(--brand)" }}>
                        {money(lead.estimated_value)} USD
                      </div>
                    )}
                  </div>
                )}

                {(lead.web || lead.telefono) && (
                  <div className="stack-sm text-sm muted" style={{ gap: 3 }}>
                    {lead.web && (
                      <a
                        href={lead.web.startsWith("http") ? lead.web : `https://${lead.web}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cluster truncate"
                        style={{ gap: 6, color: "var(--muted)" }}
                      >
                        <Icon name="externalLink" size={13} />
                        <span className="truncate">{lead.web}</span>
                      </a>
                    )}
                    {lead.telefono && (
                      <span className="cluster" style={{ gap: 6 }}>
                        <Icon name="messageSquare" size={13} />
                        {lead.telefono}
                      </span>
                    )}
                  </div>
                )}

                {lead.reasoning && (
                  <p className="text-sm faint clamp-2" style={{ fontStyle: "italic" }}>
                    {lead.reasoning}
                  </p>
                )}

                <div>
                  <label className="text-xs faint" style={{ marginBottom: 3 }}>Estado</label>
                  <select
                    value={lead.pipeline_state}
                    onChange={(e) => changeState(lead.id, e.target.value)}
                    className="text-sm"
                    style={{ borderLeft: `3px solid ${state?.accent ?? "var(--line)"}` }}
                  >
                    {STATES.map((s) => (
                      <option key={s} value={s}>{STATE_META[s].label}</option>
                    ))}
                  </select>
                </div>

                <div className="cluster-between text-xs faint">
                  <span>
                    {new Date(lead.created_at).toLocaleDateString("es-CO", {
                      day: "numeric", month: "short",
                    })}
                  </span>
                  {lead.delivered_to?.length > 0 && (
                    <span className="cluster" style={{ gap: 4 }}>
                      <Icon name="send" size={11} />
                      {lead.delivered_to.join(", ")}
                    </span>
                  )}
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
  children, active, count, dot, onClick,
}: {
  children: React.ReactNode;
  active: boolean;
  count: number;
  dot?: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`btn btn-sm ${active ? "" : "btn-ghost"}`}
      style={{ borderRadius: "var(--radius-full)", paddingInline: 12 }}
    >
      {dot && (
        <span
          className="dot"
          style={{ background: active ? "currentColor" : dot, width: 6, height: 6 }}
        />
      )}
      {children}
      <span className="tnum" style={{ opacity: 0.6 }}>{count}</span>
    </button>
  );
}
