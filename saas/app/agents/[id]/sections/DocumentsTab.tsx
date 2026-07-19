"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";

export function DocumentsTab({ agentId }: { agentId: string }) {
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
  if (error) return <p style={{ color: "var(--danger)", fontSize: 13 }}>{error}</p>;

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
        {uploadMsg && <p style={{ fontSize: 12, color: "var(--success)", marginTop: 6 }}>{uploadMsg}</p>}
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
                    <span style={{ fontSize: 11, color: "var(--info)" }}>Procesando…</span>
                  ) : (
                    <span style={{
                      fontSize: 11, padding: "2px 8px", borderRadius: 4,
                      background: doc.ocr_status === "done" ? "var(--brand-tint)" : doc.ocr_status === "error" || doc.ocr_status === "failed" ? "var(--danger-tint)" : "var(--info-tint)",
                      color: doc.ocr_status === "done" ? "var(--success)" : doc.ocr_status === "error" || doc.ocr_status === "failed" ? "var(--danger)" : "var(--info)",
                    }}>
                      {doc.ocr_status === "done" ? "OCR listo" : doc.ocr_status === "error" || doc.ocr_status === "failed" ? "Error OCR" : doc.ocr_status}
                    </span>
                  )}
                  {(doc.ocr_status === "error" || doc.ocr_status === "failed") && (
                    <button
                      className="btn btn-ghost"
                      onClick={() => handleRetryOcr(doc.id)}
                      disabled={retrying === doc.id}
                      style={{ padding: "4px 8px", fontSize: 11, color: "var(--info)" }}
                    >
                      {retrying === doc.id ? "..." : "Reintentar"}
                    </button>
                  )}
                  <button
                    className="btn btn-ghost"
                    onClick={() => handleDisassociate(doc.id)}
                    style={{ padding: "4px 8px", fontSize: 11, color: "var(--warn)" }}
                  >
                    Desasociar
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={() => handleDelete(doc.id)}
                    disabled={deleting === doc.id}
                    style={{ padding: "4px 8px", fontSize: 11, color: "var(--danger)" }}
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
                    style={{ padding: "4px 8px", fontSize: 11, color: "var(--danger)" }}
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

