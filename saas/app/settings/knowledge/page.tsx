"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";

type KnowledgeDoc = {
  id: string;
  filename: string;
  file_type: string;
  file_size: number | null;
  ocr_status: string;
  ocr_text: string | null;
  okf_content: { entries: Array<{ title: string; content: string }> } | null;
  created_at: string;
};

export default function KnowledgePage() {
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState("");
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeDoc | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/knowledge")
      .then((r) => r.json())
      .then((d) => setDocs(d.docs || []));
  }, []);

  async function upload(file: File) {
    setUploading(true);
    setMsg("Subiendo...");
    const form = new FormData();
    form.append("file", file);

    const res = await fetch("/api/knowledge", {
      method: "POST",
      body: form,
    });
    const data = await res.json();
    if (res.ok) {
      setMsg("Documento subido. OCR en proceso...");
      const r2 = await fetch("/api/knowledge");
      const d2 = await r2.json();
      setDocs(d2.docs || []);
    } else {
      setMsg("Error: " + (data.error || "desconocido"));
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function removeDoc(id: string) {
    await fetch(`/api/knowledge/${id}`, { method: "DELETE" });
    setDocs((prev) => prev.filter((d) => d.id !== id));
    if (selectedDoc?.id === id) setSelectedDoc(null);
  }

  // Estado del OCR como texto con tono, no como emoji: "✅" no dice si el
  // documento quedó listo o si el proceso todavía sigue.
  const STATUS_LABEL: Record<string, { text: string; color: string }> = {
    pending: { text: "En cola", color: "var(--muted)" },
    processing: { text: "Procesando", color: "var(--info)" },
    done: { text: "Listo", color: "var(--success)" },
    error: { text: "Error", color: "var(--danger)" },
  };

  const formatSize = (bytes: number | null) => {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="wrap">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <h1>Corpus de conocimiento</h1>
        <Link href="/settings" className="btn btn-ghost" style={{ textDecoration: "none" }}>
          Área de negocio
        </Link>
      </div>

      <p className="muted" style={{ marginBottom: 20 }}>
        Sube documentos (PDF, imágenes) con información de tu negocio: servicios,
        precios, horarios, catálogos. El sistema extraerá el texto con OCR y lo
        usará como contexto para analizar mejor tus leads.
      </p>

      {/* Upload */}
      <div className="card" style={{ marginBottom: 24 }}>
        <label style={{ fontWeight: 600 }}>Subir documento</label>
        <p className="muted" style={{ fontSize: 13, margin: "4px 0 12px" }}>
          PDF, PNG, JPG, TIFF — máx 50 MB
        </p>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.tiff,.tif,.bmp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
            }}
            style={{
              background: "var(--card)", border: "1px solid var(--line-strong)",
              color: "var(--text)", borderRadius: 8, padding: "8px 12px",
              fontSize: 14, fontFamily: "inherit", flex: 1,
            }}
            disabled={uploading}
          />
        </div>
        {msg && <p className="muted" style={{ marginTop: 8 }}>{msg}</p>}
      </div>

      {/* Lista de documentos */}
      <h2>Documentos ({docs.length})</h2>
      {docs.length === 0 && (
        <div className="card" style={{ textAlign: "center", padding: 40, marginTop: 12 }}>
          <p className="muted">No has subido ningún documento aún.</p>
          <p className="muted" style={{ marginTop: 4, fontSize: 13 }}>
            Sube tu primer documento para construir el corpus de conocimiento de tu negocio.
          </p>
        </div>
      )}

      <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
        {docs.map((doc) => (
          <div
            key={doc.id}
            className="card"
            style={{
              cursor: "pointer",
              borderColor: selectedDoc?.id === doc.id ? "var(--brand)" : undefined,
            }}
            onClick={() => setSelectedDoc(selectedDoc?.id === doc.id ? null : doc)}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <span className="badge" style={{
                  marginRight: 8,
                  color: STATUS_LABEL[doc.ocr_status]?.color ?? "var(--muted)",
                }}>
                  {STATUS_LABEL[doc.ocr_status]?.text ?? "Documento"}
                </span>
                <b>{doc.filename}</b>
                <span className="muted" style={{ fontSize: 13, marginLeft: 8 }}>
                  {doc.file_type} {doc.file_size ? `· ${formatSize(doc.file_size)}` : ""}
                </span>
                <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>
                  · {new Date(doc.created_at).toLocaleDateString("es-CO")}
                </span>
              </div>
              <button
                className="btn btn-ghost"
                onClick={(e) => { e.stopPropagation(); removeDoc(doc.id); }}
                style={{ padding: "4px 10px", fontSize: 12, color: "var(--danger)" }}
              >
                Eliminar
              </button>
            </div>

            {doc.ocr_status === "error" && (
              <div style={{ marginTop: 8, fontSize: 13, color: "var(--danger)" }}>
                Error en OCR. El archivo puede estar corrupto o ser muy complejo.
              </div>
            )}

            {doc.ocr_status === "processing" && (
              <div style={{ marginTop: 8, fontSize: 13 }} className="muted">
                Procesando OCR...
              </div>
            )}

            {/* Expandido */}
            {selectedDoc?.id === doc.id && doc.ocr_status === "done" && (
              <div style={{ marginTop: 12 }}>
                <hr style={{ border: "none", borderTop: "1px solid var(--line)", marginBottom: 12 }} />

                {doc.okf_content?.entries ? (
                  <div>
                    <p className="muted" style={{ fontSize: 13, marginBottom: 8 }}>
                      {doc.okf_content.entries.length} bloques de conocimiento extraídos:
                    </p>
                    {doc.okf_content.entries.map((entry, i) => (
                      <div key={i} style={{
                        background: "var(--surface-2)", borderRadius: 6, padding: 10, marginTop: 6,
                        borderLeft: "3px solid var(--brand)",
                      }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{entry.title}</div>
                        <div style={{ fontSize: 12, marginTop: 4, whiteSpace: "pre-wrap", maxHeight: 200, overflow: "auto" }}>
                          {entry.content.length > 500
                            ? entry.content.slice(0, 500) + "..."
                            : entry.content}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted" style={{ fontSize: 13 }}>
                    {doc.ocr_text
                      ? `Texto extraído: ${doc.ocr_text.length} caracteres`
                      : "Sin contenido extraído"}
                  </p>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
