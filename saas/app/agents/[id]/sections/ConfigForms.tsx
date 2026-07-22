"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";
import Link from "next/link";

// ── Config por tipo ──────────────────────────────────────────

export function SupportConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Mensaje de bienvenida</label>
        <textarea
          value={(config.welcome_message as string) || ""}
          onChange={(e) => onChange({ ...config, welcome_message: e.target.value })}
          placeholder="¡Hola! ¿En qué puedo ayudarte?"
          rows={3}
          style={{ ...INPUT_STYLE, resize: "vertical" }}
        />
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Horario de atención</label>
        <input
          type="text"
          value={(config.business_hours as string) || ""}
          onChange={(e) => onChange({ ...config, business_hours: e.target.value })}
          placeholder="Lun-Vie 9:00-18:00"
          style={INPUT_STYLE}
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

export function ContentConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
  const platforms = (config.platforms as string[]) || [];
  const togglePlatform = (p: string) => {
    const next = platforms.includes(p) ? platforms.filter((x) => x !== p) : [...platforms, p];
    onChange({ ...config, platforms: next });
  };

  return (
    <div className="field-grid">
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Temas principales</label>
        <input
          type="text"
          value={Array.isArray(config.topics) ? config.topics.join(", ") : ""}
          onChange={(e) => onChange({ ...config, topics: e.target.value.split(",").map((s) => s.trim()) })}
          placeholder="marketing, productos, tips"
          style={INPUT_STYLE}
        />
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Tono</label>
        <select
          value={(config.tone as string) || "profesional"}
          onChange={(e) => onChange({ ...config, tone: e.target.value })}
          style={INPUT_STYLE}
        >
          <option value="profesional">Profesional</option>
          <option value="casual">Casual</option>
          <option value="amigable">Amigable</option>
          <option value="formal">Formal</option>
        </select>
      </div>
      <div className="field-wide">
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
      <div className="field-wide">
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

export function ResearchConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Áreas de enfoque</label>
        <input
          type="text"
          value={Array.isArray(config.focus_areas) ? config.focus_areas.join(", ") : ""}
          onChange={(e) => onChange({ ...config, focus_areas: e.target.value.split(",").map((s) => s.trim()) })}
          placeholder="competidores, tendencias, precios"
          style={INPUT_STYLE}
        />
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Competidores a monitorear</label>
        <input
          type="text"
          value={Array.isArray(config.competitors) ? config.competitors.join(", ") : ""}
          onChange={(e) => onChange({ ...config, competitors: e.target.value.split(",").map((s) => s.trim()) })}
          placeholder="competidor1.com, competitor2.com"
          style={INPUT_STYLE}
        />
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Frecuencia de reportes</label>
        <select
          value={(config.report_frequency as string) || "semanal"}
          onChange={(e) => onChange({ ...config, report_frequency: e.target.value })}
          style={INPUT_STYLE}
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

export function InvoiceConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Términos de pago (días)</label>
        <input
          type="number"
          value={(config.payment_terms as number) || 30}
          onChange={(e) => onChange({ ...config, payment_terms: Number(e.target.value) })}
          style={INPUT_STYLE}
        />
      </div>
      <div>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Días de recordatorio</label>
        <input
          type="text"
          value={(config.reminder_days as number[])?.join(", ") || "7, 3, 1"}
          onChange={(e) => onChange({ ...config, reminder_days: e.target.value.split(",").map((s) => Number(s.trim())) })}
          placeholder="7, 3, 1"
          style={INPUT_STYLE}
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

// ── Config: LeadGen (negocio + estrategia de extracción) ──────

type ExtractionStrategy = {
  queries: string[];
  sources: string[];
  signals: string[];
  opportunity_type: string;
  opportunity_label: string;
  estimated_value_min: number;
  estimated_value_max: number;
  reasoning: string;
};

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
  extraction_strategy: ExtractionStrategy | null;
  whatsapp_template_name: string | null;
  whatsapp_template_lang: string;
};

const OBJECTIVES = [
  { value: "agendar_citas", label: "Agendar citas" },
  { value: "cotizar", label: "Cotizar proyectos/obras" },
  { value: "vender", label: "Vender productos" },
  { value: "captar_clientes", label: "Captar clientes" },
];

