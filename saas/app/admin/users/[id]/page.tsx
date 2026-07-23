"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";

/**
 * Ficha de un usuario para el back-office.
 *
 * Muestra el brief de cada agente y qué documentos tiene cargados porque ése es
 * el material con el que se diagnostica "mi agente responde cualquier cosa":
 * casi siempre el problema es que el negocio quedó a medio configurar o el brief
 * está vacío, no que el runtime falle.
 *
 * Toda acción exige motivo y queda en el historial de abajo.
 */

type Agent = {
  id: string; type: string; name: string; brief: string;
  status: string; usage_count: number; created_at: string;
};
type Doc = { id: string; filename: string; agent_id: string | null; ocr_status: string };
type AuditEntry = {
  id: string; action: string; detail: Record<string, unknown>;
  created_at: string; admins: { email: string } | null;
};
type Detail = {
  account: { id: string; email: string | null; status: string; created_at: string };
  business: { name: string; business_type: string; city: string; description: string; tone: string } | null;
  agents: Agent[];
  subscription: { status: string; credits_used: number; credits_limit: number; current_period_end: string | null } | null;
  balance: { used: number; limit: number; remaining: number; percentage: number; purchasedCredits: number };
  documents: { business: Doc[]; byAgent: Doc[] };
  auditLog: AuditEntry[];
};

const fmt = (n: number) => n.toLocaleString("es");

const ACTION_LABEL: Record<string, string> = {
  grant_credits: "Créditos otorgados",
  suspend_account: "Cuenta suspendida",
  reactivate_account: "Cuenta reactivada",
  approve_wa_line: "Línea de WhatsApp aprobada",
};

