"use client";

import { useState, useEffect } from "react";

type WhatsAppLineRequest = {
  id: string;
  user_id: string;
  agent_id: string | null;
  status: string;
  notes: string | null;
  phone_number: string | null;
  activated_at: string | null;
  created_at: string;
  agents?: { name: string; type: string } | null;
};

export default function AdminWhatsAppPage() {
  const [requests, setRequests] = useState<WhatsAppLineRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("pending");
  const [updating, setUpdating] = useState<string | null>(null);

  // Form for approving
  const [approvePhone, setApprovePhone] = useState("");
  const [approveNotes, setApproveNotes] = useState("");

  useEffect(() => {
    loadRequests();
  }, [filter]);

  async function loadRequests() {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/whatsapp-line?status=${filter}`);
      const data = await res.json();
      if (res.ok) {
        setRequests(data.requests || []);
      }
    } catch (e) {
      console.error("Error loading requests:", e);
    }
    setLoading(false);
  }

  async function updateRequest(requestId: string, status: string, phoneNumber?: string, notes?: string) {
    setUpdating(requestId);
    try {
      const res = await fetch("/api/admin/whatsapp-line", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_id: requestId,
          status,
          phone_number: phoneNumber,
          notes,
        }),
      });
      if (res.ok) {
        loadRequests();
        setApprovePhone("");
        setApproveNotes("");
      }
    } catch (e) {
      console.error("Error updating request:", e);
    }
    setUpdating(null);
  }

  return (
    <div>
      <h1 style={{ marginBottom: 16 }}>Solicitudes de WhatsApp</h1>

      {/* Filter tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {["pending", "approved", "active", "rejected"].map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            style={{
              padding: "6px 16px",
              borderRadius: 6,
              fontSize: 13,
              fontWeight: 600,
              background: filter === s ? "var(--brand)" : "var(--card)",
              color: filter === s ? "var(--brand-contrast)" : "var(--muted)",
              border: `1px solid ${filter === s ? "var(--brand)" : "var(--line)"}`,
              cursor: "pointer",
            }}
          >
            {s === "pending" ? "Pendientes" : s === "approved" ? "Aprobadas" : s === "active" ? "Activas" : "Rechazadas"}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="muted">Cargando...</p>
      ) : requests.length === 0 ? (
        <p className="muted">No hay solicitudes {filter === "pending" ? "pendientes" : "en este estado"}.</p>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {requests.map((req) => (
            <div
              key={req.id}
              style={{
                padding: 16,
                background: "var(--card)",
                borderRadius: 8,
                border: "1px solid var(--line)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>
                    {req.agents?.name || "Agente sin nombre"}
                    <span style={{ fontSize: 12, color: "var(--muted)", marginLeft: 8 }}>
                      ({req.agents?.type || req.agent_id})
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    User ID: {req.user_id.slice(0, 8)}...
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    Solicitado: {new Date(req.created_at).toLocaleDateString("es")}
                  </div>
                  {req.phone_number && (
                    <div style={{ fontSize: 12, color: "var(--success)", marginTop: 4 }}>
                      Teléfono: {req.phone_number}
                    </div>
                  )}
                  {req.notes && (
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                      Notas: {req.notes}
                    </div>
                  )}
                </div>

                {req.status === "pending" && (
                  <div style={{ display: "grid", gap: 8, minWidth: 250 }}>
                    <input
                      type="text"
                      placeholder="Phone Number (ej: +573001234567)"
                      value={approvePhone}
                      onChange={(e) => setApprovePhone(e.target.value)}
                      style={{
                        width: "100%", padding: "8px 12px", background: "var(--card)",
                        border: "1px solid var(--line-strong)", borderRadius: 6, fontSize: 13, color: "var(--text)",
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Notas (opcional)"
                      value={approveNotes}
                      onChange={(e) => setApproveNotes(e.target.value)}
                      style={{
                        width: "100%", padding: "8px 12px", background: "var(--card)",
                        border: "1px solid var(--line-strong)", borderRadius: 6, fontSize: 13, color: "var(--text)",
                      }}
                    />
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        onClick={() => updateRequest(req.id, "active", approvePhone, approveNotes)}
                        disabled={updating === req.id || !approvePhone}
                        style={{
                          flex: 1, padding: "8px 12px", borderRadius: 6, fontSize: 12, fontWeight: 600,
                          background: "var(--success)", color: "#000", border: "none", cursor: "pointer",
                        }}
                      >
                        {updating === req.id ? "..." : "Aprobar y Activar"}
                      </button>
                      <button
                        onClick={() => updateRequest(req.id, "rejected", undefined, approveNotes)}
                        disabled={updating === req.id}
                        style={{
                          padding: "8px 12px", borderRadius: 6, fontSize: 12, fontWeight: 600,
                          background: "var(--danger-tint)", color: "var(--danger)", border: "1px solid var(--danger-line)",
                          cursor: "pointer",
                        }}
                      >
                        Rechazar
                      </button>
                    </div>
                  </div>
                )}

                {req.status !== "pending" && (
                  <span
                    style={{
                      padding: "4px 12px",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      background: req.status === "active" ? "var(--success-tint)" : req.status === "approved" ? "var(--info-tint)" : "var(--danger-tint)",
                      color: req.status === "active" ? "var(--success)" : req.status === "approved" ? "var(--info)" : "var(--danger)",
                    }}
                  >
                    {req.status === "active" ? "Activa" : req.status === "approved" ? "Aprobada" : "Rechazada"}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
