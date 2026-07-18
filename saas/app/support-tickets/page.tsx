"use client";

import { useState, useEffect } from "react";

type SupportTicket = {
  id: string;
  agent_id: string;
  customer_name: string | null;
  customer_contact: string | null;
  customer_message: string;
  agent_summary: string | null;
  ticket_type: string | null;
  conversation_history: { role: "user" | "assistant"; content: string }[] | null;
  status: "pending" | "contacted" | "closed";
  is_test: boolean;
  notes: string | null;
  created_at: string;
  contacted_at: string | null;
  closed_at: string | null;
};

const TYPE_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  complaint: { label: "Queja", color: "#ef4444", bg: "#ef444420" },
  technical_support: { label: "Soporte técnico", color: "#8b5cf6", bg: "#8b5cf620" },
  information: { label: "Información", color: "#3b82f6", bg: "#3b82f620" },
  special_request: { label: "Solicitud especial", color: "#06b6d4", bg: "#06b6d420" },
  urgency: { label: "Urgente", color: "#f97316", bg: "#f9731620" },
  feedback: { label: "Feedback", color: "#22c55e", bg: "#22c55e20" },
  other: { label: "Otro", color: "var(--muted)", bg: "var(--surface-3)" },
};

type Agent = {
  id: string;
  name: string;
  type: string;
};

const STATUS_CONFIG = {
  pending: { label: "Pendiente", color: "#f59e0b", bg: "#f59e0b20" },
  contacted: { label: "Contactado", color: "#3b82f6", bg: "#3b82f620" },
  closed: { label: "Cerrado", color: "#22c55e", bg: "#22c55e20" },
};

