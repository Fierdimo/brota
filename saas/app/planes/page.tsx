"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  PLAN_INFO, ADDON_INFO,
  type PlanKey, type AddonKey,
} from "@/lib/plans";

type Subscription = {
  id: string;
  type: string;
  plan: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
  credits_used: number;
  credits_limit: number;
};

type CreditHistoryItem = {
  month: string;
  credits_used: number;
  credits_limit: number;
  breakdown: Record<string, number>;
};

export default function PlanesPage() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [user, setUser] = useState<{ id: string } | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [creditHistory, setCreditHistory] = useState<CreditHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      setUser(user);

      if (user) {
        const [subsRes, historyRes] = await Promise.all([
          fetch("/api/subscriptions"),
          fetch("/api/credit-history"),
        ]);

        const subsData = await subsRes.json();
        setSubscriptions(subsData.subscriptions || []);

        // Credit history
        if (historyRes.ok) {
          const histData = await historyRes.json();
          setCreditHistory(histData.history || []);
        }
      }
      setLoading(false);
    }
    load();
  }, []);

  const isDev = process.env.NODE_ENV !== "production";
  const isSubActive = (s: Subscription) =>
    s.status === "active" ||
    s.status === "trialing" ||
    (isDev && s.status === "past_due") ||
    (s.status === "past_due" &&
      s.current_period_end &&
      new Date(s.current_period_end) > new Date());

  const activeBase = subscriptions.find(
    (s) => s.type === "base" && isSubActive(s)
  );
  const activeAddons = subscriptions.filter(
    (s) => s.type === "addon" && isSubActive(s)
  );

  async function handleChoose(productKey: string) {
    if (!user) {
      // No logueado → signup
      router.push(`/signup?plan=${productKey}`);
      return;
    }

    setBusy(productKey);
    setError("");

    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan: productKey }),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Error");
      setBusy(null);
      return;
    }

    window.location.href = data.url;
  }

  async function handleCancel(subId: string) {
    if (!confirm("¿Cancelar esta suscripción? Seguirá activa hasta el final del periodo.")) return;
    setBusy(subId);
    await fetch("/api/cancel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription_id: subId }),
    });
    // Reload subscriptions
    const res = await fetch("/api/subscriptions");
    const data = await res.json();
    setSubscriptions(data.subscriptions || []);
    setBusy(null);
  }

  const baseKeys: PlanKey[] = ["starter", "growth", "enterprise"];
  const addonKeys: AddonKey[] = ["support", "content", "research", "invoice"];

  return (
    <div className="wrap">
      <h1 style={{ marginBottom: 6 }}>Elige tu plan</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        Automatiza tu negocio con agentes IA especializados.
        Precios en USD. Cancela cuando quieras.
      </p>

      {/* Plan actual del usuario */}
      {user && !loading && (activeBase || activeAddons.length > 0) && (
        <div className="card" style={{ marginBottom: 24, padding: 16 }}>
          <h2 style={{ fontSize: 16, marginBottom: 8 }}>Tu suscripción actual</h2>
          {activeBase ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                className="badge"
                style={{
                  background:
                    activeBase.status === "past_due" ? "#78350f" : "#22c55e20",
                  color:
                    activeBase.status === "past_due" ? "#fbbf24" : "#22c55e",
                }}
              >
                {activeBase.status === "past_due" ? "⚠️ Pago pendiente" : "✓ Activo"}
              </span>
              <span style={{ fontWeight: 600 }}>
                {PLAN_INFO[activeBase.plan as PlanKey]?.name || activeBase.plan}
              </span>
              {activeBase.cancel_at_period_end && (
                <span className="badge" style={{ background: "#eab30820", color: "#eab308" }}>
                  Se cancela el{" "}
                  {new Date(activeBase.current_period_end!).toLocaleDateString("es")}
                </span>
              )}
              {activeBase.status === "past_due" && activeBase.current_period_end && (
                <span className="badge" style={{ background: "#78350f", color: "#fbbf24" }}>
                  Acceso hasta{" "}
                  {new Date(activeBase.current_period_end).toLocaleDateString("es", {
                    day: "numeric",
                    month: "long",
                  })}
                </span>
              )}
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="badge" style={{ background: "#22c55e20", color: "#22c55e" }}>
                ✓ Activo
              </span>
              <span style={{ fontWeight: 600 }}>Solo agentes independientes</span>
            </div>
          )}

          {activeAddons.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Agentes activos:</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {activeAddons.map((a) => (
                  <div key={a.id} style={{
                    display: "flex", alignItems: "center", gap: 6,
                    padding: "4px 10px", background: "#1f2937", borderRadius: 6, fontSize: 13,
                  }}>
                    <span>{ADDON_INFO[a.plan as AddonKey]?.icon}</span>
                    <span>{ADDON_INFO[a.plan as AddonKey]?.name || a.plan}</span>
                    {a.cancel_at_period_end ? (
                      <span style={{ color: "#eab308", fontSize: 11 }}>(cancelando)</span>
                    ) : (
                      <button
                        onClick={() => handleCancel(a.id)}
                        disabled={busy === a.id}
                        style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontSize: 11 }}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Créditos por suscripción ─────────────────────── */}
          {(activeBase || activeAddons.length > 0) && (
            <div style={{ marginTop: 16, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Créditos por servicio</div>
              <div style={{ display: "grid", gap: 10 }}>
                {/* Base plan credits */}
                {activeBase && activeBase.credits_limit > 0 && (() => {
                  const pct = activeBase.credits_limit > 0
                    ? Math.round((activeBase.credits_used / activeBase.credits_limit) * 100)
                    : 0;
                  return (
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <span style={{ fontSize: 12 }}>🎯 LeadGen (plan base)</span>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>
                          {activeBase.credits_used.toLocaleString()} / {activeBase.credits_limit.toLocaleString()}
                        </span>
                      </div>
                      <div style={{ height: 5, background: "#1f2937", borderRadius: 3 }}>
                        <div style={{
                          height: "100%",
                          width: `${Math.min(pct, 100)}%`,
                          background: pct > 80 ? "#ef4444" : "#3b82f6",
                          borderRadius: 3,
                        }} />
                      </div>
                    </div>
                  );
                })()}

                {/* Addon credits */}
                {activeAddons.filter((a) => a.credits_limit > 0).map((a) => {
                  const info = ADDON_INFO[a.plan as AddonKey];
                  const pct = a.credits_limit > 0
                    ? Math.round((a.credits_used / a.credits_limit) * 100)
                    : 0;
                  return (
                    <div key={a.id}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                        <span style={{ fontSize: 12 }}>{info?.icon} {info?.name || a.plan}</span>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>
                          {a.credits_used.toLocaleString()} / {a.credits_limit.toLocaleString()}
                        </span>
                      </div>
                      <div style={{ height: 5, background: "#1f2937", borderRadius: 3 }}>
                        <div style={{
                          height: "100%",
                          width: `${Math.min(pct, 100)}%`,
                          background: pct > 80 ? "#ef4444" : "#3b82f6",
                          borderRadius: 3,
                        }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Historial de créditos ──────────────────────── */}
          {creditHistory.length > 0 && (
            <div style={{ marginTop: 16, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Historial de uso</div>
              <div style={{ display: "grid", gap: 6 }}>
                {creditHistory.map((h) => {
                  const pct = h.credits_limit > 0
                    ? Math.round((h.credits_used / h.credits_limit) * 100)
                    : 0;
                  return (
                    <div key={h.month} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12 }}>
                      <span style={{ minWidth: 60, color: "var(--muted)" }}>{h.month}</span>
                      <div style={{ flex: 1, height: 6, background: "#1f2937", borderRadius: 3 }}>
                        <div style={{
                          height: "100%",
                          width: `${Math.min(pct, 100)}%`,
                          background: pct > 80 ? "#ef4444" : "#3b82f6",
                          borderRadius: 3,
                        }} />
                      </div>
                      <span style={{ minWidth: 80, textAlign: "right", color: "var(--muted)" }}>
                        {h.credits_used.toLocaleString()} / {h.credits_limit.toLocaleString()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Planes base */}
      <h2 style={{ fontSize: 18, marginBottom: 12 }}>Planes base</h2>
      <p className="muted" style={{ marginBottom: 12, fontSize: 13 }}>
        Planes de outreach. Los agentes se contratan por separado.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 32 }}>
        {baseKeys.map((k) => {
          const p = PLAN_INFO[k];
          const isCurrent = activeBase?.plan === k && !activeBase?.cancel_at_period_end;
          const isCancelling = activeBase?.plan === k && activeBase?.cancel_at_period_end;
          return (
            <div
              key={k}
              className="card"
              style={{
                padding: 20,
                opacity: isCancelling ? 0.6 : 1,
                ...(isCurrent ? { borderColor: "#22c55e", borderWidth: 2 } : {}),
                ...(p.popular && !isCurrent && !isCancelling ? { borderColor: "var(--brand)", borderWidth: 2 } : {}),
              }}
            >
              {p.popular && !isCurrent && !isCancelling && <span className="badge">Más elegido</span>}
              {isCurrent && <span className="badge" style={{ background: "#22c55e20", color: "#22c55e" }}>Tu plan</span>}
              {isCancelling && <span className="badge" style={{ background: "#eab30820", color: "#eab308" }}>Cancelando</span>}
              <h3 style={{ margin: "8px 0 2px" }}>{p.name}</h3>
              <div style={{ fontSize: 28, fontWeight: 700 }}>
                {p.price}<span style={{ fontSize: 14, color: "var(--muted)" }}>{p.period}</span>
              </div>

              <ul style={{ margin: "12px 0 16px", paddingLeft: 18, color: "var(--muted)", fontSize: 13 }}>
                {p.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>

              {isCurrent ? (
                <div style={{ display: "flex", gap: 8 }}>
                  <div style={{ flex: 1, textAlign: "center", padding: 8, background: "#22c55e20", borderRadius: 6, color: "#22c55e", fontSize: 13 }}>
                    ✓ Activo
                  </div>
                  <button
                    className="btn btn-ghost"
                    onClick={() => activeBase && handleCancel(activeBase.id)}
                    disabled={busy === activeBase?.id}
                    style={{ fontSize: 13, color: "#ef4444" }}
                  >
                    Cancelar
                  </button>
                </div>
              ) : isCancelling ? (
                <div style={{ textAlign: "center", padding: 8, fontSize: 13, color: "#eab308" }}>
                  Se cancela el {activeBase?.current_period_end ? new Date(activeBase.current_period_end).toLocaleDateString("es") : ""}
                </div>
              ) : activeBase ? (
                <button
                  className="btn"
                  style={{ width: "100%" }}
                  onClick={() => handleChoose(k)}
                  disabled={busy !== null}
                >
                  {busy === k ? "Redirigiendo..." : "Cambiar a este plan"}
                </button>
              ) : (
                <button
                  className="btn"
                  style={{ width: "100%" }}
                  onClick={() => handleChoose(k)}
                  disabled={busy !== null}
                >
                  {busy === k ? "Redirigiendo..." : "Elegir plan"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Agentes independientes */}
      <h2 style={{ fontSize: 18, marginBottom: 4 }}>Agentes independientes</h2>
      <p className="muted" style={{ marginBottom: 12, fontSize: 13 }}>
        Contratá agentes especializados sin necesidad de un plan base.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16 }}>
        {addonKeys.map((k) => {
          const a = ADDON_INFO[k];
          const isCurrent = activeAddons.some((s) => s.plan === k && !s.cancel_at_period_end);
          const isCancelling = activeAddons.some((s) => s.plan === k && s.cancel_at_period_end);
          const sub = activeAddons.find((s) => s.plan === k);
          return (
            <div
              key={k}
              className="card"
              style={{
                padding: 20,
                opacity: isCurrent ? 1 : isCancelling ? 0.6 : 1,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <span style={{ fontSize: 28 }}>{a.icon}</span>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 16 }}>{a.name}</div>
                    <div className="muted" style={{ fontSize: 13 }}>{a.description}</div>
                  </div>
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, whiteSpace: "nowrap" }}>
                  {a.price}<span style={{ fontSize: 12, color: "var(--muted)" }}>{a.period}</span>
                </div>
              </div>

              <div style={{ marginTop: 16 }}>
                {isCurrent ? (
                  <div style={{ display: "flex", gap: 8 }}>
                    <div style={{ flex: 1, textAlign: "center", padding: 8, background: "#22c55e20", borderRadius: 6, color: "#22c55e", fontSize: 13 }}>
                      ✓ Activo
                    </div>
                    <button
                      className="btn btn-ghost"
                      onClick={() => sub && handleCancel(sub.id)}
                      disabled={busy === sub?.id}
                      style={{ fontSize: 13, color: "#ef4444" }}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : isCancelling ? (
                  <div style={{ textAlign: "center", padding: 8, fontSize: 13, color: "#eab308" }}>
                    Se cancela el {sub ? new Date(sub.current_period_end!).toLocaleDateString("es") : ""}
                  </div>
                ) : sub && sub.status === "past_due" ? (
                  <div style={{ display: "flex", gap: 8 }}>
                    <div style={{ flex: 1, textAlign: "center", padding: 8, background: "#78350f", borderRadius: 6, color: "#fbbf24", fontSize: 13 }}>
                      ⚠️ Pago pendiente
                    </div>
                    <button
                      className="btn btn-ghost"
                      onClick={() => sub && handleCancel(sub.id)}
                      disabled={busy === sub?.id}
                      style={{ fontSize: 13, color: "#ef4444" }}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    className="btn"
                    style={{ width: "100%" }}
                    onClick={() => handleChoose(k)}
                    disabled={busy !== null}
                  >
                    {busy === k ? "Redirigiendo..." : "Elegir agente"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <div style={{ marginTop: 16, padding: 12, background: "#3b1c1c", borderRadius: 8, fontSize: 13 }}>
          ❌ {error}
        </div>
      )}

      {/* Login prompt para no logueados */}
      {!user && !loading && (
        <div style={{ textAlign: "center", marginTop: 24 }}>
          <a href="/login" style={{ color: "var(--brand)", fontSize: 14 }}>
            ¿Ya tenés cuenta? Iniciá sesión
          </a>
        </div>
      )}
    </div>
  );
}
