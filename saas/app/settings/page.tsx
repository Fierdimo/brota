"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";

type Area = {
  id: string;
  business_type: string;
  business_name: string;
  city: string;
  description: string;
  objective: string;
  fit_threshold: number;
  webhook_url: string | null;
  webhook_active: boolean;
  whatsapp_active: boolean;
  telegram_active: boolean;
  telegram_chat_id: string | null;
  extraction_strategy: {
    queries: string[];
    sources: string[];
    signals: string[];
    opportunity_type: string;
    opportunity_label: string;
    estimated_value_min: number;
    estimated_value_max: number;
    reasoning: string;
  } | null;
  active: boolean;
};

const OBJECTIVES = [
  { value: "agendar_citas", label: "Agendar citas" },
  { value: "cotizar", label: "Cotizar proyectos/obras" },
  { value: "vender", label: "Vender productos" },
  { value: "captar_clientes", label: "Captar clientes" },
];

export default function SettingsPage() {
  const [areas, setAreas] = useState<Area[]>([]);
  const [editing, setEditing] = useState<Partial<Area> | null>(null);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/area")
      .then((r) => r.json())
      .then((d) => setAreas(d.areas || []));
  }, []);

  async function save() {
    if (!editing?.business_type) return;
    setSaving(true);
    setMsg("");
    const res = await fetch("/api/area", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(editing),
    });
    const data = await res.json();
    if (res.ok) {
      setMsg("Área guardada");
      setEditing(null);
      const r2 = await fetch("/api/area");
      const d2 = await r2.json();
      setAreas(d2.areas || []);
    } else {
      setMsg("Error: " + (data.error || "desconocido"));
    }
    setSaving(false);
  }

  async function generateStrategy(areaId: string) {
    setGenerating(true);
    setMsg("Generando estrategia con IA...");
    const res = await fetch("/api/area/strategy", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ area_id: areaId }),
    });
    const data = await res.json();
    if (res.ok) {
      setMsg("Estrategia generada");
      const r2 = await fetch("/api/area");
      const d2 = await r2.json();
      setAreas(d2.areas || []);
    } else {
      setMsg("Error: " + (data.error || "desconocido"));
    }
    setGenerating(false);
  }

  async function extract(areaId: string) {
    setMsg("Extrayendo leads...");
    const res = await fetch("/api/extract", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ area_id: areaId }),
    });
    const data = await res.json();
    if (res.ok) {
      setMsg(`${data.total_effective} leads efectivos guardados y entregados`);
    } else {
      setMsg("Error: " + (data.error || "desconocido"));
    }
  }

  return (
    <div className="wrap">
      <h1>Configurar mi área de negocio</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        Define qué tipo de negocio tienes y cómo quieres captar clientes. La IA
        generará una estrategia de prospección personalizada.
      </p>

      <div className="card" style={{ marginBottom: 24 }}>
        <h2>{editing?.id ? "Editar área" : "Nueva área"}</h2>

        <label>Tipo de negocio</label>
        <input
          value={editing?.business_type || ""}
          onChange={(e) => setEditing({ ...editing, business_type: e.target.value })}
          placeholder="ej: clínica dental, constructora, despacho contable"
        />

        <label>Nombre de tu negocio</label>
        <input
          value={editing?.business_name || ""}
          onChange={(e) => setEditing({ ...editing, business_name: e.target.value })}
          placeholder="ej: DentalCare Bogotá"
        />

        <label>Ciudad</label>
        <input
          value={editing?.city || ""}
          onChange={(e) => setEditing({ ...editing, city: e.target.value })}
          placeholder="ej: Bogotá"
        />

        <label>¿Qué ofreces? (descripción)</label>
        <input
          value={editing?.description || ""}
          onChange={(e) => setEditing({ ...editing, description: e.target.value })}
          placeholder="ej: limpiezas dentales, brackets, implantes"
        />

        <label>Objetivo</label>
        <select
          value={editing?.objective || ""}
          onChange={(e) => setEditing({ ...editing, objective: e.target.value })}
          style={{
            width: "100%", background: "var(--card)", border: "1px solid var(--line-strong)",
            color: "var(--text)", borderRadius: 8, padding: "10px 12px", fontSize: 15, fontFamily: "inherit",
          }}
        >
          <option value="">Selecciona...</option>
          {OBJECTIVES.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>

        <label>Fit mínimo (0-100)</label>
        <input
          type="number" min={0} max={100}
          value={editing?.fit_threshold ?? 70}
          onChange={(e) => setEditing({ ...editing, fit_threshold: Number(e.target.value) })}
        />
        <small className="muted">Solo leads con fit_score ≥ este valor se guardan y entregan</small>

        <hr style={{ border: "none", borderTop: "1px solid var(--line)", margin: "16px 0" }} />

        <h3>Entrega de leads</h3>

        <label>Webhook URL</label>
        <input
          value={editing?.webhook_url || ""}
          onChange={(e) => setEditing({ ...editing, webhook_url: e.target.value })}
          placeholder="https://tu-crm.com/webhook"
        />
        <label style={{ flexDirection: "row", alignItems: "center", gap: 8, display: "flex" }}>
          <input
            type="checkbox"
            checked={editing?.webhook_active || false}
            onChange={(e) => setEditing({ ...editing, webhook_active: e.target.checked })}
            style={{ width: "auto" }}
          />
          Activar envío por webhook
        </label>

        <label style={{ flexDirection: "row", alignItems: "center", gap: 8, display: "flex", marginTop: 8 }}>
          <input
            type="checkbox"
            checked={editing?.whatsapp_active || false}
            onChange={(e) => setEditing({ ...editing, whatsapp_active: e.target.checked })}
            style={{ width: "auto" }}
          />
          Activar envío por WhatsApp
        </label>

        <label style={{ flexDirection: "row", alignItems: "center", gap: 8, display: "flex", marginTop: 8 }}>
          <input
            type="checkbox"
            checked={editing?.telegram_active || false}
            onChange={(e) => setEditing({ ...editing, telegram_active: e.target.checked })}
            style={{ width: "auto" }}
          />
          Activar envío por Telegram
        </label>

        {editing?.telegram_active && (
          <>
            <label>Telegram Chat ID</label>
            <input
              value={editing?.telegram_chat_id || ""}
              onChange={(e) => setEditing({ ...editing, telegram_chat_id: e.target.value })}
              placeholder="ID del chat o grupo de Telegram"
            />
            <small className="muted">Lo obtienes con @userinfobot o @getmyid_bot en Telegram</small>
          </>
        )}

        <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
          <button className="btn" onClick={save} disabled={saving}>
            {saving ? "Guardando..." : "Guardar"}
          </button>
          {editing?.id && (
            <button className="btn btn-ghost" onClick={() => setEditing(null)}>
              Cancelar
            </button>
          )}
        </div>
        {msg && <p className="muted" style={{ marginTop: 10 }}>{msg}</p>}
      </div>

      {/* Lista de áreas configuradas */}
      <h2>Mis áreas</h2>
      {areas.length === 0 && (
        <p className="muted">Aún no has configurado ninguna área.</p>
      )}
      {areas.map((area) => (
        <div key={area.id} className="card" style={{ marginTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <b>{area.business_type}</b>
              {area.business_name && <span className="muted"> — {area.business_name}</span>}
              <span className="muted"> · {area.city}</span>
              {area.objective && (
                <span className="muted"> · {OBJECTIVES.find((o) => o.value === area.objective)?.label || area.objective}</span>
              )}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn btn-ghost" onClick={() => setEditing(area)}>
                Editar
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => generateStrategy(area.id)}
                disabled={generating}
              >
                {generating ? "..." : "Generar estrategia"}
              </button>
              <button className="btn" onClick={() => extract(area.id)}>
                Extraer leads
              </button>
            </div>
          </div>

          {area.extraction_strategy && (
            <div style={{ marginTop: 12, padding: 12, background: "var(--surface-2)", borderRadius: 8, fontSize: 13 }}>
              <span className="muted">Estrategia:</span>{" "}
              {area.extraction_strategy.reasoning}
              <br />
              <span className="muted">Queries:</span>{" "}
              {area.extraction_strategy.queries.join(", ")}
              <br />
              <span className="muted">Fuentes:</span>{" "}
              {area.extraction_strategy.sources.join(", ")}
              {area.extraction_strategy.opportunity_label && (
                <>
                  <br />
                  <span className="muted">Oportunidad:</span>{" "}
                  {area.extraction_strategy.opportunity_label} (${area.extraction_strategy.estimated_value_min}-${area.extraction_strategy.estimated_value_max} USD)
                </>
              )}
            </div>
          )}

          {area.webhook_active && area.webhook_url && (
            <div style={{ marginTop: 8, fontSize: 13 }}>
              Webhook: <span className="muted">{area.webhook_url}</span>
            </div>
          )}
          {area.whatsapp_active && (
            <div style={{ marginTop: 4, fontSize: 13 }}>
              WhatsApp activo
            </div>
          )}
          {area.telegram_active && (
            <div style={{ marginTop: 4, fontSize: 13 }}>
              Telegram activo{area.telegram_chat_id && ` → ${area.telegram_chat_id}`}
            </div>
          )}
        </div>
      ))}

      <div style={{ marginTop: 24, display: "flex", gap: 12, justifyContent: "center" }}>
        <Link href="/settings/knowledge" className="btn btn-ghost" style={{ textDecoration: "none" }}>
          Subir documentos
        </Link>
        <Link href="/leads" className="btn" style={{ textDecoration: "none" }}>
          Ver pipeline de leads
        </Link>
      </div>
    </div>
  );
}