/**
 * `agents.area_id` conectaba con `areas` desde el schema original, pero nada lo usaba:
 * crear un agente nunca creaba ni linkeaba la fila, así que esto se configuraba en
 * /settings, una página aparte sin relación con el agente puntual (ver migración 032).
 * Ahora vive acá, igual que el resto de los tipos — el primer Guardar crea el Área y la
 * linkea (lib/area.ts → saveAreaForAgent).
 */
export function LeadGenConfig({ agentId }: { agentId: string }) {
  const [area, setArea] = useState<Area | null>(null);
  const [form, setForm] = useState<Partial<Area>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [msg, setMsg] = useState("");

  async function load() {
    const res = await fetch(`/api/agents/${agentId}/area`);
    const data = await res.json();
    setArea(data.area);
    setForm(data.area || {});
    setLoading(false);
  }

  useEffect(() => { load(); }, [agentId]);

  async function save() {
    if (!form.business_type) {
      setMsg("El tipo de negocio es obligatorio");
      return;
    }
    setSaving(true);
    setMsg("");
    const res = await fetch(`/api/agents/${agentId}/area`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (res.ok) {
      setArea(data.area);
      setForm(data.area);
      setMsg("Guardado");
    } else {
      setMsg(data.error || "Error guardando");
    }
    setSaving(false);
  }

  async function generateStrategy() {
    if (!area) return;
    setGenerating(true);
    setMsg("Generando estrategia con IA...");
    const res = await fetch("/api/area/strategy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ area_id: area.id }),
    });
    const data = await res.json();
    if (res.ok) {
      setMsg("Estrategia generada");
      await load();
    } else {
      setMsg(data.error || "Error generando la estrategia");
    }
    setGenerating(false);
  }

  async function extractLeads() {
    if (!area) return;
    setExtracting(true);
    setMsg("Extrayendo leads...");
    const res = await fetch("/api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ area_id: area.id }),
    });
    const data = await res.json();
    setMsg(res.ok ? `${data.total_effective} leads efectivos guardados y entregados` : (data.error || "Error extrayendo leads"));
    setExtracting(false);
  }

  if (loading) return <p className="muted">Cargando configuración...</p>;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="field-grid">
        <div>
          <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Tipo de negocio</label>
          <input
            type="text"
            value={form.business_type || ""}
            onChange={(e) => setForm({ ...form, business_type: e.target.value })}
            placeholder="ej: clínica dental, constructora, despacho contable"
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Nombre del negocio</label>
          <input
            type="text"
            value={form.business_name || ""}
            onChange={(e) => setForm({ ...form, business_name: e.target.value })}
            placeholder="ej: DentalCare Bogotá"
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Ciudad</label>
          <input
            type="text"
            value={form.city || ""}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
            placeholder="ej: Bogotá"
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Objetivo</label>
          <select
            value={form.objective || ""}
            onChange={(e) => setForm({ ...form, objective: e.target.value })}
            style={INPUT_STYLE}
          >
            <option value="">Elegir...</option>
            {OBJECTIVES.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <div className="field-wide">
          <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>¿Qué ofrecés? (descripción)</label>
          <input
            type="text"
            value={form.description || ""}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="ej: limpiezas dentales, brackets, implantes"
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Fit mínimo (0-100)</label>
          <input
            type="number"
            min={0}
            max={100}
            value={form.fit_threshold ?? 70}
            onChange={(e) => setForm({ ...form, fit_threshold: Number(e.target.value) })}
            style={INPUT_STYLE}
          />
        </div>
      </div>

      <div>
        <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Entrega de leads</label>
        <div style={{ display: "grid", gap: 8 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={form.webhook_active || false}
              onChange={(e) => setForm({ ...form, webhook_active: e.target.checked })}
            />
            Webhook
          </label>
          {form.webhook_active && (
            <input
              type="text"
              value={form.webhook_url || ""}
              onChange={(e) => setForm({ ...form, webhook_url: e.target.value })}
              placeholder="https://tu-crm.com/webhook"
              style={INPUT_STYLE}
            />
          )}
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={form.whatsapp_active || false}
              onChange={(e) => setForm({ ...form, whatsapp_active: e.target.checked })}
            />
            WhatsApp
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={form.telegram_active || false}
              onChange={(e) => setForm({ ...form, telegram_active: e.target.checked })}
            />
            Telegram
          </label>
          {form.telegram_active && (
            <input
              type="text"
              value={form.telegram_chat_id || ""}
              onChange={(e) => setForm({ ...form, telegram_chat_id: e.target.value })}
              placeholder="Chat ID (@userinfobot o @getmyid_bot)"
              style={INPUT_STYLE}
            />
          )}
        </div>
      </div>

      {/* Esto es DISTINTO de "Entrega de leads" de arriba: eso te avisa a VOS que
          apareció un lead; esto es el agente escribiéndole al PROSPECTO para guiarlo
          hacia contratarte. Requiere WhatsApp conectado en la tab Integraciones (con
          credenciales propias de este agente) además de la plantilla de acá. */}
      <div>
        <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
          Contacto automático al prospecto (WhatsApp)
        </label>
        <p className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
          El agente le escribe directo a cada lead que califica, con un mensaje que la IA
          redacta usando su pain point y la oportunidad detectada, y sigue la conversación
          si responde. WhatsApp exige que el primer mensaje a alguien que nunca escribió
          use una <strong>plantilla aprobada por Meta</strong> — no un texto libre.
          Armala en Meta Business Manager → WhatsApp Manager → Plantillas de mensajes,
          con un texto tipo <em>"Hola {"{{1}}"}, somos {"{{2}}"}. {"{{3}}"} ¿Te interesa?
          Respondé STOP para no recibir más mensajes."</em> y pegá acá el nombre exacto
          que le pusiste. Hasta que esto no esté configurado, los leads quedan en estado
          "pendiente de plantilla" — no se les escribe nada.
        </p>
        <div className="field-grid">
          <div>
            <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Nombre de la plantilla</label>
            <input
              type="text"
              value={form.whatsapp_template_name || ""}
              onChange={(e) => setForm({ ...form, whatsapp_template_name: e.target.value })}
              placeholder="ej: contacto_prospecto_v1"
              style={INPUT_STYLE}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Idioma de la plantilla</label>
            <input
              type="text"
              value={form.whatsapp_template_lang || "es"}
              onChange={(e) => setForm({ ...form, whatsapp_template_lang: e.target.value })}
              placeholder="es"
              style={INPUT_STYLE}
            />
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn" onClick={save} disabled={saving}>
          {saving ? "Guardando..." : "Guardar"}
        </button>
        {area && (
          <button className="btn btn-ghost" onClick={generateStrategy} disabled={generating}>
            {generating ? "Generando..." : "Generar estrategia"}
          </button>
        )}
        {area && (
          <button className="btn btn-ghost" onClick={extractLeads} disabled={extracting}>
            {extracting ? "Extrayendo..." : "Extraer leads"}
          </button>
        )}
        <Link href="/leads" className="btn btn-ghost" style={{ textDecoration: "none", marginLeft: "auto" }}>
          Ver pipeline
        </Link>
      </div>

      {msg && <p className="muted" style={{ fontSize: 13 }}>{msg}</p>}

      {area?.extraction_strategy && (
        <div style={{ padding: 12, background: "var(--surface-2)", borderRadius: 8, fontSize: 13 }}>
          <div className="muted">Estrategia actual</div>
          <p style={{ marginTop: 4 }}>{area.extraction_strategy.reasoning}</p>
          <p style={{ marginTop: 8 }}>
            <span className="muted">Queries:</span> {area.extraction_strategy.queries.join(", ")}
          </p>
          <p style={{ marginTop: 4 }}>
            <span className="muted">Fuentes:</span> {area.extraction_strategy.sources.join(", ")}
          </p>
          {area.extraction_strategy.opportunity_label && (
            <p style={{ marginTop: 4 }}>
              <span className="muted">Oportunidad:</span> {area.extraction_strategy.opportunity_label}{" "}
              (${area.extraction_strategy.estimated_value_min}-${area.extraction_strategy.estimated_value_max} USD)
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Tab: Prompt (sub-prompt architecture) ─────────────────────