export default function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [d, setD] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [reason, setReason] = useState("");
  const [credits, setCredits] = useState("");

  useEffect(() => { load(); }, [id]);

  async function load() {
    const res = await fetch(`/api/admin/users/${id}`);
    if (res.ok) setD(await res.json());
    setLoading(false);
  }

  async function run(action: string, extra: Record<string, unknown> = {}) {
    if (!reason.trim()) {
      setMsg({ tone: "err", text: "El motivo es obligatorio." });
      return;
    }
    setBusy(true);
    setMsg(null);
    const res = await fetch(`/api/admin/users/${id}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reason, ...extra }),
    });
    const data = await res.json();
    if (res.ok) {
      setMsg({ tone: "ok", text: "Listo, quedó registrado." });
      setReason(""); setCredits("");
      await load();
    } else {
      setMsg({ tone: "err", text: data.error || "Error" });
    }
    setBusy(false);
  }

  if (loading) return <p className="muted">Cargando...</p>;
  if (!d) return <p className="muted">Usuario no encontrado.</p>;

  const suspended = d.account.status === "canceled";

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div>
        <Link href="/admin/users" className="muted" style={{ fontSize: 13 }}>← Usuarios</Link>
        <h1 style={{ marginTop: 6 }}>{d.account.email || "(sin email)"}</h1>
        <p className="muted" style={{ fontSize: 13 }}>
          Alta {new Date(d.account.created_at).toLocaleDateString("es")} · estado{" "}
          <strong>{d.account.status}</strong>
          {d.subscription && <> · suscripción <strong>{d.subscription.status}</strong></>}
        </p>
      </div>

      {msg && (
        <div style={{
          padding: 10, borderRadius: 6, fontSize: 13,
          background: msg.tone === "ok" ? "var(--success-tint)" : "var(--danger-tint)",
          color: msg.tone === "ok" ? "var(--success)" : "var(--danger)",
        }}>
          {msg.text}
        </div>
      )}

      {/* ── Negocio ────────────────────────────────────────────────── */}
      <Section title="Negocio">
        {d.business ? (
          <div style={{ fontSize: 13, display: "grid", gap: 4 }}>
            <div><strong>{d.business.name}</strong> · {d.business.business_type}</div>
            {d.business.city && <div className="muted">{d.business.city}</div>}
            {d.business.description && <div className="muted">{d.business.description}</div>}
            <div className="muted">Tono: {d.business.tone}</div>
            <div className="muted" style={{ marginTop: 4 }}>
              {d.documents.business.length} documento(s) del negocio
              {d.documents.business.some((x) => x.ocr_status !== "done") && " · alguno sin procesar"}
            </div>
          </div>
        ) : (
          <p style={{ fontSize: 13, color: "var(--warn)" }}>
            Sin negocio configurado. Sus agentes responden en genérico — suele ser la
            causa de «el agente no sabe nada de mi empresa».
          </p>
        )}
      </Section>

      {/* ── Saldo ──────────────────────────────────────────────────── */}
      <Section title="Créditos">
        <div style={{ fontSize: 13 }}>
          <div className="tnum">
            {fmt(d.balance.used)} / {fmt(d.balance.limit)} ({d.balance.percentage}%)
          </div>
          <div className="muted">
            {fmt(d.balance.remaining)} disponibles
            {d.balance.purchasedCredits > 0 && <> · {fmt(d.balance.purchasedCredits)} de recargas</>}
          </div>
        </div>
      </Section>

      {/* ── Agentes ────────────────────────────────────────────────── */}
      <Section title={`Agentes (${d.agents.length})`}>
        {d.agents.length === 0 ? (
          <p className="muted" style={{ fontSize: 13 }}>Todavía no creó ninguno.</p>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {d.agents.map((a) => (
              <div key={a.id} style={{ padding: 10, background: "var(--surface-2)", borderRadius: 6, fontSize: 13 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <strong>{a.name}</strong>
                  <span className="muted">{a.type} · {a.status} · {a.usage_count} usos</span>
                </div>
                {a.brief ? (
                  <div className="muted" style={{ marginTop: 4 }}>{a.brief}</div>
                ) : (
                  <div style={{ marginTop: 4, color: "var(--warn)" }}>
                    Sin encargo: no tiene nada que lo distinga de otro del mismo tipo.
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* ── Acciones ───────────────────────────────────────────────── */}
      <Section title="Acciones">
        <p className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
          Todo lo de acá escribe en la cuenta de otra persona y queda registrado con tu
          nombre. El motivo es obligatorio.
        </p>

        <input
          type="text"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Motivo (ej: compensación por el corte del 12/07)"
          style={{ width: "100%", marginBottom: 10 }}
        />

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="number"
            value={credits}
            onChange={(e) => setCredits(e.target.value)}
            placeholder="Créditos"
            style={{ width: 120 }}
          />
          <button
            className="btn"
            disabled={busy || !credits || !reason.trim()}
            onClick={() => run("grant_credits", { credits: Number(credits) })}
          >
            Otorgar créditos
          </button>

          <span style={{ flex: 1 }} />

          {suspended ? (
            <button className="btn btn-ghost" disabled={busy || !reason.trim()} onClick={() => run("reactivate")}>
              Reactivar cuenta
            </button>
          ) : (
            <button
              className="btn btn-ghost"
              style={{ color: "var(--danger)" }}
              disabled={busy || !reason.trim()}
              onClick={() => run("suspend")}
            >
              Suspender cuenta
            </button>
          )}
        </div>

        <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>
          Suspender apaga sus agentes pero <strong>no cancela el cobro en Stripe</strong>:
          son decisiones distintas y hacer las dos de un botón deja al cliente sin servicio
          y sin factura. Reactivar tampoco vuelve a prender los agentes — eso lo decide el
          dueño.
        </p>
      </Section>

      {/* ── Historial ──────────────────────────────────────────────── */}
      <Section title="Historial de intervenciones">
        {d.auditLog.length === 0 ? (
          <p className="muted" style={{ fontSize: 13 }}>Nadie tocó esta cuenta todavía.</p>
        ) : (
          <div style={{ display: "grid", gap: 6 }}>
            {d.auditLog.map((e) => (
              <div key={e.id} style={{ fontSize: 13, display: "flex", gap: 10 }}>
                <span className="muted" style={{ minWidth: 130 }}>
                  {new Date(e.created_at).toLocaleString("es")}
                </span>
                <span style={{ flex: 1 }}>
                  <strong>{ACTION_LABEL[e.action] ?? e.action}</strong>
                  {typeof e.detail?.credits === "number" && <> · {fmt(e.detail.credits as number)} créditos</>}
                  {typeof e.detail?.reason === "string" && (
                    <span className="muted"> — {e.detail.reason as string}</span>
                  )}
                </span>
                <span className="muted">{e.admins?.email ?? "—"}</span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ padding: 16, background: "var(--card)", borderRadius: 8, border: "1px solid var(--line)" }}>
      <h2 style={{ fontSize: 15, marginBottom: 10 }}>{title}</h2>
      {children}
    </div>
  );
}
