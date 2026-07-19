"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";
import Icon from "@/components/ui/Icon";

export function PromptTab({ agentId, agentType, config, onConfigChange }: {
  agentId: string;
  agentType: AgentType;
  config: Record<string, unknown>;
  onConfigChange: (c: Record<string, unknown>) => void;
}) {
  const [prompt, setPrompt] = useState<AgentPrompt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch(`/api/agents/${agentId}/prompt`)
      .then((r) => {
        if (!r.ok) throw new Error("Error al cargar prompt");
        return r.json();
      })
      .then((data) => {
        setPrompt(data.prompt);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, [agentId]);

  async function handleSave() {
    if (!prompt) return;
    setSaving(true);
    setMessage("");
    try {
      // Guardar prompt (sub_prompt + user_prompt_template)
      const promptRes = await fetch(`/api/agents/${agentId}/prompt`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sub_prompt: prompt.sub_prompt,
          user_prompt_template: prompt.user_prompt_template,
        }),
      });

      // Guardar config (variables del agente)
      const configRes = await fetch(`/api/agents/${agentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });

      if (promptRes.ok && configRes.ok) {
        setMessage("Guardado correctamente");
      } else {
        const promptData = await promptRes.json();
        const configData = await configRes.json();
        setMessage(promptData.error || configData.error || "Error al guardar");
      }
    } catch {
      setMessage("Error de conexión");
    }
    setSaving(false);
  }

  if (loading) return <p className="muted">Cargando prompt...</p>;
  if (error) return <p style={{ color: "var(--danger)", fontSize: 13 }}>{error}</p>;
  if (!prompt) return <p className="muted">Prompt no disponible</p>;

  // Variables que se usan en el prompt y vienen del config
  const VAR_FIELDS: { key: string; label: string; placeholder: string }[] = [
    { key: "business_name", label: "Nombre del negocio", placeholder: "Mi Negocio" },
    { key: "business_type", label: "Rubro / Tipo de negocio", placeholder: "restaurante, consultora, tienda..." },
    { key: "city", label: "Ciudad", placeholder: "Buenos Aires" },
  ];

  // Variables adicionales según tipo de agente
  const EXTRA_FIELDS: Record<AgentType, { key: string; label: string; placeholder: string }[]> = {
    leadgen: [],
    support: [
      { key: "business_hours", label: "Horario de atención", placeholder: "Lun-Vie 9:00-18:00" },
      { key: "welcome_message", label: "Mensaje de bienvenida", placeholder: "¡Hola! ¿En qué puedo ayudarte?" },
    ],
    // topics/platforms (content) y focus_areas/competitors (research) NO van acá: son
    // arrays y ya los maneja la tab "Configuración" (ContentConfig/ResearchConfig) con
    // el editor correcto. Tenerlos duplicados acá como texto plano hacía que las dos tabs
    // pisaran la misma clave de config con tipos distintos (string vs. string[]).
    content: [
      { key: "tone", label: "Tono", placeholder: "profesional, casual, amigable..." },
    ],
    research: [],
    invoice: [],
  };

  const allFields = [...VAR_FIELDS, ...EXTRA_FIELDS[agentType]];

  return (
    <div>
      {/* Variables del agente */}
      <div style={{ marginBottom: 24 }}>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4, fontWeight: 600 }}>
          Variables del agente
        </label>
        <p className="muted" style={{ fontSize: 12, marginBottom: 12 }}>
          Estos valores se reemplazan automáticamente en las directrices base donde aparecen entre {"{{ }}"}.
        </p>
        <div style={{ display: "grid", gap: 10 }}>
          {allFields.map((field) => (
            <div key={field.key}>
              <label style={{ display: "block", fontSize: 12, marginBottom: 2, color: "var(--muted)" }}>
                {`{{${field.key}}}`}
              </label>
              <input
                type="text"
                value={String(config[field.key] || "")}
                onChange={(e) => onConfigChange({ ...config, [field.key]: e.target.value })}
                placeholder={field.placeholder}
                style={INPUT_STYLE}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Directrices base (read-only) */}
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4, fontWeight: 600, color: "var(--muted)" }}>
          Directrices base del agente
        </label>
        <p className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
          Instrucciones principales que definen el comportamiento del agente. No se pueden modificar.
        </p>
        <div style={{
          width: "100%", padding: 10, background: "var(--surface-2)", border: "1px solid var(--line)",
          borderRadius: 6, color: "var(--muted)", fontFamily: "monospace", fontSize: 12,
          maxHeight: 200, overflow: "auto", lineHeight: 1.5, whiteSpace: "pre-wrap",
        }}>
          {prompt.base_prompt}
        </div>
      </div>

      {/* Sub-prompt (editable) */}
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: "block", fontSize: 13, marginBottom: 4, fontWeight: 600 }}>
          Instrucciones personalizadas
        </label>
        <p className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
          Agregá instrucciones adicionales que se inyectarán después de las directrices base.
        </p>

        {/* El agente ya responde con el template de su tipo, así que nada indica
            que falta este paso — y es donde se define su valor para el nicho. */}
        {!prompt.sub_prompt?.trim() && (
          <div className="banner banner-warn" style={{ padding: "var(--sp-2) var(--sp-3)", marginBottom: 8 }}>
            <span className="banner-icon"><Icon name="sparkles" size={14} /></span>
            <span className="text-sm">
              Este agente corre con el prompt por defecto de su tipo. Escribí acá lo
              propio de tu negocio y de tu nicho.
            </span>
          </div>
        )}
        <textarea
          value={prompt.sub_prompt}
          onChange={(e) => setPrompt({ ...prompt, sub_prompt: e.target.value })}
          rows={10}
          placeholder={"Ejemplo:\n- Si el cliente pregunta por precios, redirigí a la página de pricing.\n- Usá un tono cercano y evitá jerga técnica.\n- Si no tenés la información, ofrecé connectar con un humano."}
          style={{ ...INPUT_STYLE, fontFamily: "monospace", fontSize: 13, resize: "vertical" }}
        />
      </div>

      {/* User prompt template (solo para algunos tipos) */}
      {(agentType === "content" || agentType === "research") && (
        <div style={{ marginBottom: 20 }}>
          <label style={{ display: "block", fontSize: 13, marginBottom: 4, fontWeight: 600 }}>Template del mensaje del usuario</label>
          <p className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
            Template para el mensaje que recibe el agente. Dejar vacío para usar el predeterminado.
          </p>
          <textarea
            value={prompt.user_prompt_template || ""}
            onChange={(e) => setPrompt({ ...prompt, user_prompt_template: e.target.value || null })}
            rows={3}
            placeholder="Template para el mensaje del usuario (usa variables)"
            style={{ ...INPUT_STYLE, fontFamily: "monospace", fontSize: 13, resize: "vertical" }}
          />
        </div>
      )}

      {message && (
        <div style={{ marginTop: 12, padding: 10, background: message.includes("Error") ? "var(--danger-tint)" : "var(--brand-tint)", borderRadius: 6, fontSize: 13 }}>
          {message}
        </div>
      )}

      <button className="btn" onClick={handleSave} disabled={saving} style={{ marginTop: 16 }}>
        {saving ? "Guardando..." : "Guardar prompt"}
      </button>
    </div>
  );
}

// ── Tab: Documents (with add/remove) ─────────────────────────

