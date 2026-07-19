"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";

export function TicketsTab({ agentId }: { agentId: string }) {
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
    pending: { label: "Pendiente", color: "var(--warn)", bg: "var(--warn-tint)" },
    contacted: { label: "Contactado", color: "var(--info)", bg: "var(--info-tint)" },
    closed: { label: "Cerrado", color: "var(--success)", bg: "var(--success-tint)" },
  };

  const TYPE_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
    complaint: { label: "Queja", color: "var(--danger)", bg: "var(--danger-tint)" },
    technical_support: { label: "Soporte Técnico", color: "var(--warn)", bg: "var(--warn-tint)" },
    information: { label: "Información", color: "var(--info)", bg: "var(--info-tint)" },
    special_request: { label: "Solicitud Especial", color: "var(--agent-content)", bg: "var(--agent-content-tint)" },
    urgency: { label: "Urgencia", color: "var(--danger)", bg: "var(--danger-tint)" },
    feedback: { label: "Feedback", color: "var(--success)", bg: "var(--success-tint)" },
    other: { label: "Otro", color: "var(--muted)", bg: "var(--surface-3)" },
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
                          <span style={{ fontWeight: 600, color: msg.role === "user" ? "var(--info)" : "var(--agent-content)" }}>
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
                    style={{ fontSize: 11, padding: "4px 10px", color: "var(--success)" }}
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