export default function SupportTicketsPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("pending");
  const [expanded, setExpanded] = useState<string | null>(null);
  // Visibles por defecto: si se ocultan, quien prueba el agente no ve nunca sus tickets.
  const [showTest, setShowTest] = useState(true);

  async function load() {
    const [ticketsRes, agentsRes] = await Promise.all([
      fetch(`/api/support-tickets?status=${filter}&include_test=${showTest}`),
      fetch("/api/agents"),
    ]);
    const ticketsData = await ticketsRes.json();
    const agentsData = await agentsRes.json();
    setTickets(ticketsData.tickets || []);
    setAgents(agentsData.agents || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, [filter, showTest]);

  async function updateTicket(ticketId: string, status: "contacted" | "closed", notes?: string) {
    await fetch("/api/support-tickets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket_id: ticketId, status, notes }),
    });
    load();
  }

  function getAgentName(agentId: string): string {
    return agents.find((a) => a.id === agentId)?.name || "Agente";
  }

  if (loading) return <div className="wrap"><p className="muted">Cargando tickets...</p></div>;

  return (
    <div className="wrap" style={{ maxWidth: 700, margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Tickets de Soporte</h1>
          <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            Clientes que necesitan atención humana
          </p>
        </div>
        <a href="/dashboard" className="btn btn-ghost" style={{ textDecoration: "none" }}>
          ← Volver
        </a>
      </div>

      {/* Filtros */}
      <div style={{ display: "flex", gap: 8, marginBottom: 20, alignItems: "center" }}>
        {(["pending", "contacted", "closed"] as const).map((status) => (
          <button
            key={status}
            onClick={() => setFilter(status)}
            className={`btn ${filter === status ? "" : "btn-ghost"}`}
            style={{ fontSize: 13 }}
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

      {tickets.length === 0 ? (
        <div style={{ textAlign: "center", padding: 40 }}>
          <p className="muted">No hay tickets {filter === "pending" ? "pendientes" : `con estado "${filter}"`}</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {tickets.map((ticket) => {
            const statusConf = STATUS_CONFIG[ticket.status];
            const typeConf = ticket.ticket_type ? TYPE_CONFIG[ticket.ticket_type] : null;
            const agentName = getAgentName(ticket.agent_id);
            const minutesAgo = Math.round((Date.now() - new Date(ticket.created_at).getTime()) / 60000);
            const history = ticket.conversation_history ?? [];
            const isOpen = expanded === ticket.id;

            return (
              <div key={ticket.id} className="card" style={{ padding: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{
                      padding: "2px 8px", borderRadius: 4, fontSize: 11, fontWeight: 600,
                      background: statusConf.bg, color: statusConf.color,
                    }}>
                      {statusConf.label}
                    </span>
                    {typeConf && (
                      <span style={{
                        padding: "2px 8px", borderRadius: 4, fontSize: 11, fontWeight: 600,
                        background: typeConf.bg, color: typeConf.color,
                      }}>
                        {typeConf.label}
                      </span>
                    )}
                    {ticket.is_test && (
                      <span style={{
                        padding: "2px 8px", borderRadius: 4, fontSize: 11, fontWeight: 600,
                        background: "var(--surface-3)", color: "var(--muted)", border: "1px dashed var(--line-strong)",
                      }}>
                        Prueba
                      </span>
                    )}
                    <span style={{ fontSize: 12, color: "var(--muted)" }}>
                      vía {agentName}
                    </span>
                  </div>
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>
                    hace {minutesAgo < 60 ? `${minutesAgo} min` : `${Math.round(minutesAgo / 60)}h`}
                  </span>
                </div>

                {/* El problema es lo primero que el dueño necesita leer */}
                {ticket.agent_summary && (
                  <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6, lineHeight: 1.4 }}>
                    {ticket.agent_summary}
                  </div>
                )}

                <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>
                  {ticket.customer_name || "Cliente anónimo"}
                  {ticket.customer_contact && (
                    <span style={{ color: "var(--brand)" }}> · {ticket.customer_contact}</span>
                  )}
                </div>

                {/* En sus propias palabras */}
                {ticket.customer_message && (
                  <div style={{
                    padding: 10, background: "var(--surface-2)", borderRadius: 6,
                    fontSize: 13, lineHeight: 1.5, marginBottom: 8,
                    borderLeft: "3px solid var(--line)",
                  }}>
                    <div style={{ fontSize: 10, color: "var(--muted)", marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.5 }}>
                      El cliente dijo
                    </div>
                    {ticket.customer_message}
                  </div>
                )}

                {history.length > 0 && (
                  <div style={{ marginBottom: 8 }}>
                    <button
                      onClick={() => setExpanded(isOpen ? null : ticket.id)}
                      style={{
                        fontSize: 12, color: "var(--muted)", background: "transparent",
                        border: "none", padding: 0, cursor: "pointer", textDecoration: "underline",
                      }}
                    >
                      {isOpen ? "Ocultar" : "Ver"} conversación completa ({history.length} mensajes)
                    </button>

                    {isOpen && (
                      <div style={{
                        marginTop: 8, padding: 10, background: "var(--surface-2)", borderRadius: 6,
                        display: "flex", flexDirection: "column", gap: 8, maxHeight: 320, overflowY: "auto",
                      }}>
                        {history.map((m, i) => (
                          <div key={i} style={{ alignSelf: m.role === "user" ? "flex-start" : "flex-end", maxWidth: "85%" }}>
                            <div style={{ fontSize: 10, color: "var(--muted)", marginBottom: 2 }}>
                              {m.role === "user" ? "Cliente" : "Agente"}
                            </div>
                            <div style={{
                              padding: "6px 10px", borderRadius: 6, fontSize: 12, lineHeight: 1.45,
                              background: m.role === "user" ? "var(--surface-3)" : "var(--card)",
                              border: m.role === "user" ? "none" : "1px solid var(--line)",
                              whiteSpace: "pre-wrap",
                            }}>
                              {m.content}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {ticket.notes && (
                  <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8, fontStyle: "italic" }}>
                    Notas: {ticket.notes}
                  </div>
                )}

                {ticket.status === "pending" && (
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button
                      className="btn"
                      onClick={() => updateTicket(ticket.id, "contacted")}
                      style={{ fontSize: 12 }}
                    >
                      Marcar contactado
                    </button>
                    <button
                      className="btn btn-ghost"
                      onClick={() => updateTicket(ticket.id, "closed")}
                      style={{ fontSize: 12 }}
                    >
                      Cerrar ticket
                    </button>
                  </div>
                )}

                {ticket.status === "contacted" && (
                  <button
                    className="btn btn-ghost"
                    onClick={() => updateTicket(ticket.id, "closed")}
                    style={{ fontSize: 12, marginTop: 8 }}
                  >
                    Cerrar ticket
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
