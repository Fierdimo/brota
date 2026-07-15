"use client";

import { useState, useEffect } from "react";

type SupportTicket = {
  id: string;
  agent_id: string;
  customer_name: string | null;
  customer_contact: string | null;
  customer_message: string;
  agent_summary: string | null;
  status: "pending" | "contacted" | "closed";
  notes: string | null;
  created_at: string;
  contacted_at: string | null;
  closed_at: string | null;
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

  async function load() {
    const [ticketsRes, agentsRes] = await Promise.all([
      fetch(`/api/support-tickets?status=${filter}`),
      fetch("/api/agents"),
    ]);
    const ticketsData = await ticketsRes.json();
    const agentsData = await agentsRes.json();
    setTickets(ticketsData.tickets || []);
    setAgents(agentsData.agents || []);
    setLoading(false);
  }

  useEffect(() => { load(); }, [filter]);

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
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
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
      </div>

      {tickets.length === 0 ? (
        <div style={{ textAlign: "center", padding: 40 }}>
          <p className="muted">No hay tickets {filter === "pending" ? "pendientes" : `con estado "${filter}"`}</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {tickets.map((ticket) => {
            const statusConf = STATUS_CONFIG[ticket.status];
            const agentName = getAgentName(ticket.agent_id);
            const minutesAgo = Math.round((Date.now() - new Date(ticket.created_at).getTime()) / 60000);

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
                    <span style={{ fontSize: 12, color: "var(--muted)" }}>
                      vía {agentName}
                    </span>
                  </div>
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>
                    hace {minutesAgo < 60 ? `${minutesAgo} min` : `${Math.round(minutesAgo / 60)}h`}
                  </span>
                </div>

                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>
                  {ticket.customer_name || "Cliente anónimo"}
                </div>

                {ticket.customer_contact && (
                  <div style={{ fontSize: 12, color: "var(--brand)", marginBottom: 8 }}>
                    📞 {ticket.customer_contact}
                  </div>
                )}

                <div style={{
                  padding: 10, background: "#0a0e1a", borderRadius: 6,
                  fontSize: 13, lineHeight: 1.5, marginBottom: 8,
                }}>
                  {ticket.customer_message}
                </div>

                {ticket.agent_summary && (
                  <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>
                    <strong>Resumen del agente:</strong> {ticket.agent_summary.substring(0, 200)}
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
