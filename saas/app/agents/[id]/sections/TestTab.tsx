"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";

const TICKET_TYPE_LABELS: Record<string, string> = {
  complaint: "queja",
  technical_support: "soporte técnico",
  information: "información",
  special_request: "solicitud especial",
  urgency: "urgente",
  feedback: "feedback",
  lead: "prospecto",
  other: "solicitud",
};

export function TestTab({ agentId, agentName }: { agentId: string; agentName: string }) {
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
              color: m.role === "user" ? "var(--brand-contrast)" : "var(--text)",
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
                Ticket #{m.ticketRef} creado ({TICKET_TYPE_LABELS[m.ticketType ?? "other"] ?? "solicitud"})
              </div>
            )}
            {m.eventCreated && (
              <div style={{
                fontSize: 11, padding: "4px 8px", borderRadius: 4,
                background: "var(--info-tint)", color: "var(--info)",
                marginTop: 4, display: "inline-block",
              }}>
                Evento agendado (simulado en modo prueba)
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
        <div style={{ marginTop: 8, padding: 8, background: "var(--danger-tint)", borderRadius: 6, fontSize: 12, color: "var(--danger)" }}>
          {error}
        </div>
      )}
    </div>
  );
}

// ── Tab: API Keys ──────────────────────────────────────────

