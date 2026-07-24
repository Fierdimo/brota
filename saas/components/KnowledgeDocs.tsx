"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";

/**
 * Gestión de documentos, en dos alcances.
 *
 *   sin `agentId` → conocimiento DEL NEGOCIO: lo ven todos los agentes
 *   con `agentId` → conocimiento DE ESA CAMPAÑA: solo ese agente
 *
 * Antes esto vivía solo dentro del agente y mostraba los documentos globales
 * como "disponibles", con un botón "+ Agregar". Eso quedó al revés con el
 * modelo nuevo: un documento sin `agent_id` YA lo ve este agente, así que
 * "agregarlo" en realidad lo *restringía* a él y se lo sacaba a los demás —
 * exactamente lo contrario de lo que el botón sugería.
 */

type Doc = {
  id: string;
  filename: string;
  file_type: string;
  file_size: number | null;
  ocr_status: string;
  agent_id: string | null;
  created_at: string;
};

const OCR_META: Record<string, { label: string; tint: string; color: string }> = {
  done: { label: "Listo", tint: "var(--success-tint)", color: "var(--success)" },
  error: { label: "Falló el OCR", tint: "var(--danger-tint)", color: "var(--danger)" },
};

export function KnowledgeDocs({ agentId }: { agentId?: string }) {
  const scoped = !!agentId;

  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [limit, setLimit] = useState<{ used: number; limit: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const listUrl = scoped
    ? `/api/knowledge?agent_id=${agentId}`
    : "/api/knowledge?scope=business";

  async function load() {
    try {
      const res = await fetch(listUrl);
      if (!res.ok) throw new Error("Error cargando documentos");
      const data = await res.json();
      setDocs(data.docs || []);
      if (typeof data.limit === "number") setLimit({ used: data.used ?? 0, limit: data.limit });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    }
    setLoading(false);
  }

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [agentId]);

  // El OCR corre en background: mientras haya alguno sin terminar, refrescar.
  useEffect(() => {
    if (!docs.some((d) => d.ocr_status === "pending" || d.ocr_status === "processing")) return;
    const t = setTimeout(load, 3000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs]);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setMsg("Subiendo…");
    setError("");

    const form = new FormData();
    form.append("file", file);
    // El alcance se decide al subir: la API lo guarda con o sin agent_id. Antes
    // se subía y después se asociaba en un segundo request, que podía fallar y
    // dejar el documento en el alcance equivocado.
    if (agentId) form.append("agent_id", agentId);

    try {
      const res = await fetch("/api/knowledge", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setMsg("");
        setError(data.error || "Error subiendo archivo");
      } else {
        setMsg("Subido. Procesando el texto…");
        await load();
      }
    } catch {
      setMsg("");
      setError("Error de conexión");
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function handleRetry(docId: string) {
    setBusy(docId);
    setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, ocr_status: "processing" } : d)));
    try {
      const res = await fetch(`/api/knowledge/${docId}`, { method: "POST" });
      if (res.ok) await load();
      else setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, ocr_status: "error" } : d)));
    } catch {
      setDocs((prev) => prev.map((d) => (d.id === docId ? { ...d, ocr_status: "error" } : d)));
    }
    setBusy(null);
  }

  async function handleDelete(docId: string) {
    if (!confirm("¿Eliminar este documento? Se borra permanentemente.")) return;
    setBusy(docId);
    try {
      const res = await fetch(`/api/knowledge/${docId}`, { method: "DELETE" });
      if (res.ok) setDocs((prev) => prev.filter((d) => d.id !== docId));
    } catch { /* ignore */ }
    setBusy(null);
  }

  if (loading) return <p className="muted text-sm">Cargando documentos…</p>;

  return (
    <div className="stack">
      <p className="muted text-sm">
        {scoped ? (
          <>
            Material que usa <strong>solo esta campaña</strong>. Lo del negocio ya lo
            tiene: esto se suma encima.
          </>
        ) : (
          <>
            Lo que <strong>todos</strong> tus agentes pueden consultar: menú, lista de
            precios, políticas. Se carga una vez y vale para todos.
          </>
        )}
      </p>

      <div>
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.bmp"
          onChange={handleUpload}
          disabled={uploading || (limit ? limit.used >= limit.limit : false)}
          style={{ width: "100%" }}
        />
        <p className="text-xs muted" style={{ marginTop: 4 }}>
          PDF, PNG, JPG, TIFF — máx 50 MB. Se le extrae el texto para que el agente
          pueda citarlo.
          {limit && (
            <> · <strong>{limit.used} de {limit.limit}</strong>{limit.used >= limit.limit && " — borrá alguno para subir otro"}</>
          )}
        </p>
        {msg && <p className="text-xs" style={{ color: "var(--success)", marginTop: 4 }}>{msg}</p>}
        {error && <p className="text-xs" style={{ color: "var(--danger)", marginTop: 4 }}>{error}</p>}
      </div>

      {docs.length === 0 ? (
        <p className="muted text-sm">
          {scoped
            ? "Sin documentos propios. Este agente usa el conocimiento del negocio."
            : "Todavía no subiste ninguno."}
        </p>
      ) : (
        <div style={{ display: "grid", gap: 6 }}>
          {docs.map((doc) => {
            const meta = OCR_META[doc.ocr_status];
            const processing = doc.ocr_status === "pending" || doc.ocr_status === "processing";
            return (
              <div
                key={doc.id}
                className="cluster-between"
                style={{ padding: 10, background: "var(--surface-2)", borderRadius: 6, gap: 10 }}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="text-sm strong truncate">{doc.filename}</div>
                  <div className="text-xs muted">
                    {doc.file_size ? `${(doc.file_size / 1024).toFixed(0)} KB` : doc.file_type}
                  </div>
                </div>
                <div className="cluster" style={{ gap: 6, flexWrap: "nowrap" }}>
                  {processing ? (
                    <span className="text-xs" style={{ color: "var(--info)" }}>Procesando…</span>
                  ) : meta ? (
                    <span
                      className="text-xs"
                      style={{ padding: "2px 8px", borderRadius: 4, background: meta.tint, color: meta.color }}
                    >
                      {meta.label}
                    </span>
                  ) : null}

                  {doc.ocr_status === "error" && (
                    <button
                      className="btn btn-ghost"
                      style={{ fontSize: 11, padding: "4px 8px" }}
                      onClick={() => handleRetry(doc.id)}
                      disabled={busy === doc.id}
                    >
                      Reintentar
                    </button>
                  )}
                  <button
                    className="btn btn-ghost"
                    style={{ fontSize: 11, padding: "4px 8px", color: "var(--danger)" }}
                    onClick={() => handleDelete(doc.id)}
                    disabled={busy === doc.id}
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {scoped && (
        <p className="text-xs muted">
          Los documentos del negocio se gestionan en <Link href="/negocio">Mi negocio</Link>.
        </p>
      )}
    </div>
  );
}
