"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";

export function CrmTab({ agentId, agentType }: { agentId: string; agentType: AgentType }) {
  const [config, setConfig] = useState({ enabled: false, provider: "hubspot", syncLeads: true, syncTickets: true });
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function load() {
      // Load agent CRM config
      const agentRes = await fetch(`/api/agents/${agentId}`);
      if (agentRes.ok) {
        const agentData = await agentRes.json();
        const crm = (agentData.agent.config as any)?.crm;
        if (crm) {
          setConfig({
            enabled: crm.enabled ?? false,
            provider: crm.provider ?? "hubspot",
            syncLeads: crm.syncLeads ?? true,
            syncTickets: crm.syncTickets ?? true,
          });
        }
      }

      // Load connected CRM integrations
      const crmRes = await fetch("/api/crm");
      if (crmRes.ok) {
        const crmData = await crmRes.json();
        setIntegrations(crmData.integrations || []);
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
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: { crm: config } }),
      });
      if (res.ok) {
        setMessage("Configuración CRM guardada");
      } else {
        setMessage("Error al guardar");
      }
    } catch {
      setMessage("Error de conexión");
    }
    setSaving(false);
  }

  const connected = integrations.some((i) => i.provider === config.provider && i.status === "active");

  if (loading) return <p className="muted" style={{ fontSize: 13 }}>Cargando...</p>;

  return (
    <div>
      {/* CRM connection status */}
      <div style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>Conexión CRM</h3>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          {["hubspot", "pipedrive"].map((p) => (
            <button
              key={p}
              className={`btn btn-ghost ${config.provider === p ? "active" : ""}`}
              onClick={() => setConfig({ ...config, provider: p })}
              style={{
                fontSize: 13, padding: "8px 16px", borderRadius: 8,
                background: config.provider === p ? "var(--brand)" : "var(--surface-3)",
                color: config.provider === p ? "var(--brand-contrast)" : "var(--muted)",
                textTransform: "capitalize",
              }}
            >
              {p}
            </button>
          ))}
        </div>

        {connected ? (
          <div style={{ padding: "10px 14px", background: "var(--brand-tint)", borderRadius: 8, fontSize: 13, color: "var(--success)" }}>
            Conectado a {config.provider}
          </div>
        ) : (
          <div style={{ padding: "10px 14px", background: "var(--warn-tint)", borderRadius: 8, fontSize: 13 }}>
            <span style={{ color: "var(--warn)" }}>No conectado</span>
            <span className="muted" style={{ marginLeft: 8 }}>Conectá tu CRM desde el dashboard</span>
          </div>
        )}
      </div>

      {/* Sync settings */}
      <div style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Sincronización automática</h3>

        <label style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
            style={{ width: 18, height: 18 }}
          />
          <div>
            <div style={{ fontSize: 13, fontWeight: 500 }}>Activar sync CRM</div>
            <div className="muted" style={{ fontSize: 12 }}>Enviar datos automáticamente a tu CRM</div>
          </div>
        </label>

        {config.enabled && (
          <>
            {(agentType === "leadgen") && (
              <label style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, cursor: "pointer", marginLeft: 28 }}>
                <input
                  type="checkbox"
                  checked={config.syncLeads}
                  onChange={(e) => setConfig({ ...config, syncLeads: e.target.checked })}
                  style={{ width: 16, height: 16 }}
                />
                <div>
                  <div style={{ fontSize: 13 }}>Sync leads (contactos)</div>
                  <div className="muted" style={{ fontSize: 11 }}>Cuando se detecte un email/teléfono en la conversación</div>
                </div>
              </label>
            )}
            {(agentType === "support") && (
              <label style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, cursor: "pointer", marginLeft: 28 }}>
                <input
                  type="checkbox"
                  checked={config.syncTickets}
                  onChange={(e) => setConfig({ ...config, syncTickets: e.target.checked })}
                  style={{ width: 16, height: 16 }}
                />
                <div>
                  <div style={{ fontSize: 13 }}>Sync tickets</div>
                  <div className="muted" style={{ fontSize: 11 }}>Al crear tickets de escalación</div>
                </div>
              </label>
            )}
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

// ── Tab: Calendar ──────────────────────────────────────────

