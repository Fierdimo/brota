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


const OBJECTIVES = [
  { value: "agendar_citas", label: "Agendar citas" },
  { value: "cotizar", label: "Cotizar proyectos/obras" },
  { value: "vender", label: "Vender productos" },
  { value: "captar_clientes", label: "Captar clientes" },
];

/**
 * Config de un agente LeadGen.
 *
 * Ya no pide nombre del negocio, rubro ni ciudad: eso ahora vive una sola vez en
 * /negocio y lo comparten todos los agentes. Antes cada agente LeadGen tenía su
 * propia copia en `areas`, así que cambiar el nombre del negocio en uno no lo
 * cambiaba en los demás.
 *
 * Lo que queda acá es lo que de verdad distingue a UNA campaña: a quién busca,
 * qué tan exigente es el filtro y a dónde entrega lo que encuentra.
 */
export function LeadGenConfig({
  agentId,
  config,
  onChange,
}: {
  agentId: string;
  config: Record<string, unknown>;
  onChange: (c: Record<string, unknown>) => void;
}) {
  const [generating, setGenerating] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [msg, setMsg] = useState("");

  const strategy = config.extraction_strategy as
    | { reasoning: string; queries: string[]; sources: string[]; opportunity_label?: string; estimated_value_min?: number; estimated_value_max?: number }
    | null
    | undefined;

  const set = (k: string, v: unknown) => onChange({ ...config, [k]: v });

  async function generateStrategy() {
    setGenerating(true);
    setMsg("Generando estrategia con IA...");
    const res = await fetch(`/api/agents/${agentId}/strategy`, { method: "POST" });
    const data = await res.json();
    if (res.ok) {
      // La estrategia la guarda el server dentro de config: se refleja acá para
      // que se vea sin recargar.
      onChange({ ...config, extraction_strategy: data.strategy });
      setMsg("Estrategia generada");
    } else {
      setMsg(data.error || "Error generando la estrategia");
    }
    setGenerating(false);
  }

  async function extractLeads() {
    setExtracting(true);
    setMsg("Extrayendo leads...");
    const res = await fetch("/api/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agent_id: agentId }),
    });
    const data = await res.json();
    setMsg(res.ok
      ? `${data.total_effective} leads efectivos guardados y entregados`
      : (data.error || "Error extrayendo leads"));
    setExtracting(false);
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <p className="muted" style={{ fontSize: 12 }}>
        El rubro, la ciudad y el nombre del negocio salen de{" "}
        <Link href="/negocio">Mi negocio</Link> y los comparten todos tus agentes.
        Acá va lo propio de esta campaña.
      </p>

      <div className="field-grid">
        <div>
          <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Objetivo</label>
          <select
            value={(config.objective as string) || "captar_clientes"}
            onChange={(e) => set("objective", e.target.value)}
            style={INPUT_STYLE}
          >
            {OBJECTIVES.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Fit mínimo (0-100)</label>
          <input
            type="number"
            min={0}
            max={100}
            value={(config.fit_threshold as number) ?? 70}
            onChange={(e) => set("fit_threshold", Number(e.target.value))}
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
              checked={(config.webhook_active as boolean) || false}
              onChange={(e) => set("webhook_active", e.target.checked)}
            />
            Webhook
          </label>
          {(config.webhook_active as boolean) && (
            <input
              type="text"
              value={(config.webhook_url as string) || ""}
              onChange={(e) => set("webhook_url", e.target.value)}
              placeholder="https://tu-crm.com/webhook"
              style={INPUT_STYLE}
            />
          )}
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={(config.whatsapp_active as boolean) || false}
              onChange={(e) => set("whatsapp_active", e.target.checked)}
            />
            WhatsApp
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={(config.telegram_active as boolean) || false}
              onChange={(e) => set("telegram_active", e.target.checked)}
            />
            Telegram
          </label>
          {(config.telegram_active as boolean) && (
            <input
              type="text"
              value={(config.telegram_chat_id as string) || ""}
              onChange={(e) => set("telegram_chat_id", e.target.value)}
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
              value={(config.whatsapp_template_name as string) || ""}
              onChange={(e) => set("whatsapp_template_name", e.target.value)}
              placeholder="ej: contacto_prospecto_v1"
              style={INPUT_STYLE}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>Idioma de la plantilla</label>
            <input
              type="text"
              value={(config.whatsapp_template_lang as string) || "es"}
              onChange={(e) => set("whatsapp_template_lang", e.target.value)}
              placeholder="es"
              style={INPUT_STYLE}
            />
          </div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn btn-ghost" onClick={generateStrategy} disabled={generating}>
          {generating ? "Generando..." : "Generar estrategia"}
        </button>
        <button className="btn btn-ghost" onClick={extractLeads} disabled={extracting}>
          {extracting ? "Extrayendo..." : "Extraer leads"}
        </button>
        <Link href="/leads" className="btn btn-ghost" style={{ textDecoration: "none", marginLeft: "auto" }}>
          Ver pipeline
        </Link>
      </div>

      {msg && <p className="muted" style={{ fontSize: 13 }}>{msg}</p>}

      {strategy && (
        <div style={{ padding: 12, background: "var(--surface-2)", borderRadius: 8, fontSize: 13 }}>
          <div className="muted">Estrategia actual</div>
          <p style={{ marginTop: 4 }}>{strategy.reasoning}</p>
          <p style={{ marginTop: 8 }}>
            <span className="muted">Queries:</span> {strategy.queries.join(", ")}
          </p>
          <p style={{ marginTop: 4 }}>
            <span className="muted">Fuentes:</span> {strategy.sources.join(", ")}
          </p>
          {strategy.opportunity_label && (
            <p style={{ marginTop: 4 }}>
              <span className="muted">Oportunidad:</span> {strategy.opportunity_label}{" "}
              (${strategy.estimated_value_min}-${strategy.estimated_value_max} USD)
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Tab: Prompt (sub-prompt architecture) ─────────────────────

