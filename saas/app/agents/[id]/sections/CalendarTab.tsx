"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";

export function CalendarTab({ agentId, agentType }: { agentId: string; agentType: AgentType }) {
  const [config, setConfig] = useState({ enabled: false, autoCreateEvents: true, defaultDuration: 30, calendarId: "primary" });
  const [connected, setConnected] = useState(false);
  const [googleEmail, setGoogleEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [upcomingEvents, setUpcomingEvents] = useState<any[]>([]);

  useEffect(() => {
    async function load() {
      // Load agent calendar config
      const agentRes = await fetch(`/api/agents/${agentId}`);
      if (agentRes.ok) {
        const agentData = await agentRes.json();
        const cal = (agentData.agent.config as any)?.calendar;
        if (cal) {
          setConfig({
            enabled: cal.enabled ?? false,
            autoCreateEvents: cal.autoCreateEvents ?? true,
            defaultDuration: cal.defaultDuration ?? 30,
            calendarId: cal.calendarId ?? "primary",
          });
        }
      }

      // Load Google Calendar connection status
      const calRes = await fetch("/api/google-calendar");
      if (calRes.ok) {
        const calData = await calRes.json();
        setConnected(calData.connected);
        setGoogleEmail(calData.email || "");
      }

      setLoading(false);
    }
    load();
  }, [agentId]);

  async function handleConnect() {
    const res = await fetch("/api/google-calendar?action=connect");
    const data = await res.json();
    if (data.url) {
      window.location.href = data.url;
    }
  }

  async function handleDisconnect() {
    if (!confirm("¿Desconectar Google Calendar?")) return;
    await fetch("/api/google-calendar", { method: "DELETE" });
    setConnected(false);
    setGoogleEmail("");
  }

  async function handleSave() {
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch(`/api/agents/${agentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: { calendar: config } }),
      });
      if (res.ok) {
        setMessage("Configuración guardada");
      } else {
        setMessage("Error al guardar");
      }
    } catch {
      setMessage("Error de conexión");
    }
    setSaving(false);
  }

  if (loading) return <p className="muted" style={{ fontSize: 13 }}>Cargando...</p>;

  return (
    <div>
      {/* Google Calendar connection */}
      <div style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>Conexión Google Calendar</h3>

        {connected ? (
          <div style={{ padding: "12px 16px", background: "var(--brand-tint)", borderRadius: 8, marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 13, color: "var(--success)", fontWeight: 500 }}>Conectado</div>
                <div className="muted" style={{ fontSize: 12 }}>{googleEmail}</div>
              </div>
              <button className="btn btn-ghost" style={{ fontSize: 12, color: "var(--danger)" }} onClick={handleDisconnect}>
                Desconectar
              </button>
            </div>
          </div>
        ) : (
          <div style={{ padding: "12px 16px", background: "var(--surface-2)", borderRadius: 8, border: "1px solid var(--line-strong)", marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 13 }}>No conectado</div>
                <div className="muted" style={{ fontSize: 12 }}>Vinculá tu cuenta de Google para crear eventos automáticamente</div>
              </div>
              <button className="btn" onClick={handleConnect}>
                Conectar Google
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Auto-create settings */}
      <div style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Creación automática de eventos</h3>

        <label style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
            style={{ width: 18, height: 18 }}
          />
          <div>
            <div style={{ fontSize: 13, fontWeight: 500 }}>Activar calendario</div>
            <div className="muted" style={{ fontSize: 12 }}>El agente puede crear eventos cuando detecte fechas/horas</div>
          </div>
        </label>

        {config.enabled && (
          <>
            <label style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, cursor: "pointer", marginLeft: 28 }}>
              <input
                type="checkbox"
                checked={config.autoCreateEvents}
                onChange={(e) => setConfig({ ...config, autoCreateEvents: e.target.checked })}
                style={{ width: 16, height: 16 }}
              />
              <div>
                <div style={{ fontSize: 13 }}>Crear eventos automáticamente</div>
                <div className="muted" style={{ fontSize: 11 }}>Cuando el usuario mencione una fecha u hora</div>
              </div>
            </label>

            <div style={{ marginLeft: 28, marginBottom: 10 }}>
              <label className="muted" style={{ fontSize: 12, display: "block", marginBottom: 4 }}>Duración predeterminada (minutos)</label>
              <select
                value={config.defaultDuration}
                onChange={(e) => setConfig({ ...config, defaultDuration: parseInt(e.target.value) })}
                style={{ padding: "6px 10px", background: "var(--surface-2)", border: "1px solid var(--line-strong)", borderRadius: 6, color: "var(--text)", fontSize: 13 }}
              >
                <option value={15}>15 min</option>
                <option value={30}>30 min</option>
                <option value={45}>45 min</option>
                <option value={60}>1 hora</option>
                <option value={90}>1.5 horas</option>
                <option value={120}>2 horas</option>
              </select>
            </div>
          </>
        )}
      </div>

      {message && (
        <div style={{ padding: 10, background: message.includes("Error") ? "var(--danger-tint)" : "var(--brand-tint)", borderRadius: 6, fontSize: 13, marginBottom: 12 }}>
          {message}
        </div>
      )}

      <button className="btn" onClick={handleSave} disabled={saving}>
        {saving ? "Guardando..." : "Guardar"}
      </button>
    </div>
  );
}

// ── Tab: Channels ──────────────────────────────────────────

