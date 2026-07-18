"use client";

import { useState, useEffect, use, useRef } from "react";
import { useRouter } from "next/navigation";

type AgentType = "leadgen" | "support" | "content" | "research" | "invoice";
type AgentStatus = "inactive" | "active" | "paused";

type Agent = {
  id: string;
  type: AgentType;
  name: string;
  config: Record<string, unknown>;
  status: AgentStatus;
  usage_count: number;
  usage_limit: number;
  created_at: string;
};

type AgentPrompt = {
  system_prompt: string;
  sub_prompt: string;
  base_prompt: string;
  user_prompt_template: string | null;
  temperature: number;
  max_tokens: number;
  model: string;
};

type KnowledgeDoc = {
  id: string;
  filename: string;
  file_type: string;
  file_size: number;
  ocr_status: string;
  agent_id: string | null;
  created_at: string;
};

type Conversation = {
  id: string;
  channel: string;
  channel_id: string;
  memory: Record<string, unknown>;
  created_at: string;
  messages: { id: string; role: string; content: string; created_at: string }[];
};

type UsageStats = {
  total_jobs: number;
  total_tokens: number;
  total_cost_cents: number;
  month_tokens: number;
  month_cost_cents: number;
  month_jobs: number;
};

type CreditBalance = {
  used: number;
  limit: number;
  remaining: number;
  percentage: number;
};

type TestUsage = {
  thisMonth: number;
  creditsSpent: number;
  estimatedCost: number;
  creditsRemaining: number;
};

const AGENT_TYPE_INFO: Record<AgentType, { name: string; icon: string }> = {
  leadgen: { name: "LeadGen", icon: "🎯" },
  support: { name: "Soporte", icon: "💬" },
  content: { name: "Contenido", icon: "📝" },
  research: { name: "Research", icon: "📊" },
  invoice: { name: "Invoice & Pay", icon: "💰" },
};

// Agentes que NO muestran tab de conversaciones por defecto
const HIDE_CONVERSATIONS: AgentType[] = ["leadgen", "research"];

type Tab = "config" | "prompt" | "docs" | "conversations" | "test" | "channels" | "api" | "crm" | "calendar" | "tickets" | "content";

const INPUT_STYLE: React.CSSProperties = {
  width: "100%", padding: 10, background: "var(--card)",
  border: "1px solid var(--line-strong)", borderRadius: 6,
  color: "var(--text)", fontFamily: "inherit",
};

// ── Config por tipo ──────────────────────────────────────────

function SupportConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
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

function ContentConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
  const platforms = (config.platforms as string[]) || [];
  const togglePlatform = (p: string) => {
    const next = platforms.includes(p) ? platforms.filter((x) => x !== p) : [...platforms, p];
    onChange({ ...config, platforms: next });
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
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
      <div>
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
      <div>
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

function ResearchConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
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

function InvoiceConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (c: Record<string, unknown>) => void }) {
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

function LeadGenConfig() {
  return (
    <div style={{ padding: 16, background: "var(--surface-2)", borderRadius: 8, fontSize: 13 }}>
      <p>El agente LeadGen se configura desde <a href="/settings" style={{ color: "var(--brand)" }}>Área de negocio</a>.</p>
      <p className="muted" style={{ marginTop: 8 }}>
        Define tu giro, ciudad, objetivos y umbrales de fit score para que el agente capture los mejores leads.
      </p>
    </div>
  );
}

// ── Tab: Prompt (sub-prompt architecture) ─────────────────────

function PromptTab({ agentId, agentType, config, onConfigChange }: {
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
  if (error) return <p style={{ color: "#ef4444", fontSize: 13 }}>{error}</p>;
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
        <div style={{ marginTop: 12, padding: 10, background: message.includes("Error") ? "#fbeae8" : "var(--brand-tint)", borderRadius: 6, fontSize: 13 }}>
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

function DocumentsTab({ agentId }: { agentId: string }) {
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  async function loadDocs() {
    try {
      const res = await fetch(`/api/agents/${agentId}/documents`);
      if (!res.ok) throw new Error("Error cargando documentos");
      const data = await res.json();
      setDocs(data.documents || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    }
    setLoading(false);
  }

  useEffect(() => { loadDocs(); }, [agentId]);

  // Poll OCR status cada 3s si hay docs procesando
  useEffect(() => {
    const hasProcessing = docs.some((d) => d.ocr_status === "pending" || d.ocr_status === "processing");
    if (!hasProcessing) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/agents/${agentId}/documents`);
        if (res.ok) {
          const data = await res.json();
          setDocs(data.documents || []);
        }
      } catch { /* ignore */ }
    }, 3000);

    return () => clearInterval(interval);
  }, [agentId, docs]);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadMsg("Subiendo...");
    setError("");

    const form = new FormData();
    form.append("file", file);

    try {
      const res = await fetch("/api/knowledge", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setUploadMsg("");
        setError(data.error || "Error subiendo archivo");
      } else {
        const newDoc = data.doc;
        // Asociar automáticamente al agente
        if (newDoc?.id) {
          await fetch(`/api/agents/${agentId}/documents`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ document_id: newDoc.id }),
          });
        }
        setUploadMsg("Archivo subido. OCR en proceso...");
        await loadDocs();
      }
    } catch {
      setError("Error de conexión");
    }

    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function handleAssociate(docId: string) {
    setAdding(docId);
    try {
      const res = await fetch(`/api/agents/${agentId}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: docId }),
      });
      if (res.ok) {
        setDocs((prev) => prev.map((d) => d.id === docId ? { ...d, agent_id: agentId } : d));
      }
    } catch { /* ignore */ }
    setAdding(null);
  }

  async function handleDisassociate(docId: string) {
    try {
      const res = await fetch(`/api/agents/${agentId}/documents`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: docId }),
      });
      if (res.ok) {
        setDocs((prev) => prev.map((d) => d.id === docId ? { ...d, agent_id: null } : d));
      }
    } catch { /* ignore */ }
  }

  const [retrying, setRetrying] = useState<string | null>(null);

  async function handleRetryOcr(docId: string) {
    setRetrying(docId);
    setDocs((prev) => prev.map((d) => d.id === docId ? { ...d, ocr_status: "processing" } : d));
    try {
      const res = await fetch(`/api/knowledge/${docId}`, { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        await loadDocs();
      } else {
        setDocs((prev) => prev.map((d) => d.id === docId ? { ...d, ocr_status: "error" } : d));
        setError(data.error || "Error en OCR");
      }
    } catch {
      setDocs((prev) => prev.map((d) => d.id === docId ? { ...d, ocr_status: "error" } : d));
      setError("Error de conexión");
    }
    setRetrying(null);
  }

  const [deleting, setDeleting] = useState<string | null>(null);

  async function handleDelete(docId: string) {
    if (!confirm("¿Eliminar este documento? Se borrará permanentemente.")) return;
    setDeleting(docId);
    try {
      const res = await fetch(`/api/knowledge/${docId}`, { method: "DELETE" });
      if (res.ok) {
        setDocs((prev) => prev.filter((d) => d.id !== docId));
      }
    } catch { /* ignore */ }
    setDeleting(null);
  }

  if (loading) return <p className="muted">Cargando documentos...</p>;
  if (error) return <p style={{ color: "#ef4444", fontSize: 13 }}>{error}</p>;

  const agentDocs = docs.filter((d) => d.agent_id === agentId);
  const sharedDocs = docs.filter((d) => d.agent_id !== agentId);

  return (
    <div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
        Los documentos del agente se usan como contexto en sus respuestas.
      </p>

      {/* Upload */}
      <div style={{ marginBottom: 20, padding: 14, background: "var(--surface-2)", borderRadius: 8, border: "1px solid var(--line)" }}>
        <label style={{ fontSize: 13, fontWeight: 600 }}>Subir documento</label>
        <p className="muted" style={{ fontSize: 12, margin: "2px 0 8px" }}>
          PDF, PNG, JPG, TIFF — máx 50 MB
        </p>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.bmp"
          onChange={handleUpload}
          style={{
            background: "var(--surface-2)", border: "1px solid var(--line)",
            color: "var(--text)", borderRadius: 6, padding: "6px 10px",
            fontSize: 13, fontFamily: "inherit", width: "100%",
          }}
          disabled={uploading}
        />
        {uploadMsg && <p style={{ fontSize: 12, color: "#22c55e", marginTop: 6 }}>{uploadMsg}</p>}
      </div>

      {/* Docs del agente */}
      <div style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Documentos del agente ({agentDocs.length})</h3>
        {agentDocs.length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>No hay documentos asociados a este agente</p>
        ) : (
          <div style={{ display: "grid", gap: 6 }}>
            {agentDocs.map((doc) => (
              <div key={doc.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 10, background: "var(--surface-2)", borderRadius: 6 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{doc.filename}</div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>
                    {doc.file_type} · {(doc.file_size / 1024).toFixed(0)}KB
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  {doc.ocr_status === "processing" || doc.ocr_status === "pending" ? (
                    <span style={{ fontSize: 11, color: "var(--cold)" }}>⏳ Procesando...</span>
                  ) : (
                    <span style={{
                      fontSize: 11, padding: "2px 8px", borderRadius: 4,
                      background: doc.ocr_status === "done" ? "var(--brand-tint)" : doc.ocr_status === "error" || doc.ocr_status === "failed" ? "#fbeae8" : "#e8f1fa",
                      color: doc.ocr_status === "done" ? "#22c55e" : doc.ocr_status === "error" || doc.ocr_status === "failed" ? "#ef4444" : "var(--cold)",
                    }}>
                      {doc.ocr_status === "done" ? "✅ OCR listo" : doc.ocr_status === "error" || doc.ocr_status === "failed" ? "❌ Error OCR" : doc.ocr_status}
                    </span>
                  )}
                  {(doc.ocr_status === "error" || doc.ocr_status === "failed") && (
                    <button
                      className="btn btn-ghost"
                      onClick={() => handleRetryOcr(doc.id)}
                      disabled={retrying === doc.id}
                      style={{ padding: "4px 8px", fontSize: 11, color: "var(--cold)" }}
                    >
                      {retrying === doc.id ? "..." : "Reintentar"}
                    </button>
                  )}
                  <button
                    className="btn btn-ghost"
                    onClick={() => handleDisassociate(doc.id)}
                    style={{ padding: "4px 8px", fontSize: 11, color: "#f59e0b" }}
                  >
                    Desasociar
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={() => handleDelete(doc.id)}
                    disabled={deleting === doc.id}
                    style={{ padding: "4px 8px", fontSize: 11, color: "#ef4444" }}
                  >
                    {deleting === doc.id ? "..." : "Eliminar"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Docs compartidos disponibles */}
      {sharedDocs.length > 0 && (
        <div>
          <h3 style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Documentos disponibles ({sharedDocs.length})</h3>
          <div style={{ display: "grid", gap: 6 }}>
            {sharedDocs.map((doc) => (
              <div key={doc.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 10, background: "var(--surface-2)", borderRadius: 6, border: "1px solid var(--line)" }}>
                <div>
                  <div style={{ fontSize: 13 }}>{doc.filename}</div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>
                    {doc.file_type} · {(doc.file_size / 1024).toFixed(0)}KB
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <button
                    className="btn btn-ghost"
                    onClick={() => handleAssociate(doc.id)}
                    disabled={adding === doc.id}
                    style={{ padding: "4px 10px", fontSize: 11 }}
                  >
                    {adding === doc.id ? "..." : "+ Agregar"}
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={() => handleDelete(doc.id)}
                    disabled={deleting === doc.id}
                    style={{ padding: "4px 8px", fontSize: 11, color: "#ef4444" }}
                  >
                    {deleting === doc.id ? "..." : "Eliminar"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tab: Tickets ──────────────────────────────────────────────

function TicketsTab({ agentId }: { agentId: string }) {
  const [tickets, setTickets] = useState<{
    id: string;
    customer_name: string | null;
    customer_message: string;
    agent_summary: string | null;
    ticket_type: string | null;
    conversation_history: Array<{ role: "user" | "assistant"; content: string }> | null;
    status: "pending" | "contacted" | "closed";
    is_test: boolean;
    notes: string | null;
    created_at: string;
    contacted_at: string | null;
    closed_at: string | null;
  }[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("pending");
  const [expandedTicket, setExpandedTicket] = useState<string | null>(null);
  // Visibles por defecto: los tickets del chat de prueba los genera quien está probando
  // este agente, justo acá al lado. Ocultarlos hacía que la lista se viera siempre vacía.
  const [showTest, setShowTest] = useState(true);

  async function loadTickets() {
    try {
      const res = await fetch(`/api/support-tickets?agent_id=${agentId}&status=${filter}&include_test=${showTest}`);
      const data = await res.json();
      setTickets(data.tickets || []);
    } catch { /* ignore */ }
    setLoading(false);
  }

  useEffect(() => { loadTickets(); }, [agentId, filter, showTest]);

  async function updateTicket(ticketId: string, status: "contacted" | "closed") {
    await fetch("/api/support-tickets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket_id: ticketId, status }),
    });
    loadTickets();
  }

  const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
    pending: { label: "Pendiente", color: "#f59e0b", bg: "#f59e0b20" },
    contacted: { label: "Contactado", color: "#3b82f6", bg: "#3b82f620" },
    closed: { label: "Cerrado", color: "#22c55e", bg: "#22c55e20" },
  };

  const TYPE_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
    complaint: { label: "Queja", color: "#ef4444", bg: "#ef444420" },
    technical_support: { label: "Soporte Técnico", color: "#f97316", bg: "#f9731620" },
    information: { label: "Información", color: "#3b82f6", bg: "#3b82f620" },
    special_request: { label: "Solicitud Especial", color: "#8b5cf6", bg: "#8b5cf620" },
    urgency: { label: "Urgencia", color: "#dc2626", bg: "#dc262620" },
    feedback: { label: "Feedback", color: "#22c55e", bg: "#22c55e20" },
    other: { label: "Otro", color: "#6b7280", bg: "#6b728020" },
  };

  if (loading) return <p className="muted">Cargando tickets...</p>;

  return (
    <div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
        Tickets de clientes que necesitan atención humana.
      </p>

      {/* Filtros */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, alignItems: "center" }}>
        {["pending", "contacted", "closed"].map((status) => (
          <button
            key={status}
            className="btn btn-ghost"
            onClick={() => setFilter(status)}
            style={{
              padding: "4px 12px", fontSize: 12,
              background: filter === status ? STATUS_CONFIG[status].bg : "transparent",
              color: filter === status ? STATUS_CONFIG[status].color : "var(--muted)",
              border: `1px solid ${filter === status ? STATUS_CONFIG[status].color : "var(--line)"}`,
            }}
          >
            {STATUS_CONFIG[status].label}
          </button>
        ))}

        <label style={{
          marginLeft: "auto", fontSize: 12, color: "var(--muted)",
          display: "flex", alignItems: "center", gap: 6, cursor: "pointer",
        }}>
          <input
            type="checkbox"
            checked={showTest}
            onChange={(e) => setShowTest(e.target.checked)}
            style={{ cursor: "pointer" }}
          />
          Mostrar pruebas
        </label>
      </div>

      {/* Lista de tickets */}
      {tickets.length === 0 ? (
        <p className="muted" style={{ fontSize: 13 }}>No hay tickets {filter === "pending" ? "pendientes" : filter === "contacted" ? "contactados" : "cerrados"}.</p>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {tickets.map((ticket) => (
            <div key={ticket.id} style={{
              padding: 12, background: "var(--surface-2)", borderRadius: 8,
              border: `1px solid ${STATUS_CONFIG[ticket.status].color}30`,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    {ticket.customer_name || "Cliente anónimo"}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                    {new Date(ticket.created_at).toLocaleString("es-CO")}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 4 }}>
                  {ticket.is_test && (
                    <span style={{
                      fontSize: 11, padding: "2px 8px", borderRadius: 4,
                      background: "var(--surface-3)", color: "var(--muted)",
                      border: "1px dashed var(--line-strong)",
                    }}>
                      Prueba
                    </span>
                  )}
                  {ticket.ticket_type && TYPE_CONFIG[ticket.ticket_type] && (
                    <span style={{
                      fontSize: 11, padding: "2px 8px", borderRadius: 4,
                      background: TYPE_CONFIG[ticket.ticket_type].bg,
                      color: TYPE_CONFIG[ticket.ticket_type].color,
                    }}>
                      {TYPE_CONFIG[ticket.ticket_type].label}
                    </span>
                  )}
                  <span style={{
                    fontSize: 11, padding: "2px 8px", borderRadius: 4,
                    background: STATUS_CONFIG[ticket.status].bg,
                    color: STATUS_CONFIG[ticket.status].color,
                  }}>
                    {STATUS_CONFIG[ticket.status].label}
                  </span>
                </div>
              </div>

              <div style={{ fontSize: 13, marginBottom: 8, lineHeight: 1.5 }}>
                {ticket.customer_message}
              </div>

              {ticket.agent_summary && (
                <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8, fontStyle: "italic" }}>
                  Resumen: {ticket.agent_summary}
                </div>
              )}

              {/* Historial de conversación expandible */}
              {ticket.conversation_history && ticket.conversation_history.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <button
                    onClick={() => setExpandedTicket(expandedTicket === ticket.id ? null : ticket.id)}
                    style={{
                      fontSize: 12, color: "var(--brand)", background: "none",
                      border: "none", cursor: "pointer", padding: 0,
                    }}
                  >
                    {expandedTicket === ticket.id ? "▼ Ocultar conversación" : "▶ Ver conversación completa"}
                  </button>
                  {expandedTicket === ticket.id && (
                    <div style={{
                      marginTop: 8, padding: 10, background: "var(--surface-3)",
                      borderRadius: 6, fontSize: 12, maxHeight: 300, overflow: "auto",
                    }}>
                      {ticket.conversation_history.map((msg, i) => (
                        <div key={i} style={{
                          marginBottom: 6, paddingBottom: 6,
                          borderBottom: i < (ticket.conversation_history?.length ?? 0) - 1 ? "1px solid var(--line)" : "none",
                        }}>
                          <span style={{ fontWeight: 600, color: msg.role === "user" ? "var(--cold)" : "#a78bfa" }}>
                            {msg.role === "user" ? "Cliente" : "Agente"}:
                          </span>
                          <span style={{ marginLeft: 6 }}>{msg.content}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {ticket.status === "pending" && (
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="btn btn-ghost"
                    onClick={() => updateTicket(ticket.id, "contacted")}
                    style={{ fontSize: 11, padding: "4px 10px" }}
                  >
                    Contactado
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={() => updateTicket(ticket.id, "closed")}
                    style={{ fontSize: 11, padding: "4px 10px", color: "#22c55e" }}
                  >
                    Cerrar
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Tab: Content — wizard de libreto → plataformas → salida ────

type ContentPlatform = "linkedin" | "twitter" | "tiktok" | "instagram" | "facebook";
type ContentOutputFormat = "post" | "video_script" | "avatar_video" | "generative_clip";
type ContentDraftStatus = "draft" | "approved";
type ContentOutputStatus = "draft" | "generating" | "published" | "failed";
type WizardStep = "objective" | "draft_review" | "platform_selection" | "outputs";

type ScriptScene = { number: number; visual: string; dialogue: string; on_screen_text: string };
type ScriptContent = { hook: string; scenes: ScriptScene[] };

type ContentDraft = {
  id: string;
  objective: string;
  key_message: string | null;
  talking_points: string[];
  hashtags: string[];
  cta: string | null;
  status: ContentDraftStatus;
  created_at: string;
};

type ContentOutput = {
  id: string;
  draft_id: string;
  platform: ContentPlatform;
  format: ContentOutputFormat;
  body: string;
  script_scenes: ScriptContent | null;
  caption: string | null;
  hashtags: string[];
  video_url: string | null;
  video_error: string | null;
  status: ContentOutputStatus;
  created_at: string;
};

const CONTENT_PLATFORM_FORMATS: Record<ContentPlatform, ContentOutputFormat[]> = {
  linkedin: ["post"],
  twitter: ["post"],
  tiktok: ["video_script", "avatar_video", "generative_clip"],
  instagram: ["video_script", "avatar_video", "generative_clip"],
  facebook: ["video_script", "avatar_video", "generative_clip"],
};

const CONTENT_FORMAT_LABEL: Record<ContentOutputFormat, string> = {
  post: "Post de texto",
  video_script: "Solo guion",
  avatar_video: "Avatar hablando",
  generative_clip: "Clip generativo",
};

const CONTENT_PLATFORM_LABEL: Record<ContentPlatform, string> = {
  linkedin: "LinkedIn", twitter: "Twitter/X", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook",
};

const CONTENT_OUTPUT_STATUS_LABEL: Record<ContentOutputStatus, string> = {
  draft: "Borrador", generating: "Generando...", published: "Publicado", failed: "Falló",
};

const CONTENT_OUTPUT_STATUS_COLOR: Record<ContentOutputStatus, string> = {
  draft: "#3b82f6", generating: "#f59e0b", published: "#22c55e", failed: "#ef4444",
};

// ── Card de una salida individual (reusada en la lista anidada) ──

function OutputCard({ output, onUpdate, onDelete }: {
  output: ContentOutput;
  onUpdate: (updates: Record<string, unknown>) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState(output.body);

  return (
    <div style={{ padding: 12, background: "var(--surface-3)", borderRadius: 8, border: "1px solid var(--line)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>
          {CONTENT_PLATFORM_LABEL[output.platform]} · {CONTENT_FORMAT_LABEL[output.format]}
        </div>
        <span style={{
          fontSize: 11, padding: "2px 8px", borderRadius: 4,
          background: `${CONTENT_OUTPUT_STATUS_COLOR[output.status]}20`,
          color: CONTENT_OUTPUT_STATUS_COLOR[output.status],
        }}>
          {CONTENT_OUTPUT_STATUS_LABEL[output.status]}
        </span>
      </div>

      {output.status === "generating" && (
        <p className="muted" style={{ fontSize: 12 }}>
          Generando video, puede tardar unos minutos. Esta lista se actualiza sola.
        </p>
      )}

      {output.status === "failed" && (
        <div style={{ fontSize: 12, color: "#ef4444", marginBottom: 8 }}>
          {output.video_error || "Falló la generación."}
        </div>
      )}

      {output.video_url && (
        <video src={output.video_url} controls style={{ width: "100%", maxWidth: 320, borderRadius: 6, marginBottom: 8 }} />
      )}

      {editing ? (
        <div style={{ marginBottom: 8 }}>
          <textarea
            value={editBody}
            onChange={(e) => setEditBody(e.target.value)}
            rows={6}
            style={{ ...INPUT_STYLE, resize: "vertical", fontFamily: "monospace", fontSize: 12 }}
          />
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
            <button
              className="btn"
              style={{ fontSize: 11, padding: "4px 10px" }}
              onClick={() => { onUpdate({ body: editBody }); setEditing(false); }}
            >
              Guardar
            </button>
            <button className="btn btn-ghost" style={{ fontSize: 11, padding: "4px 10px" }} onClick={() => setEditing(false)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : output.format !== "post" && output.script_scenes ? (
        <div style={{ fontSize: 12, marginBottom: 8 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Hook: {output.script_scenes.hook}</div>
          {output.script_scenes.scenes.map((scene) => (
            <div key={scene.number} style={{ padding: "6px 0", borderTop: "1px solid var(--line)" }}>
              <div style={{ color: "var(--muted)" }}>Escena {scene.number}</div>
              <div>Se ve: {scene.visual}</div>
              <div>Se dice: {scene.dialogue}</div>
              {scene.on_screen_text && <div>Texto en pantalla: {scene.on_screen_text}</div>}
            </div>
          ))}
          {output.caption && (
            <div style={{ marginTop: 6, padding: 8, background: "var(--surface-2)", borderRadius: 6 }}>
              <div style={{ color: "var(--muted)", fontSize: 11 }}>Caption</div>
              {output.caption}
            </div>
          )}
        </div>
      ) : (
        <div style={{ fontSize: 13, marginBottom: 8, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
          {output.body}
        </div>
      )}

      {output.hashtags.length > 0 && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 8 }}>
          {output.hashtags.map((h) => (
            <span key={h} style={{ fontSize: 11, padding: "2px 8px", borderRadius: 4, background: "#3b82f620", color: "#3b82f6" }}>
              #{h.replace(/^#/, "")}
            </span>
          ))}
        </div>
      )}

      {output.status !== "generating" && !editing && (
        <div style={{ display: "flex", gap: 6 }}>
          <button
            className="btn btn-ghost"
            style={{ fontSize: 11, padding: "4px 10px" }}
            onClick={() => { setEditing(true); setEditBody(output.body); }}
          >
            Editar
          </button>
          {output.status === "draft" && (
            <button
              className="btn btn-ghost"
              style={{ fontSize: 11, padding: "4px 10px", color: "#22c55e" }}
              onClick={() => onUpdate({ status: "published" })}
            >
              Marcar publicado
            </button>
          )}
          <button
            className="btn btn-ghost"
            style={{ fontSize: 11, padding: "4px 10px", color: "#ef4444" }}
            onClick={onDelete}
          >
            Eliminar
          </button>
        </div>
      )}
    </div>
  );
}

// ── Wizard: objetivo → libreto → plataformas → salida ────

type PlatformSelection = {
  platform: ContentPlatform;
  format: ContentOutputFormat;
  estimatedCredits: number | null;
  estimating: boolean;
};

function ContentWizard({ agentId, platforms, initialDraft, initialStep, onClose, onDone }: {
  agentId: string;
  platforms: string[];
  initialDraft?: ContentDraft;
  initialStep?: WizardStep;
  onClose: () => void;
  onDone: () => void;
}) {
  const availablePlatforms = platforms.filter(
    (p): p is ContentPlatform => p in CONTENT_PLATFORM_FORMATS
  );

  const [step, setStep] = useState<WizardStep>(initialStep || "objective");
  const [objective, setObjective] = useState("");
  const [draft, setDraft] = useState<ContentDraft | null>(initialDraft || null);
  const [keyMessage, setKeyMessage] = useState(initialDraft?.key_message || "");
  const [talkingPoints, setTalkingPoints] = useState<string[]>(initialDraft?.talking_points || []);
  const [hashtags, setHashtags] = useState<string[]>(initialDraft?.hashtags || []);
  const [cta, setCta] = useState(initialDraft?.cta || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [selections, setSelections] = useState<PlatformSelection[]>([]);
  const [pendingPlatform, setPendingPlatform] = useState<ContentPlatform | "">("");
  const [pendingFormat, setPendingFormat] = useState<ContentOutputFormat | "">("");
  const [outputResults, setOutputResults] = useState<Record<number, { status: "pending" | "done" | "error"; message?: string }>>({});

  async function handleGenerateDraft() {
    if (!objective.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/agents/${agentId}/content-drafts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objective: objective.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Error generando el libreto");
        setLoading(false);
        return;
      }
      setDraft(data.draft);
      setKeyMessage(data.draft.key_message || "");
      setTalkingPoints(data.draft.talking_points || []);
      setHashtags(data.draft.hashtags || []);
      setCta(data.draft.cta || "");
      setStep("draft_review");
    } catch {
      setError("Error de conexión");
    }
    setLoading(false);
  }

  async function saveDraftEdits(extra?: Record<string, unknown>): Promise<ContentDraft | null> {
    if (!draft) return null;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/agents/${agentId}/content-drafts`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft_id: draft.id, key_message: keyMessage, talking_points: talkingPoints, hashtags, cta, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Error guardando");
        setLoading(false);
        return null;
      }
      setDraft(data.draft);
      setLoading(false);
      return data.draft as ContentDraft;
    } catch {
      setError("Error de conexión");
      setLoading(false);
      return null;
    }
  }

  async function handleApprove() {
    const updated = await saveDraftEdits({ status: "approved" });
    if (updated) setStep("platform_selection");
  }

  const formatOptions = pendingPlatform ? CONTENT_PLATFORM_FORMATS[pendingPlatform] : [];

  function addSelection() {
    if (!pendingPlatform || !pendingFormat) return;
    if (selections.some((s) => s.platform === pendingPlatform && s.format === pendingFormat)) return;
    const needsEstimate = pendingFormat === "avatar_video" || pendingFormat === "generative_clip";
    setSelections((prev) => [...prev, { platform: pendingPlatform, format: pendingFormat, estimatedCredits: null, estimating: needsEstimate }]);
    setPendingPlatform("");
    setPendingFormat("");
  }

  function removeSelection(idx: number) {
    setSelections((prev) => prev.filter((_, i) => i !== idx));
  }

  // Estimar costo de cada selección de video recién agregada (una vez, no en loop).
  useEffect(() => {
    selections.forEach((sel, idx) => {
      if (!sel.estimating || !draft) return;
      fetch(`/api/agents/${agentId}/content-outputs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft_id: draft.id, platform: sel.platform, format: sel.format, confirm: false }),
      })
        .then((r) => r.json())
        .then((data) => {
          setSelections((prev) => prev.map((s, i) => (i === idx ? { ...s, estimatedCredits: data.estimated_credits ?? null, estimating: false } : s)));
        })
        .catch(() => setSelections((prev) => prev.map((s, i) => (i === idx ? { ...s, estimating: false } : s))));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selections.length]);

  async function handleGenerateOutputs() {
    if (!draft || selections.length === 0) return;
    setStep("outputs");
    setOutputResults(Object.fromEntries(selections.map((_, i) => [i, { status: "pending" as const }])));

    await Promise.allSettled(
      selections.map(async (sel, idx) => {
        try {
          const res = await fetch(`/api/agents/${agentId}/content-outputs`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ draft_id: draft.id, platform: sel.platform, format: sel.format, confirm: true }),
          });
          const data = await res.json();
          if (!res.ok) {
            setOutputResults((prev) => ({ ...prev, [idx]: { status: "error", message: data.error } }));
          } else {
            setOutputResults((prev) => ({ ...prev, [idx]: { status: "done" } }));
          }
        } catch {
          setOutputResults((prev) => ({ ...prev, [idx]: { status: "error", message: "Error de conexión" } }));
        }
      })
    );
  }

  return (
    <div style={{ padding: 16, background: "var(--surface-2)", borderRadius: 8, border: "1px solid var(--line)", marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)" }}>
          {step === "objective" && "Paso 1 de 4 · Objetivo"}
          {step === "draft_review" && "Paso 2 de 4 · Revisar libreto"}
          {step === "platform_selection" && "Paso 3 de 4 · Elegir dónde publicar"}
          {step === "outputs" && "Paso 4 de 4 · Generando"}
        </div>
        <button className="btn btn-ghost" style={{ fontSize: 11, padding: "4px 10px" }} onClick={onClose}>Cerrar</button>
      </div>

      {error && <div style={{ fontSize: 12, color: "#ef4444", marginBottom: 12 }}>{error}</div>}

      {step === "objective" && (
        <div style={{ display: "grid", gap: 10 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>
              ¿Cuál es tu objetivo con este contenido?
            </label>
            <textarea
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="ej: promocionar el nuevo menú de la semana, explicar cómo funciona mi servicio..."
              rows={3}
              style={{ ...INPUT_STYLE, resize: "vertical" }}
            />
          </div>
          <button className="btn" onClick={handleGenerateDraft} disabled={!objective.trim() || loading} style={{ justifySelf: "start" }}>
            {loading ? "Generando..." : "Generar libreto"}
          </button>
        </div>
      )}

      {step === "draft_review" && (
        <div style={{ display: "grid", gap: 10 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Mensaje central</label>
            <textarea value={keyMessage} onChange={(e) => setKeyMessage(e.target.value)} rows={2} style={{ ...INPUT_STYLE, resize: "vertical" }} />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Puntos a cubrir</label>
            {talkingPoints.map((point, i) => (
              <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                <input
                  type="text"
                  value={point}
                  onChange={(e) => setTalkingPoints((prev) => prev.map((p, idx) => (idx === i ? e.target.value : p)))}
                  style={INPUT_STYLE}
                />
                <button
                  className="btn btn-ghost"
                  style={{ fontSize: 11, padding: "0 10px" }}
                  onClick={() => setTalkingPoints((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            <button className="btn btn-ghost" style={{ fontSize: 11, padding: "4px 10px" }} onClick={() => setTalkingPoints((prev) => [...prev, ""])}>
              + Agregar punto
            </button>
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Hashtags (separados por coma)</label>
            <input
              type="text"
              value={hashtags.join(", ")}
              onChange={(e) => setHashtags(e.target.value.split(",").map((h) => h.trim()).filter(Boolean))}
              style={INPUT_STYLE}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Llamado a la acción (opcional)</label>
            <input type="text" value={cta} onChange={(e) => setCta(e.target.value)} style={INPUT_STYLE} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-ghost" onClick={() => saveDraftEdits()} disabled={loading}>Guardar cambios</button>
            <button className="btn" onClick={handleApprove} disabled={loading}>Aprobar y continuar</button>
          </div>
        </div>
      )}

      {step === "platform_selection" && (
        <div style={{ display: "grid", gap: 10 }}>
          {availablePlatforms.length === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>Configurá al menos una plataforma en la tab Configuración.</p>
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 10, alignItems: "end" }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Plataforma</label>
                  <select
                    value={pendingPlatform}
                    onChange={(e) => { setPendingPlatform(e.target.value as ContentPlatform); setPendingFormat(""); }}
                    style={INPUT_STYLE}
                  >
                    <option value="">Elegir...</option>
                    {availablePlatforms.map((p) => (
                      <option key={p} value={p}>{CONTENT_PLATFORM_LABEL[p]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Formato</label>
                  <select
                    value={pendingFormat}
                    onChange={(e) => setPendingFormat(e.target.value as ContentOutputFormat)}
                    disabled={!pendingPlatform}
                    style={INPUT_STYLE}
                  >
                    <option value="">Elegir...</option>
                    {formatOptions.map((f) => (
                      <option key={f} value={f}>{CONTENT_FORMAT_LABEL[f]}</option>
                    ))}
                  </select>
                </div>
                <button className="btn btn-ghost" onClick={addSelection} disabled={!pendingPlatform || !pendingFormat}>+ Agregar</button>
              </div>

              {selections.length > 0 && (
                <div style={{ display: "grid", gap: 6 }}>
                  {selections.map((sel, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: "var(--surface-3)", borderRadius: 6, fontSize: 12 }}>
                      <span>{CONTENT_PLATFORM_LABEL[sel.platform]} · {CONTENT_FORMAT_LABEL[sel.format]}</span>
                      <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        {(sel.format === "avatar_video" || sel.format === "generative_clip") && (
                          <span style={{ color: sel.estimatedCredits && sel.estimatedCredits > 500 ? "#f59e0b" : "var(--muted)" }}>
                            {sel.estimating ? "calculando..." : sel.estimatedCredits !== null ? `~${sel.estimatedCredits.toLocaleString()} créditos` : ""}
                          </span>
                        )}
                        <button className="btn btn-ghost" style={{ fontSize: 11, padding: "2px 8px" }} onClick={() => removeSelection(i)}>Quitar</button>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <button className="btn" onClick={handleGenerateOutputs} disabled={selections.length === 0} style={{ justifySelf: "start" }}>
                Generar {selections.length > 1 ? `${selections.length} salidas` : "salida"}
              </button>
            </>
          )}
        </div>
      )}

      {step === "outputs" && (
        <div style={{ display: "grid", gap: 8 }}>
          {selections.map((sel, i) => {
            const result = outputResults[i];
            return (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "8px 12px", background: "var(--surface-3)", borderRadius: 6, fontSize: 12 }}>
                <span>{CONTENT_PLATFORM_LABEL[sel.platform]} · {CONTENT_FORMAT_LABEL[sel.format]}</span>
                <span style={{ color: result?.status === "done" ? "#22c55e" : result?.status === "error" ? "#ef4444" : "#f59e0b" }}>
                  {result?.status === "done" ? "Generado ✓" : result?.status === "error" ? (result.message || "Error") : "Generando..."}
                </span>
              </div>
            );
          })}
          <button className="btn" onClick={onDone} style={{ justifySelf: "start", marginTop: 8 }}>Listo</button>
        </div>
      )}
    </div>
  );
}

// ── Tab principal: lista de libretos con sus salidas anidadas ────

function ContentPiecesTab({ agentId, platforms }: { agentId: string; platforms: string[] }) {
  const [drafts, setDrafts] = useState<ContentDraft[]>([]);
  const [outputsByDraft, setOutputsByDraft] = useState<Record<string, ContentOutput[]>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [wizard, setWizard] = useState<{ initialDraft?: ContentDraft; initialStep?: WizardStep } | null>(null);

  async function loadDrafts() {
    try {
      const res = await fetch(`/api/agents/${agentId}/content-drafts`);
      const data = await res.json();
      setDrafts(data.drafts || []);
    } catch { /* ignore */ }
    setLoading(false);
  }

  useEffect(() => { loadDrafts(); }, [agentId]);

  async function loadOutputsFor(draftId: string) {
    try {
      const res = await fetch(`/api/agents/${agentId}/content-outputs?draft_id=${draftId}`);
      const data = await res.json();
      setOutputsByDraft((prev) => ({ ...prev, [draftId]: data.outputs || [] }));
    } catch { /* ignore */ }
  }

  function toggleExpand(draftId: string) {
    const next = !expanded[draftId];
    setExpanded((prev) => ({ ...prev, [draftId]: next }));
    if (next && !outputsByDraft[draftId]) loadOutputsFor(draftId);
  }

  // Mientras haya alguna salida generando un video, refrescar solo esos drafts.
  useEffect(() => {
    const generatingDraftIds = Object.entries(outputsByDraft)
      .filter(([, outs]) => outs.some((o) => o.status === "generating"))
      .map(([draftId]) => draftId);
    if (generatingDraftIds.length === 0) return;
    const t = setTimeout(() => generatingDraftIds.forEach(loadOutputsFor), 5000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outputsByDraft]);

  async function updateOutput(draftId: string, outputId: string, updates: Record<string, unknown>) {
    await fetch(`/api/agents/${agentId}/content-outputs`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ output_id: outputId, ...updates }),
    });
    loadOutputsFor(draftId);
  }

  async function deleteOutput(draftId: string, outputId: string) {
    if (!window.confirm("¿Eliminar esta salida?")) return;
    await fetch(`/api/agents/${agentId}/content-outputs`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ output_id: outputId }),
    });
    loadOutputsFor(draftId);
  }

  async function deleteDraft(draftId: string) {
    if (!window.confirm("¿Eliminar este libreto y todas sus salidas?")) return;
    await fetch(`/api/agents/${agentId}/content-drafts`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft_id: draftId }),
    });
    loadDrafts();
  }

  function closeWizard() {
    setWizard(null);
    loadDrafts();
  }

  if (loading) return <p className="muted">Cargando contenido...</p>;

  return (
    <div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
        Definí un objetivo, aprobá el libreto, y elegí a qué plataformas adaptarlo — un
        mismo libreto puede generar varias salidas, en momentos distintos.
      </p>

      {wizard ? (
        <ContentWizard
          agentId={agentId}
          platforms={platforms}
          initialDraft={wizard.initialDraft}
          initialStep={wizard.initialStep}
          onClose={closeWizard}
          onDone={closeWizard}
        />
      ) : (
        <button className="btn" onClick={() => setWizard({})} style={{ marginBottom: 20 }}>
          + Nueva pieza de contenido
        </button>
      )}

      {drafts.length === 0 ? (
        <p className="muted" style={{ fontSize: 13 }}>No hay libretos todavía.</p>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {drafts.map((draft) => {
            const outputs = outputsByDraft[draft.id] || [];
            const isExpanded = expanded[draft.id] || false;
            return (
              <div key={draft.id} style={{ padding: 12, background: "var(--surface-2)", borderRadius: 8, border: "1px solid var(--line)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{draft.key_message || draft.objective}</div>
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                      {new Date(draft.created_at).toLocaleString("es-CO")}
                    </div>
                  </div>
                  <span style={{
                    fontSize: 11, padding: "2px 8px", borderRadius: 4,
                    background: draft.status === "approved" ? "#22c55e20" : "#3b82f620",
                    color: draft.status === "approved" ? "#22c55e" : "#3b82f6",
                  }}>
                    {draft.status === "approved" ? "Aprobado" : "Borrador"}
                  </span>
                </div>

                <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                  {draft.status === "draft" && (
                    <button
                      className="btn btn-ghost"
                      style={{ fontSize: 11, padding: "4px 10px" }}
                      onClick={() => setWizard({ initialDraft: draft, initialStep: "draft_review" })}
                    >
                      Continuar
                    </button>
                  )}
                  {draft.status === "approved" && (
                    <button
                      className="btn btn-ghost"
                      style={{ fontSize: 11, padding: "4px 10px" }}
                      onClick={() => setWizard({ initialDraft: draft, initialStep: "platform_selection" })}
                    >
                      + Agregar plataforma
                    </button>
                  )}
                  <button
                    className="btn btn-ghost"
                    style={{ fontSize: 11, padding: "4px 10px", color: "#ef4444" }}
                    onClick={() => deleteDraft(draft.id)}
                  >
                    Eliminar
                  </button>
                  <button
                    className="btn btn-ghost"
                    style={{ fontSize: 11, padding: "4px 10px", marginLeft: "auto" }}
                    onClick={() => toggleExpand(draft.id)}
                  >
                    {isExpanded ? "▼ Ocultar salidas" : `▶ Ver salidas${outputs.length ? ` (${outputs.length})` : ""}`}
                  </button>
                </div>

                {isExpanded && (
                  <div style={{ display: "grid", gap: 8, marginTop: 8, paddingLeft: 12, borderLeft: "2px solid var(--line)" }}>
                    {outputs.length === 0 ? (
                      <p className="muted" style={{ fontSize: 12 }}>Todavía no se generó ninguna salida para este libreto.</p>
                    ) : (
                      outputs.map((output) => (
                        <OutputCard
                          key={output.id}
                          output={output}
                          onUpdate={(updates) => updateOutput(draft.id, output.id, updates)}
                          onDelete={() => deleteOutput(draft.id, output.id)}
                        />
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Tab: Conversations ────────────────────────────────────────

function ConversationsTab({ agentId }: { agentId: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/agents/${agentId}/conversations`)
      .then((r) => {
        if (!r.ok) throw new Error("Error cargando conversaciones");
        return r.json();
      })
      .then((data) => { setConversations(data.conversations || []); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [agentId]);

  if (loading) return <p className="muted">Cargando conversaciones...</p>;
  if (error) return <p style={{ color: "#ef4444", fontSize: 13 }}>{error}</p>;

  return (
    <div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
        Historial de conversaciones de este agente por canal.
      </p>

      {conversations.length === 0 ? (
        <div style={{ textAlign: "center", padding: 30 }}>
          <p className="muted">No hay conversaciones aún</p>
          <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            Las conversaciones aparecerán cuando el agente reciba mensajes
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {conversations.map((conv) => (
            <div key={conv.id} className="card" style={{ padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 12, padding: "2px 8px", background: "#e8f1fa", borderRadius: 4, color: "var(--cold)" }}>
                    {conv.channel}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>{conv.channel_id}</span>
                </div>
                <span style={{ fontSize: 11, color: "var(--muted)" }}>
                  {new Date(conv.created_at).toLocaleDateString("es")}
                </span>
              </div>
              {conv.messages.length > 0 && (
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                  Último: {conv.messages[conv.messages.length - 1].content.substring(0, 80)}...
                </div>
              )}
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                {conv.messages.length} mensajes
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Tab: Test Chat ───────────────────────────────────────────

const TICKET_TYPE_LABELS: Record<string, string> = {
  complaint: "queja",
  technical_support: "soporte técnico",
  information: "información",
  special_request: "solicitud especial",
  urgency: "urgente",
  feedback: "feedback",
  other: "solicitud",
};

function TestTab({ agentId, agentName }: { agentId: string; agentName: string }) {
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; content: string; tokens?: number; creditsUsed?: number; ticketCreated?: boolean; ticketType?: string; ticketRef?: string; eventCreated?: boolean }[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [testUsage, setTestUsage] = useState<TestUsage | null>(null);
  const [error, setError] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch(`/api/agents/${agentId}/run`)
      .then((r) => r.json())
      .then((data) => setTestUsage(data.testUsage))
      .catch(() => {});
  }, [agentId]);

  // El chat de prueba persiste como cualquier canal: al volver, la conversación sigue.
  useEffect(() => {
    fetch(`/api/agents/${agentId}/test-chat`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.messages)) setMessages(data.messages);
      })
      .catch(() => {});
  }, [agentId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleClear() {
    if (clearing || messages.length === 0) return;
    if (!confirm("¿Borrar el historial de prueba? También se borran los tickets y eventos que generó este chat.")) return;

    setClearing(true);
    setError("");
    try {
      const res = await fetch(`/api/agents/${agentId}/test-chat`, { method: "DELETE" });
      if (!res.ok) throw new Error("No se pudo limpiar el historial");
      setMessages([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    }
    setClearing(false);
  }

  async function handleSend() {
    if (!input.trim() || sending) return;
    const msg = input.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: msg }]);
    setSending(true);
    setError("");

    try {
      const res = await fetch(`/api/agents/${agentId}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg, isTest: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error ejecutando");

      setMessages((prev) => [...prev, {
        role: "assistant",
        content: data.output,
        tokens: data.tokens,
        creditsUsed: data.credits_used,
        ticketCreated: data.ticket_created,
        ticketType: data.ticket_type,
        ticketRef: data.ticket_ref,
        eventCreated: data.event_created,
      }]);

      if (data.is_test) {
        setTestUsage((prev) => prev ? {
          ...prev,
          thisMonth: prev.thisMonth + 1,
          creditsSpent: prev.creditsSpent + (data.credits_used ?? 0),
          creditsRemaining: data.credits_remaining ?? prev.creditsRemaining,
        } : null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
      setMessages((prev) => [...prev, { role: "assistant", content: `[Error: ${e instanceof Error ? e.message : "Error"}]` }]);
    }
    setSending(false);
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, gap: 12 }}>
        <p className="muted" style={{ fontSize: 13 }}>
          Probá las respuestas de <strong>{agentName}</strong>. Cada prueba cuesta ~{testUsage?.estimatedCost ?? 5} créditos
          (el costo real del modelo, sin margen). La conversación se guarda, igual que en los canales reales.
        </p>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
          {testUsage && (
            <span style={{ fontSize: 12, color: "var(--muted)", textAlign: "right", lineHeight: 1.4 }}>
              {testUsage.creditsRemaining.toLocaleString("es")} créditos disponibles
              <br />
              <span style={{ fontSize: 11 }}>
                {testUsage.thisMonth} pruebas este mes · {testUsage.creditsSpent} créditos
              </span>
            </span>
          )}
          <button
            onClick={handleClear}
            disabled={clearing || messages.length === 0}
            style={{
              fontSize: 12, padding: "4px 10px", borderRadius: 6,
              border: "1px solid var(--line)", background: "transparent",
              color: messages.length === 0 ? "var(--muted)" : "var(--text)",
              cursor: messages.length === 0 || clearing ? "default" : "pointer",
              opacity: messages.length === 0 ? 0.5 : 1,
            }}
          >
            {clearing ? "Limpiando..." : "Limpiar historial"}
          </button>
        </div>
      </div>

      {/* Chat area */}
      <div style={{
        height: 400, overflowY: "auto", padding: 16,
        background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: 8,
        marginBottom: 12, display: "flex", flexDirection: "column", gap: 12,
      }}>
        {messages.length === 0 && (
          <div style={{ textAlign: "center", color: "var(--muted)", fontSize: 13, marginTop: 80 }}>
            Escribí un mensaje para probar el agente
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} style={{
            alignSelf: m.role === "user" ? "flex-end" : "flex-start",
            maxWidth: "80%",
          }}>
            <div style={{
              padding: "8px 12px", borderRadius: 8, fontSize: 13, lineHeight: 1.5,
              background: m.role === "user" ? "var(--brand)" : "var(--surface-2)",
              color: m.role === "user" ? "#fff" : "var(--text)",
              whiteSpace: "pre-wrap",
            }}>
              {m.content}
            </div>
            {m.ticketCreated && (
              <div style={{
                fontSize: 11, padding: "4px 8px", borderRadius: 4,
                background: "var(--brand-tint)", color: "var(--success)",
                marginTop: 4, display: "inline-block",
              }}>
                ✓ Ticket #{m.ticketRef} creado ({TICKET_TYPE_LABELS[m.ticketType ?? "other"] ?? "solicitud"})
              </div>
            )}
            {m.eventCreated && (
              <div style={{
                fontSize: 11, padding: "4px 8px", borderRadius: 4,
                background: "#e8f1fa", color: "var(--cold)",
                marginTop: 4, display: "inline-block",
              }}>
                ✓ Evento agendado (simulado en modo prueba)
              </div>
            )}
            {m.tokens !== undefined && (
              <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 2 }}>
                {m.tokens} tokens{m.creditsUsed !== undefined ? ` · ${m.creditsUsed} créditos` : ""}
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div style={{ alignSelf: "flex-start", padding: "8px 12px", background: "var(--surface-2)", borderRadius: 8, fontSize: 13, color: "var(--muted)" }}>
            Pensando...
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Input */}
      <div style={{ display: "flex", gap: 8 }}>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
          placeholder="Escribí un mensaje de prueba..."
          disabled={sending}
          style={{ ...INPUT_STYLE, flex: 1 }}
        />
        <button className="btn" onClick={handleSend} disabled={sending || !input.trim()}>
          {sending ? "..." : "Enviar"}
        </button>
      </div>

      {error && (
        <div style={{ marginTop: 8, padding: 8, background: "#fbeae8", borderRadius: 6, fontSize: 12, color: "#ef4444" }}>
          {error}
        </div>
      )}
    </div>
  );
}

// ── Tab: API Keys ──────────────────────────────────────────

function APITab({ agentId, agentType }: { agentId: string; agentType: AgentType }) {
  const [keys, setKeys] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [permissions, setPermissions] = useState<string[]>(["send_message"]);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState<"key" | "secret" | null>(null);
  const [error, setError] = useState("");

  async function loadKeys() {
    const res = await fetch(`/api/agent-api-keys?agent_id=${agentId}`);
    if (res.ok) {
      const data = await res.json();
      setKeys(data.keys || []);
    }
    setLoading(false);
  }

  useEffect(() => { loadKeys(); }, [agentId]);

  async function handleCreate() {
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/agent-api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_id: agentId, name, permissions }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Error al crear la clave");
      } else {
        setNewKey(data.key.api_key);
        setNewSecret(data.key.api_secret);
        setName("");
        setPermissions(["send_message"]);
        loadKeys();
      }
    } catch {
      setError("Error de conexión");
    }
    setCreating(false);
  }

  async function handleRevoke(keyId: string) {
    if (!confirm("¿Eliminar esta clave? No podrás recuperarla.")) return;
    const res = await fetch(`/api/agent-api-keys?id=${keyId}`, { method: "DELETE" });
    if (res.ok) loadKeys();
  }

  function copyToClipboard(text: string, type: "key" | "secret") {
    navigator.clipboard.writeText(text);
    setCopied(type);
    setTimeout(() => setCopied(null), 2000);
  }

  function togglePermission(perm: string) {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  }

  // After creation, show credentials once
  if (newKey && newSecret) {
    return (
      <div>
        <div style={{ padding: 16, background: "var(--brand-tint)", borderRadius: 8, marginBottom: 20 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 8, color: "var(--success)" }}>
            Clave creada — guárdala ahora, solo se muestra una vez
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>API Key</div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <code style={{ flex: 1, padding: "8px 12px", background: "var(--surface-2)", borderRadius: 6, fontSize: 13, wordBreak: "break-all", color: "var(--text)" }}>
                  {newKey}
                </code>
                <button className="btn btn-ghost" style={{ fontSize: 12, padding: "6px 12px" }} onClick={() => copyToClipboard(newKey, "key")}>
                  {copied === "key" ? "Copiado ✓" : "Copiar"}
                </button>
              </div>
            </div>
            <div>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>API Secret</div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <code style={{ flex: 1, padding: "8px 12px", background: "var(--surface-2)", borderRadius: 6, fontSize: 13, wordBreak: "break-all", color: "var(--text)" }}>
                  {newSecret}
                </code>
                <button className="btn btn-ghost" style={{ fontSize: 12, padding: "6px 12px" }} onClick={() => copyToClipboard(newSecret, "secret")}>
                  {copied === "secret" ? "Copiado ✓" : "Copiar"}
                </button>
              </div>
            </div>
          </div>
          <button className="btn btn-ghost" style={{ marginTop: 12 }} onClick={() => { setNewKey(null); setNewSecret(null); }}>
            Cerrar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Create new key */}
      <div style={{ marginBottom: 24 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Nueva clave API</h3>
        <input
          type="text"
          placeholder="Nombre (ej:Producción, Staging)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ width: "100%", padding: "8px 12px", background: "var(--surface-2)", border: "1px solid var(--line-strong)", borderRadius: 6, color: "var(--text)", fontSize: 13, marginBottom: 12 }}
        />
        <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>Permisos</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
          {["send_message", "read_conversations"].map((perm) => (
            <button
              key={perm}
              className={`btn btn-ghost ${permissions.includes(perm) ? "active" : ""}`}
              onClick={() => togglePermission(perm)}
              style={{
                fontSize: 12, padding: "6px 12px", borderRadius: 20,
                background: permissions.includes(perm) ? "var(--brand)" : "transparent",
                color: permissions.includes(perm) ? "#fff" : "var(--muted)",
              }}
            >
              {perm === "send_message" ? "Enviar mensajes" : "Leer conversaciones"}
            </button>
          ))}
        </div>
        {error && <div style={{ padding: 8, background: "#fbeae8", borderRadius: 6, fontSize: 12, marginBottom: 12 }}>{error}</div>}
        <button className="btn" onClick={handleCreate} disabled={creating || !name.trim()}>
          {creating ? "Creando..." : "Crear clave"}
        </button>
      </div>

      {/* Existing keys */}
      <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Claves existentes</h3>
      {loading ? (
        <p className="muted" style={{ fontSize: 13 }}>Cargando...</p>
      ) : keys.length === 0 ? (
        <p className="muted" style={{ fontSize: 13 }}>No hay claves creadas aún</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {keys.map((k) => (
            <div key={k.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: "var(--surface-2)", borderRadius: 8, border: "1px solid var(--line-strong)" }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{k.name}</div>
                <div className="muted" style={{ fontSize: 11 }}>
                  {k.permissions.join(", ")} · {k.times_used || 0} usos
                  {k.last_used_at ? ` · ${new Date(k.last_used_at).toLocaleDateString()}` : ""}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <code style={{ fontSize: 11, color: "var(--muted)", background: "var(--surface-3)", padding: "4px 8px", borderRadius: 4 }}>
                  {k.api_key.slice(0, 12)}...{k.api_key.slice(-4)}
                </code>
                <button
                  className="btn btn-ghost"
                  style={{ color: "#ef4444", fontSize: 12, padding: "4px 10px" }}
                  onClick={() => handleRevoke(k.id)}
                >
                  Revocar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Usage example */}
      <div style={{ marginTop: 24, padding: 16, background: "var(--surface-2)", borderRadius: 8, border: "1px solid var(--line-strong)" }}>
        <h4 style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Ejemplo de uso</h4>
        <pre style={{ fontSize: 12, color: "var(--muted)", overflowX: "auto", whiteSpace: "pre-wrap" }}>
{`curl -X POST ${typeof window !== "undefined" ? window.location.origin : ""}/api/v1/agent \\
  -H "Authorization: Bearer ag_xxx:secret_xxx" \\
  -H "Content-Type: application/json" \\
  -d '{"message": "Hola", "channel": "api"}'`}
        </pre>
      </div>
    </div>
  );
}

// ── Tab: CRM ──────────────────────────────────────────────

function CrmTab({ agentId, agentType }: { agentId: string; agentType: AgentType }) {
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
                color: config.provider === p ? "#fff" : "var(--muted)",
                textTransform: "capitalize",
              }}
            >
              {p}
            </button>
          ))}
        </div>

        {connected ? (
          <div style={{ padding: "10px 14px", background: "var(--brand-tint)", borderRadius: 8, fontSize: 13, color: "var(--success)" }}>
            ✓ Conectado a {config.provider}
          </div>
        ) : (
          <div style={{ padding: "10px 14px", background: "#3b2c1c", borderRadius: 8, fontSize: 13 }}>
            <span style={{ color: "var(--warm)" }}>⚠ No conectado</span>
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
        <div style={{ padding: 10, background: message.includes("Error") ? "#fbeae8" : "var(--brand-tint)", borderRadius: 6, fontSize: 13, marginBottom: 12 }}>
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

function CalendarTab({ agentId, agentType }: { agentId: string; agentType: AgentType }) {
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
                <div style={{ fontSize: 13, color: "var(--success)", fontWeight: 500 }}>✓ Conectado</div>
                <div className="muted" style={{ fontSize: 12 }}>{googleEmail}</div>
              </div>
              <button className="btn btn-ghost" style={{ fontSize: 12, color: "#ef4444" }} onClick={handleDisconnect}>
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
        <div style={{ padding: 10, background: message.includes("Error") ? "#fbeae8" : "var(--brand-tint)", borderRadius: 6, fontSize: 13, marginBottom: 12 }}>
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

function ChannelsTab({ agentId }: { agentId: string }) {
  const [channels, setChannels] = useState<any[]>([]);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  // Forms de credenciales
  const [tgToken, setTgToken] = useState("");
  const [waPhone, setWaPhone] = useState("");
  const [waToken, setWaToken] = useState("");

  // Estado del webhook de Telegram
  const [tgWebhook, setTgWebhook] = useState<{ url: string; pendingUpdateCount: number } | null>(null);
  const [tgWebhookLoading, setTgWebhookLoading] = useState(false);

  // WhatsApp line request
  const [waRequestLoading, setWaRequestLoading] = useState(false);
  const [waRequestStatus, setWaRequestStatus] = useState<string | null>(null);

  // Cargar datos
  useEffect(() => {
    Promise.all([
      fetch("/api/integrations").then(r => r.json()),
      fetch(`/api/agents/${agentId}/channels`).then(r => r.json()),
      fetch("/api/whatsapp-line").then(r => r.json()),
    ]).then(([intData, chData, waData]) => {
      setIntegrations(intData.integrations || []);
      setChannels(chData.channels || []);

      // Check for pending WhatsApp line request
      const pendingRequest = (waData.requests || []).find((r: any) => r.status === "pending");
      if (pendingRequest) {
        setWaRequestStatus("pending");
      }

      // Precargar credenciales existentes
      for (const int of intData.integrations || []) {
        if (int.provider === "telegram") {
          setTgToken(int.config?.bot_token || "");
        } else if (int.provider === "whatsapp" && !int.platform_provided) {
          // Only load user-provided credentials, not platform-provided
          setWaPhone(int.config?.phone_number_id || "");
          setWaToken(int.config?.access_token || "");
        }
      }
    }).catch(() => {}).finally(() => setLoading(false));
  }, [agentId]);

  function getIntegrationStatus(provider: string) {
    return integrations.find(i => i.provider === provider);
  }

  function getChannelActive(channel: string) {
    return channels.find(c => c.channel === channel)?.active ?? false;
  }

  // Guardar credenciales de Telegram
  async function saveTelegram() {
    setSaving("telegram");
    setMessage("");
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "telegram",
          credentials: { bot_token: tgToken },
        }),
      });
      if (!res.ok) throw new Error("Error guardando credenciales");
      const data = await res.json();
      setIntegrations(prev => {
        const idx = prev.findIndex(i => i.provider === "telegram");
        if (idx >= 0) { prev[idx] = data.integration; return [...prev]; }
        return [...prev, data.integration];
      });
      setMessage("Credenciales de Telegram guardadas");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error");
    }
    setSaving(null);
  }

  // Guardar credenciales de WhatsApp
  async function saveWhatsApp() {
    setSaving("whatsapp");
    setMessage("");
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "whatsapp",
          credentials: { phone_number_id: waPhone, access_token: waToken },
        }),
      });
      if (!res.ok) throw new Error("Error guardando credenciales");
      const data = await res.json();
      setIntegrations(prev => {
        const idx = prev.findIndex(i => i.provider === "whatsapp");
        if (idx >= 0) { prev[idx] = data.integration; return [...prev]; }
        return [...prev, data.integration];
      });
      setMessage("Credenciales de WhatsApp guardadas");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error");
    }
    setSaving(null);
  }

  // Solicitar línea de WhatsApp de la plataforma
  async function requestWhatsAppLine() {
    setWaRequestLoading(true);
    setMessage("");
    try {
      const res = await fetch("/api/whatsapp-line", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_id: agentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al solicitar línea");
      setWaRequestStatus("pending");
      setMessage("Solicitud enviada. El administrador procesará tu solicitud.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error");
    }
    setWaRequestLoading(false);
  }

  // Configurar webhook de Telegram
  async function configureTelegramWebhook() {
    setTgWebhookLoading(true);
    setMessage("");
    try {
      const res = await fetch("/api/integrations/telegram-webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error configurando webhook");
      setMessage(`Webhook configurado: ${data.url}`);
      // Actualizar info del webhook
      const infoRes = await fetch("/api/integrations/telegram-webhook");
      const infoData = await infoRes.json();
      setTgWebhook(infoData);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error");
    }
    setTgWebhookLoading(false);
  }

  // Toggle canal
  async function toggleChannel(channel: string) {
    const active = getChannelActive(channel);
    setSaving(channel);
    setMessage("");
    try {
      if (active) {
        await fetch(`/api/agents/${agentId}/channels?channel=${channel}`, { method: "DELETE" });
        setChannels(prev => prev.filter(c => c.channel !== channel));
      } else {
        const res = await fetch(`/api/agents/${agentId}/channels`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel, active: true }),
        });
        if (!res.ok) throw new Error("Error activando canal");
        const data = await res.json();
        setChannels(prev => {
          const idx = prev.findIndex(c => c.channel === channel);
          if (idx >= 0) { prev[idx] = data.channel; return [...prev]; }
          return [...prev, data.channel];
        });
        setMessage(`Canal ${channel} activado`);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error");
    }
    setSaving(null);
  }

  const INPUT_STYLE = {
    width: "100%", padding: "8px 12px", background: "var(--surface-3)", border: "1px solid var(--line)",
    borderRadius: 6, color: "var(--text)", fontSize: 13,
  };

  if (loading) return <p className="muted">Cargando canales...</p>;

  const webhookBase = process.env.NEXT_PUBLIC_APP_URL || "https://tu-dominio.com";

  const channelDefs = [
    { key: "whatsapp", name: "WhatsApp", icon: "📱", desc: "WhatsApp Business API" },
    { key: "telegram", name: "Telegram", icon: "✈️", desc: "Telegram Bot API" },
    { key: "web", name: "Web Chat", icon: "🌐", desc: "Widget para tu sitio web" },
    { key: "email", name: "Email", icon: "📧", desc: "Respuestas por email" },
  ];

  return (
    <div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
        Configurá los canales por los que este agente recibe y envía mensajes.
      </p>

      {message && (
        <div style={{ marginBottom: 12, padding: 10, borderRadius: 6, fontSize: 13,
          background: message.includes("Error") ? "#fbeae8" : "var(--brand-tint)",
          color: message.includes("Error") ? "var(--hot)" : "var(--success)",
        }}>
          {message}
        </div>
      )}

      <div style={{ display: "grid", gap: 12 }}>
        {channelDefs.map((ch) => {
          const integration = getIntegrationStatus(ch.key);
          const isActive = getChannelActive(ch.key);
          const isAvailable = ch.key === "whatsapp" || ch.key === "telegram";

          return (
            <div key={ch.key} style={{
              padding: 16, background: "var(--surface-2)", borderRadius: 8,
              border: `1px solid ${isActive ? "#22c55e40" : "var(--line)"}`,
            }}>
              {/* Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <span style={{ fontSize: 24 }}>{ch.icon}</span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{ch.name}</div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>{ch.desc}</div>
                  </div>
                </div>
                {isAvailable ? (
                  <button
                    onClick={() => toggleChannel(ch.key)}
                    disabled={saving === ch.key}
                    style={{
                      padding: "6px 16px", borderRadius: 6, fontSize: 12, fontWeight: 600,
                      background: isActive ? "#22c55e20" : "#1e293b",
                      color: isActive ? "#22c55e" : "var(--muted)",
                      border: `1px solid ${isActive ? "#22c55e" : "var(--line)"}`,
                      cursor: "pointer",
                    }}
                  >
                    {saving === ch.key ? "..." : isActive ? "Activo" : "Inactivo"}
                  </button>
                ) : (
                  <span style={{ fontSize: 11, padding: "2px 8px", background: "#e8f1fa", borderRadius: 4, color: "var(--cold)" }}>
                    Próximamente
                  </span>
                )}
              </div>

              {/* Estado de integración */}
              {isAvailable && (
                <div style={{ fontSize: 12, color: integration ? "#22c55e" : "#f59e0b", marginBottom: 8 }}>
                  {integration
                    ? `✓ Integración configurada (${integration.status})`
                    : "⚠ Sin credenciales configuradas"}
                </div>
              )}

              {/* Formulario de credenciales */}
              {ch.key === "telegram" && isAvailable && (
                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  <input
                    type="password"
                    placeholder="Bot Token (de @BotFather)"
                    value={tgToken}
                    onChange={(e) => setTgToken(e.target.value)}
                    style={INPUT_STYLE}
                  />
                  <button
                    className="btn"
                    onClick={saveTelegram}
                    disabled={saving === "telegram" || !tgToken}
                    style={{ fontSize: 12, padding: "6px 12px" }}
                  >
                    {saving === "telegram" ? "Guardando..." : "Guardar credenciales"}
                  </button>
                </div>
              )}

              {ch.key === "whatsapp" && isAvailable && (
                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  {/* Check if user has platform-provided WhatsApp */}
                  {integration?.platform_provided ? (
                    <div style={{ padding: 10, background: "var(--brand-tint)", borderRadius: 6, fontSize: 12 }}>
                      <div style={{ color: "#22c55e", fontWeight: 600, marginBottom: 4 }}>
                        ✓ Línea de WhatsApp activa
                      </div>
                      <div style={{ color: "var(--muted)", fontSize: 11 }}>
                        Línea proporcionada por la plataforma. No se muestran las credenciales por seguridad.
                      </div>
                    </div>
                  ) : waRequestStatus === "pending" ? (
                    <div style={{ padding: 10, background: "#fbf0dd", borderRadius: 6, fontSize: 12 }}>
                      <div style={{ color: "var(--warm)", fontWeight: 600, marginBottom: 4 }}>
                        ⏳ Solicitud pendiente
                      </div>
                      <div style={{ color: "var(--warm)", fontSize: 11 }}>
                        Tu solicitud de línea está siendo procesada por el administrador.
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Option 1: Request platform line */}
                      <div style={{ padding: 10, background: "#e8f1fa", borderRadius: 6, fontSize: 12 }}>
                        <div style={{ color: "var(--cold)", fontWeight: 600, marginBottom: 4 }}>
                          ¿No tenés credenciales de WhatsApp?
                        </div>
                        <div style={{ color: "var(--muted)", fontSize: 11, marginBottom: 8 }}>
                          Solicitá una línea proporcionada por la plataforma. Costo adicional de créditos por uso.
                        </div>
                        <button
                          className="btn"
                          onClick={requestWhatsAppLine}
                          disabled={waRequestLoading}
                          style={{ fontSize: 11, padding: "6px 12px" }}
                        >
                          {waRequestLoading ? "Enviando..." : "Solicitar línea de WhatsApp"}
                        </button>
                      </div>

                      {/* Option 2: Add own credentials */}
                      <div style={{ borderTop: "1px solid var(--line)", paddingTop: 8, marginTop: 4 }}>
                        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 6 }}>
                          O agregá tus propias credenciales (no tenés costo de créditos extra):
                        </div>
                        <input
                          type="text"
                          placeholder="Phone Number ID (de Meta Business)"
                          value={waPhone}
                          onChange={(e) => setWaPhone(e.target.value)}
                          style={INPUT_STYLE}
                        />
                        <input
                          type="password"
                          placeholder="Access Token (de Meta Business)"
                          value={waToken}
                          onChange={(e) => setWaToken(e.target.value)}
                          style={{ ...INPUT_STYLE, marginTop: 8 }}
                        />
                        <button
                          className="btn"
                          onClick={saveWhatsApp}
                          disabled={saving === "whatsapp" || !waPhone || !waToken}
                          style={{ fontSize: 12, padding: "6px 12px", marginTop: 8 }}
                        >
                          {saving === "whatsapp" ? "Guardando..." : "Guardar credenciales"}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Webhook info */}
              {isActive && isAvailable && (
                <div style={{ marginTop: 8, padding: 10, background: "var(--surface-3)", borderRadius: 6, fontSize: 12 }}>
                  <div style={{ color: "var(--muted)", marginBottom: 6 }}>
                    <strong>Webhook URL:</strong> Configurá esta URL en {ch.key === "whatsapp" ? "Meta Business" : "@BotFather"}:
                  </div>
                  <code style={{ display: "block", padding: 8, background: "var(--surface-2)", borderRadius: 4, fontSize: 11, color: "var(--cold)", wordBreak: "break-all" }}>
                    {ch.key === "whatsapp"
                      ? `${webhookBase}/api/webhooks/whatsapp?agent_id=${agentId}`
                      : `${webhookBase}/api/webhooks/telegram?agent_id=${agentId}`}
                  </code>
                  {ch.key === "telegram" && integration && (
                    <button
                      className="btn"
                      onClick={configureTelegramWebhook}
                      disabled={tgWebhookLoading}
                      style={{ marginTop: 8, fontSize: 11, padding: "4px 10px" }}
                    >
                      {tgWebhookLoading ? "Configurando..." : "Configurar webhook automáticamente"}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────

export default function AgentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [agent, setAgent] = useState<Agent | null>(null);
  const [config, setConfig] = useState<Record<string, unknown>>({});
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [message, setMessage] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("config");
  const [usageStats, setUsageStats] = useState<UsageStats | null>(null);
  const [creditBalance, setCreditBalance] = useState<CreditBalance | null>(null);

  async function load() {
    try {
      const res = await fetch(`/api/agents/${id}`);
      if (!res.ok) {
        router.push("/agents");
        return;
      }
      const data = await res.json();
      setAgent(data.agent);
      setConfig(data.agent.config || {});
      setName(data.agent.name);

      const statsRes = await fetch(`/api/agents/${id}/run`);
      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setUsageStats(statsData.stats);
        setCreditBalance(statsData.creditBalance);
      }
    } catch {
      setMessage("Error de conexión");
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, [id]);

  async function handleSave() {
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch(`/api/agents/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, config }),
      });
      if (res.ok) setMessage("Guardado correctamente");
      else {
        const data = await res.json();
        setMessage(data.error || "Error al guardar");
      }
    } catch {
      setMessage("Error de conexión");
    }
    setSaving(false);
  }

  async function handleToggle() {
    setToggling(true);
    try {
      const res = await fetch(`/api/agents/${id}/toggle`, { method: "POST" });
      const data = await res.json();
      if (agent) setAgent({ ...agent, status: data.status });
    } catch { /* ignore */ }
    setToggling(false);
  }

  if (loading) return <div className="wrap"><p className="muted">Cargando...</p></div>;
  if (!agent) return <div className="wrap"><p className="muted">Agente no encontrado</p></div>;

  const info = AGENT_TYPE_INFO[agent.type];
  const showConversations = !HIDE_CONVERSATIONS.includes(agent.type);

  const tabs = [
    { key: "config" as Tab, label: "Configuración", show: true },
    { key: "prompt" as Tab, label: "Prompt IA", show: true },
    { key: "docs" as Tab, label: "Documentos", show: true },
    { key: "channels" as Tab, label: "Canales", show: true },
    { key: "crm" as Tab, label: "CRM", show: true },
    { key: "calendar" as Tab, label: "Calendario", show: true },
    { key: "api" as Tab, label: "API", show: true },
    { key: "test" as Tab, label: "Probar", show: true },
    { key: "conversations" as Tab, label: "Conversaciones", show: showConversations },
    { key: "tickets" as Tab, label: "Tickets", show: agent.type === "support" },
    { key: "content" as Tab, label: "Contenido", show: agent.type === "content" },
  ].filter((t) => t.show);

  return (
    <div className="wrap" style={{ maxWidth: 700, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24 }}>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <span style={{ fontSize: 40 }}>{info.icon}</span>
          <div>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{
                fontSize: 20, fontWeight: 700, background: "transparent",
                border: "none", color: "var(--text)", fontFamily: "inherit", padding: 0,
              }}
            />
            <div className="muted" style={{ fontSize: 14 }}>{info.name}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            className={`btn ${agent.status === "active" ? "btn-ghost" : ""}`}
            onClick={handleToggle}
            disabled={toggling}
          >
            {toggling ? "..." : agent.status === "active" ? "Pausar" : "Activar"}
          </button>
          <a href="/agents" className="btn btn-ghost" style={{ textDecoration: "none" }}>
            ← Volver
          </a>
        </div>
      </div>

      {/* Usage stats + Credit balance */}
      {usageStats && (
        <div className="card" style={{ padding: 16, marginBottom: 20 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, textAlign: "center" }}>
            <div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{agent.usage_count}</div>
              <div className="muted" style={{ fontSize: 11 }}>Usos</div>
            </div>
            <div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{usageStats.month_tokens > 0 ? `${(usageStats.month_tokens / 1000).toFixed(0)}k` : "0"}</div>
              <div className="muted" style={{ fontSize: 11 }}>Tokens/mes</div>
            </div>
            <div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>${(usageStats.month_cost_cents / 1000).toFixed(2)}</div>
              <div className="muted" style={{ fontSize: 11 }}>Costo/mes</div>
            </div>
            <div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{usageStats.month_jobs}</div>
              <div className="muted" style={{ fontSize: 11 }}>Ejecuciones</div>
            </div>
          </div>

          {/* Créditos */}
          {creditBalance && creditBalance.limit > 0 && (
            <div style={{ marginTop: 16, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: 12, color: "var(--muted)" }}>Créditos del plan</span>
                <span style={{ fontSize: 13, fontWeight: 600 }}>
                  {creditBalance.used.toLocaleString()} / {creditBalance.limit.toLocaleString()}
                </span>
              </div>
              <div style={{ height: 6, background: "var(--surface-3)", borderRadius: 3 }}>
                <div style={{
                  height: "100%",
                  width: `${Math.min(creditBalance.percentage, 100)}%`,
                  background: creditBalance.percentage > 80 ? "#ef4444" : "var(--brand)",
                  borderRadius: 3,
                  transition: "width 0.3s",
                }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 4 }}>
                <span className="muted">{creditBalance.remaining.toLocaleString()} restantes</span>
                {creditBalance.percentage > 80 && (
                  <a href="/planes" style={{ color: "#ef4444", textDecoration: "none", fontWeight: 600 }}>
                    Actualizar plan →
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: "flex", gap: 0, borderBottom: "1px solid var(--line)", marginBottom: 20 }}>
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: "10px 16px", fontSize: 13, fontWeight: activeTab === tab.key ? 600 : 400,
              background: "transparent", border: "none", borderBottom: `2px solid ${activeTab === tab.key ? "var(--brand)" : "transparent"}`,
              color: activeTab === tab.key ? "var(--text)" : "var(--muted)", cursor: "pointer", fontFamily: "inherit",
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "config" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Configuración</h2>
          {agent.type === "leadgen" && <LeadGenConfig />}
          {agent.type === "support" && <SupportConfig config={config} onChange={setConfig} />}
          {agent.type === "content" && <ContentConfig config={config} onChange={setConfig} />}
          {agent.type === "research" && <ResearchConfig config={config} onChange={setConfig} />}
          {agent.type === "invoice" && <InvoiceConfig config={config} onChange={setConfig} />}
          {message && (
            <div style={{ marginTop: 16, padding: 10, background: message.includes("Error") ? "#fbeae8" : "var(--brand-tint)", borderRadius: 6, fontSize: 13 }}>
              {message}
            </div>
          )}
          <div style={{ display: "flex", gap: 12, marginTop: 20 }}>
            <button className="btn" onClick={handleSave} disabled={saving}>
              {saving ? "Guardando..." : "Guardar cambios"}
            </button>
          </div>
        </div>
      )}

      {activeTab === "prompt" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Prompt IA</h2>
          <PromptTab agentId={id} agentType={agent.type} config={config} onConfigChange={setConfig} />
        </div>
      )}

      {activeTab === "docs" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Documentos</h2>
          <DocumentsTab agentId={id} />
        </div>
      )}

      {activeTab === "channels" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Canales</h2>
          <ChannelsTab agentId={id} />
        </div>
      )}

      {activeTab === "crm" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Integración CRM</h2>
          <CrmTab agentId={id} agentType={agent.type} />
        </div>
      )}

      {activeTab === "calendar" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Google Calendar</h2>
          <CalendarTab agentId={id} agentType={agent.type} />
        </div>
      )}

      {activeTab === "api" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>API del Agente</h2>
          <APITab agentId={id} agentType={agent.type} />
        </div>
      )}

      {activeTab === "test" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Probar agente</h2>
          <TestTab agentId={id} agentName={agent.name} />
        </div>
      )}

      {activeTab === "conversations" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Conversaciones</h2>
          <ConversationsTab agentId={id} />
        </div>
      )}

      {activeTab === "tickets" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Tickets de Soporte</h2>
          <TicketsTab agentId={id} />
        </div>
      )}

      {activeTab === "content" && (
        <div className="card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 16, marginBottom: 16 }}>Piezas de contenido</h2>
          <ContentPiecesTab agentId={id} platforms={(config.platforms as string[]) || []} />
        </div>
      )}
    </div>
  );
}
