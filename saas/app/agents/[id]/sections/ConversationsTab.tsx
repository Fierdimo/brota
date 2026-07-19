"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";

// ── Tab: Conversations ────────────────────────────────────────

export function ConversationsTab({ agentId }: { agentId: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/agents/${agentId}/conversations`)
      .then((r) => {
        if (!r.ok) throw new Error("Error cargando conversaciones");
        return r.json();
      })
      .then((data) => { setConversations(data.conversations || []); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [agentId]);

  if (loading) return <p className="muted">Cargando conversaciones...</p>;
  if (error) return <p style={{ color: "var(--danger)", fontSize: 13 }}>{error}</p>;

  return (
    <div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
        Historial de conversaciones de este agente por canal.
      </p>

      {conversations.length === 0 ? (
        <div style={{ textAlign: "center", padding: 30 }}>
          <p className="muted">No hay conversaciones aún</p>
          <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            Las conversaciones aparecerán cuando el agente reciba mensajes
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {conversations.map((conv) => (
            <div key={conv.id} className="card" style={{ padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 12, padding: "2px 8px", background: "var(--info-tint)", borderRadius: 4, color: "var(--info)" }}>
                    {conv.channel}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>{conv.channel_id}</span>
                </div>
                <span style={{ fontSize: 11, color: "var(--muted)" }}>
                  {new Date(conv.created_at).toLocaleDateString("es")}
                </span>
              </div>
              {conv.messages.length > 0 && (
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                  Último: {conv.messages[conv.messages.length - 1].content.substring(0, 80)}...
                </div>
              )}
              <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                {conv.messages.length} mensajes
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Tab: Test Chat ───────────────────────────────────────────

