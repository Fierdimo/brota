"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";
import { apiPermissionsFor, API_PERMISSION_LABEL } from "@/lib/agent-meta";

const EXAMPLES: Record<"content" | "chat", (origin: string) => string> = {
  content: (origin) =>
    `curl -X POST ${origin}/api/v1/content \\
  -H "Authorization: Bearer ag_xxx:secret_xxx" \\
  -H "Content-Type: application/json" \\
  -d '{"objective": "Anunciar el lanzamiento de nuestro plan anual"}'

# listar lo ya generado
curl "${origin}/api/v1/content?include=outputs" \\
  -H "Authorization: Bearer ag_xxx:secret_xxx"`,
  chat: (origin) =>
    `curl -X POST ${origin}/api/v1/agent \\
  -H "Authorization: Bearer ag_xxx:secret_xxx" \\
  -H "Content-Type: application/json" \\
  -d '{"message": "Hola"}'`,
};

export function APITab({ agentId, agentType }: { agentId: string; agentType: AgentType }) {
  const availablePermissions = apiPermissionsFor(agentType);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const usageExample = EXAMPLES[agentType === "content" ? "content" : "chat"](origin);

  const [keys, setKeys] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  // Arranca con el primer permiso aplicable al tipo, no con uno fijo de chat.
  const [permissions, setPermissions] = useState<string[]>(
    availablePermissions.length ? [availablePermissions[0]] : [],
  );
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
        // Al primer permiso aplicable al tipo, no a uno de chat fijo: en un
        // agente de Contenido el servidor rechazaría "send_message".
        setPermissions(availablePermissions.length ? [availablePermissions[0]] : []);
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
                  {copied === "key" ? "Copiado" : "Copiar"}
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
                  {copied === "secret" ? "Copiado" : "Copiar"}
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
        {/* Solo los permisos que este tipo de agente puede ejercer. Ofrecerle
            "Enviar mensajes" a uno de Contenido era prometer algo que el
            endpoint de chat no hace por él. */}
        <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>Permisos</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
          {availablePermissions.map((perm) => (
            <button
              key={perm}
              className={`btn btn-ghost ${permissions.includes(perm) ? "active" : ""}`}
              onClick={() => togglePermission(perm)}
              title={API_PERMISSION_LABEL[perm].hint}
              style={{
                fontSize: 12, padding: "6px 12px", borderRadius: 20,
                background: permissions.includes(perm) ? "var(--brand)" : "transparent",
                color: permissions.includes(perm) ? "var(--brand-contrast)" : "var(--muted)",
              }}
            >
              {API_PERMISSION_LABEL[perm].label}
            </button>
          ))}
        </div>
        {error && <div style={{ padding: 8, background: "var(--danger-tint)", borderRadius: 6, fontSize: 12, marginBottom: 12 }}>{error}</div>}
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
                  style={{ color: "var(--danger)", fontSize: 12, padding: "4px 10px" }}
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
          {usageExample}
        </pre>
      </div>
    </div>
  );
}

// ── Tab: CRM ──────────────────────────────────────────────

