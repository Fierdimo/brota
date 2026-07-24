"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import type { AgentType } from "../types";
import { INPUT_STYLE } from "../types";

/**
 * Agendado del agente.
 *
 * Antes esta pantalla era, sobre todo, conectar Google Calendar. Eso se
 * eliminó: la agenda vive en la app, así que acá solo quedan los parámetros del
 * agendado y un link a la agenda para verla.
 */
export function CalendarTab({ agentId }: { agentId: string; agentType: AgentType }) {
  const [config, setConfig] = useState({
    enabled: false,
    autoCreateEvents: true,
    defaultDuration: 30,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function load() {
      const res = await fetch(`/api/agents/${agentId}`);
      if (res.ok) {
        const data = await res.json();
        const cal = (data.agent.config as Record<string, unknown>)?.calendar as
          | Record<string, unknown>
          | undefined;
        if (cal) {
          setConfig({
            enabled: (cal.enabled as boolean) ?? false,
            autoCreateEvents: (cal.autoCreateEvents as boolean) ?? true,
            defaultDuration: (cal.defaultDuration as number) ?? 30,
          });
        }
      }
      setLoading(false);
    }
    load();
  }, [agentId]);

  async function handleSave() {
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch(`/api/agents/${agentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: { calendar: config } }),
      });
      setMessage(res.ok ? "Configuración guardada" : "Error al guardar");
    } catch {
      setMessage("Error de conexión");
    }
    setSaving(false);
  }

  if (loading) return <p className="muted">Cargando…</p>;

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <p className="muted" style={{ fontSize: 13 }}>
        Cuando el cliente pide una cita, el agente junta el motivo y el horario, confirma,
        y queda registrada en <Link href="/agenda">tu agenda</Link>. No hace falta conectar
        ninguna cuenta.
      </p>

      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
        <input
          type="checkbox"
          checked={config.enabled}
          onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
        />
        Este agente puede agendar citas
      </label>

      {config.enabled && (
        <>
          <div>
            <label style={{ display: "block", fontSize: 13, marginBottom: 4 }}>
              Duración por defecto (minutos)
            </label>
            <input
              type="number"
              min={5}
              max={480}
              value={config.defaultDuration}
              onChange={(e) => setConfig({ ...config, defaultDuration: Number(e.target.value) })}
              style={{ ...INPUT_STYLE, maxWidth: 140 }}
            />
            <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              Se usa cuando el cliente no dice cuánto va a durar.
            </p>
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={config.autoCreateEvents}
              onChange={(e) => setConfig({ ...config, autoCreateEvents: e.target.checked })}
            />
            Agendar automáticamente cuando el cliente confirma
          </label>

          <p className="muted" style={{ fontSize: 12 }}>
            Si el horario que pide ya está ocupado, el agente no agenda: le avisa y le
            ofrece otros. No se pisan dos citas.
          </p>
        </>
      )}

      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button className="btn" onClick={handleSave} disabled={saving}>
          {saving ? "Guardando…" : "Guardar"}
        </button>
        {message && <span className="muted" style={{ fontSize: 13 }}>{message}</span>}
      </div>
    </div>
  );
}

// ── Tab: Channels ──────────────────────────────────────────
