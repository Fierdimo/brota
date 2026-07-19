"use client";

import { useState, useEffect } from "react";
import {
  Card, CardBody, Button, Badge, EmptyState, Icon, PageHeader, Segmented, Skeleton,
} from "@/components/ui";
import { timeAgo } from "@/lib/agent-meta";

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

type Agent = { id: string; name: string; type: string };

type Tone = "neutral" | "success" | "warn" | "danger" | "info" | "brand" | "outline";

/** Tonos del sistema en vez de hexes crudos: un rojo con alpha fijo, pensado
 *  para fondo claro, queda ilegible apenas el tema cambia a oscuro. */
const TYPE_CONFIG: Record<string, { label: string; tone: Tone }> = {
  complaint: { label: "Queja", tone: "danger" },
  technical_support: { label: "Soporte técnico", tone: "info" },
  information: { label: "Información", tone: "neutral" },
  special_request: { label: "Solicitud especial", tone: "brand" },
  urgency: { label: "Urgente", tone: "danger" },
  feedback: { label: "Feedback", tone: "success" },
  other: { label: "Otro", tone: "outline" },
};

const STATUS_CONFIG: Record<SupportTicket["status"], { label: string; tone: Tone }> = {
  pending: { label: "Pendiente", tone: "warn" },
  contacted: { label: "Contactado", tone: "info" },
  closed: { label: "Cerrado", tone: "success" },
};

const STATUS_TABS = [
  { key: "pending" as const, label: "Pendientes" },
  { key: "contacted" as const, label: "Contactados" },
  { key: "closed" as const, label: "Cerrados" },
];

export default function SupportTicketsPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"pending" | "contacted" | "closed">("pending");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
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
    setWorking(ticketId);
    await fetch("/api/support-tickets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket_id: ticketId, status, notes }),
    });
    await load();
    setWorking(null);
  }

  const getAgentName = (agentId: string) =>
    agents.find((a) => a.id === agentId)?.name || "Agente";

  return (
    <div className="wrap wrap-narrow stack-lg">
      <PageHeader
        title="Tickets de soporte"
        subtitle="Clientes que necesitan atención humana."
      />

      <div className="cluster-between">
        <Segmented options={STATUS_TABS} active={filter} onChange={setFilter} />
        <label className="cluster text-sm muted" style={{ gap: 6, margin: 0, cursor: "pointer", fontWeight: 500 }}>
          <input
            type="checkbox"
            checked={showTest}
            onChange={(e) => setShowTest(e.target.checked)}
          />
          Mostrar pruebas
        </label>
      </div>

      {loading ? (
        <div className="stack">
          {[0, 1, 2].map((i) => <Skeleton key={i} height={150} radius={15} />)}
        </div>
      ) : tickets.length === 0 ? (
        <Card>
          <EmptyState
            icon={filter === "pending" ? "checkCircle" : "inbox"}
            title={
              filter === "pending"
                ? "Nada pendiente"
                : `Sin tickets ${filter === "contacted" ? "contactados" : "cerrados"}`
            }
            text={
              filter === "pending"
                ? "Todos los clientes que pidieron ayuda ya fueron atendidos."
                : "Cuando resuelvas tickets van a aparecer acá."
            }
          />
        </Card>
      ) : (
        <div className="stack">
          {tickets.map((ticket) => {
            const statusConf = STATUS_CONFIG[ticket.status];
            const typeConf = ticket.ticket_type ? TYPE_CONFIG[ticket.ticket_type] : null;
            const history = ticket.conversation_history ?? [];
            const isOpen = expanded === ticket.id;
            const busy = working === ticket.id;

            return (
              <Card
                key={ticket.id}
                className="stack"
                accent={ticket.status === "pending" ? "var(--warn)" : undefined}
              >
                <div className="cluster-between">
                  <div className="cluster" style={{ gap: "var(--sp-2)" }}>
                    <Badge tone={statusConf.tone}>{statusConf.label}</Badge>
                    {typeConf && <Badge tone={typeConf.tone}>{typeConf.label}</Badge>}
                    {ticket.is_test && (
                      <Badge tone="outline" icon="play">Prueba</Badge>
                    )}
                  </div>
                  <span className="cluster text-xs faint" style={{ gap: 5, flexWrap: "nowrap" }}>
                    <Icon name="clock" size={12} />
                    {timeAgo(ticket.created_at)}
                  </span>
                </div>

                {/* El resumen es lo primero que el dueño necesita leer. */}
                {ticket.agent_summary && (
                  <h3 style={{ fontSize: "var(--fs-md)", lineHeight: 1.4 }}>{ticket.agent_summary}</h3>
                )}

                <div className="cluster text-sm muted" style={{ gap: "var(--sp-2)" }}>
                  <span className="cluster" style={{ gap: 5 }}>
                    <Icon name="user" size={13} />
                    {ticket.customer_name || "Cliente anónimo"}
                  </span>
                  {ticket.customer_contact && (
                    <span className="cluster" style={{ gap: 5, color: "var(--brand)" }}>
                      <Icon name="messageSquare" size={13} />
                      {ticket.customer_contact}
                    </span>
                  )}
                  <span className="cluster faint" style={{ gap: 5 }}>
                    <Icon name="agents" size={13} />
                    {getAgentName(ticket.agent_id)}
                  </span>
                </div>

                {/* La cita verbatim del cliente, tratada como cita: es el dato
                    de más valor del ticket y merece jerarquía propia. */}
                {ticket.customer_message && (
                  <blockquote className="quote">
                    <div className="eyebrow" style={{ marginBottom: 3 }}>El cliente dijo</div>
                    {ticket.customer_message}
                  </blockquote>
                )}

                {history.length > 0 && (
                  <div>
                    <button
                      className="btn-link text-sm cluster"
                      style={{ gap: 5 }}
                      onClick={() => setExpanded(isOpen ? null : ticket.id)}
                      aria-expanded={isOpen}
                    >
                      <Icon
                        name="chevronRight"
                        size={13}
                        style={{ transform: isOpen ? "rotate(90deg)" : "none", transition: "transform var(--dur) var(--ease)" }}
                      />
                      {isOpen ? "Ocultar" : "Ver"} conversación ({history.length} mensajes)
                    </button>

                    {isOpen && (
                      <div className="transcript">
                        {history.map((m, i) => (
                          <div key={i} className={`bubble-row ${m.role === "user" ? "is-user" : "is-agent"}`}>
                            <div className="text-xs faint" style={{ marginBottom: 2 }}>
                              {m.role === "user" ? "Cliente" : "Agente"}
                            </div>
                            <div className="bubble">{m.content}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {ticket.notes && (
                  <div className="text-sm muted" style={{ fontStyle: "italic" }}>
                    Notas: {ticket.notes}
                  </div>
                )}

                {ticket.status !== "closed" && (
                  <div className="cluster">
                    {ticket.status === "pending" && (
                      <Button
                        size="sm" icon="check" loading={busy}
                        onClick={() => updateTicket(ticket.id, "contacted")}
                      >
                        Marcar contactado
                      </Button>
                    )}
                    <Button
                      variant="ghost" size="sm" icon="x" disabled={busy}
                      onClick={() => updateTicket(ticket.id, "closed")}
                    >
                      Cerrar ticket
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
