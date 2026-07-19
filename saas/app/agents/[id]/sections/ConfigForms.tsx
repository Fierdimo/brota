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

export function LeadGenConfig() {
  return (
    <div style={{ padding: 16, background: "var(--surface-2)", borderRadius: 8, fontSize: 13 }}>
      <p>El agente LeadGen se configura desde <Link href="/settings" style={{ color: "var(--brand)" }}>Área de negocio</Link>.</p>
      <p className="muted" style={{ marginTop: 8 }}>
        Define tu giro, ciudad, objetivos y umbrales de fit score para que el agente capture los mejores leads.
      </p>
    </div>
  );
}

// ── Tab: Prompt (sub-prompt architecture) ─────────────────────

