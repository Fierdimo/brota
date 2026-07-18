"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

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

const STATE_LABELS: Record<State, string> = {
  nuevo: "Nuevo",
  contactado: "Contactado",
  agendado: "Agendado / Cotizado",
  cerrado_ganado: "✅ Cerrado ganado",
  cerrado_perdido: "❌ Cerrado perdido",
};

const STATE_ICONS: Record<State, string> = {
  nuevo: "🆕",
  contactado: "📞",
  agendado: "📅",
  cerrado_ganado: "✅",
  cerrado_perdido: "❌",
};

const FIT_ICON: Record<string, string> = {
  caliente: "🔥",
  tibio: "🌤️",
  frío: "❄️",
};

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
    await fetch("/api/leads/state", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lead_id: leadId, state }),
    });
    load();
  }

  const groups = STATES.reduce(
    (acc, s) => {
      acc[s] = leads.filter((l) => l.pipeline_state === s);
      return acc;
    },
    {} as Record<string, Lead[]>,
  );

  return (
    <div className="wrap">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <h1>Pipeline de leads</h1>
        <div>
          <a href="/settings" className="btn btn-ghost" style={{ textDecoration: "none" }}>
            ← Configurar área
          </a>
        </div>
      </div>

      {/* Filtros */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span className="muted" style={{ fontSize: 13 }}>Filtrar:</span>
          <button
            className={`btn ${!filter ? "" : "btn-ghost"}`}
            onClick={() => setFilter("")}
            style={{ padding: "6px 12px", fontSize: 13 }}
          >
            Todos ({leads.length})
          </button>
          {STATES.map((s) => (
            <button
              key={s}
              className={`btn ${filter === s ? "" : "btn-ghost"}`}
              onClick={() => setFilter(s)}
              style={{ padding: "6px 12px", fontSize: 13 }}
            >
              {STATE_ICONS[s]} {STATE_LABELS[s]} ({groups[s]?.length || 0})
            </button>
          ))}
        </div>
      </div>

      {/* Kanban simplificado */}
      {loading ? (
        <p className="muted">Cargando...</p>
      ) : leads.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: 40 }}>
          <p className="muted">No hay leads aún.</p>
          <p className="muted" style={{ marginTop: 8 }}>
            Configura tu área en <a href="/settings">Settings</a> y extrae tus primeros leads.
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
          {leads.map((lead) => (
            <div key={lead.id} className={`result ${lead.fit_label}`}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <b>{lead.nombre}</b>{" "}
                  <span className="badge">
                    {FIT_ICON[lead.fit_label] || ""} {lead.fit_score}/100
                  </span>
                </div>
              </div>

              {lead.industria && (
                <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                  {lead.industria}{lead.ciudad ? ` · ${lead.ciudad}` : ""}
                </div>
              )}

              {/* Oportunidad */}
              {(lead.opportunity_type || lead.estimated_value) && (
                <div style={{
                  marginTop: 8, padding: "6px 10px", background: "var(--brand-tint)",
                  borderRadius: 6, fontSize: 12, borderLeft: "3px solid var(--brand)",
                }}>
                  {lead.opportunity_detail && <div>{lead.opportunity_detail}</div>}
                  {lead.estimated_value && (
                    <div className="muted">Valor: ${lead.estimated_value} USD</div>
                  )}
                </div>
              )}

              {/* Contacto */}
              {(lead.web || lead.telefono) && (
                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  {lead.web && <span>🌐 {lead.web}</span>}
                  {lead.telefono && <span> {lead.telefono && "·"} 📞 {lead.telefono}</span>}
                </div>
              )}

              {/* Pipeline state selector */}
              <div style={{ marginTop: 10 }}>
                <select
                  value={lead.pipeline_state}
                  onChange={(e) => changeState(lead.id, e.target.value)}
                  style={{
                    width: "100%", background: "var(--card)", border: "1px solid var(--line-strong)",
                    color: "var(--text)", borderRadius: 6, padding: "6px 8px", fontSize: 12, fontFamily: "inherit",
                  }}
                >
                  {STATES.map((s) => (
                    <option key={s} value={s}>
                      {STATE_ICONS[s]} {STATE_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>

              {/* Delivery info */}
              {lead.delivered_to && lead.delivered_to.length > 0 && (
                <div style={{ marginTop: 6, fontSize: 11, color: "var(--muted)" }}>
                  Entregado a: {lead.delivered_to.join(", ")}
                </div>
              )}

              {/* Reasoning */}
              {lead.reasoning && (
                <div className="muted" style={{ fontSize: 11, marginTop: 6, fontStyle: "italic" }}>
                  {lead.reasoning}
                </div>
              )}

              <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>
                {new Date(lead.created_at).toLocaleDateString("es-CO", {
                  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Resumen */}
      {leads.length > 0 && (
        <div className="card" style={{ marginTop: 24 }}>
          <h3>Resumen</h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 12, marginTop: 12 }}>
            {STATES.map((s) => (
              <div key={s} style={{ textAlign: "center" }}>
                <div style={{ fontSize: 24, fontWeight: 700 }}>{groups[s]?.length || 0}</div>
                <div className="muted" style={{ fontSize: 12 }}>{STATE_LABELS[s]}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, fontSize: 13 }} className="muted">
            Valor total estimado en pipeline: $
            {leads
              .filter((l) => l.pipeline_state !== "cerrado_perdido" && l.estimated_value)
              .reduce((sum, l) => sum + (l.estimated_value || 0), 0)
              .toLocaleString("es-CO")}{" "}
            USD
          </div>
        </div>
      )}
    </div>
  );
}
