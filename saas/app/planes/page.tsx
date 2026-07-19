"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  PLAN_INFO, ADDON_INFO, ADDON_TO_AGENT,
  type PlanKey, type AddonKey,
} from "@/lib/plans";
import { isAgentTypeAvailable, agentMeta } from "@/lib/agent-meta";
import Icon from "@/components/ui/Icon";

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
    <div className="wrap" style={{ maxWidth: 1120 }}>
      <div style={{ textAlign: "center", maxWidth: 620, margin: "16px auto 48px" }}>
        <h1 style={{ marginBottom: 12 }}>Elegí tu plan</h1>
        <p className="muted" style={{ fontSize: 16 }}>
          Automatizá tu negocio con agentes IA especializados. Precios en USD, cancelás cuando quieras.
        </p>
      </div>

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
                    activeBase.status === "past_due" ? "var(--warn-tint)" : "var(--success-tint)",
                  color:
                    activeBase.status === "past_due" ? "var(--warn)" : "var(--success)",
                }}
              >
                {activeBase.status === "past_due" ? "Pago pendiente" : "Activo"}
              </span>
              <span style={{ fontWeight: 600 }}>
                {PLAN_INFO[activeBase.plan as PlanKey]?.name || activeBase.plan}
              </span>
              {activeBase.cancel_at_period_end && (
                <span className="badge" style={{ background: "var(--warn-tint)", color: "var(--warn)" }}>
                  Se cancela el{" "}
                  {new Date(activeBase.current_period_end!).toLocaleDateString("es")}
                </span>
              )}
              {activeBase.status === "past_due" && activeBase.current_period_end && (
                <span className="badge" style={{ background: "var(--warn-tint)", color: "var(--warn)" }}>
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
              <span className="badge" style={{ background: "var(--success-tint)", color: "var(--success)" }}>
                Activo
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
                    padding: "4px 10px", background: "var(--surface-3)", borderRadius: 6, fontSize: 13,
                  }}>
                    <Icon name={agentMeta(ADDON_TO_AGENT[a.plan as AddonKey]).icon} size={14} />
                    <span>{ADDON_INFO[a.plan as AddonKey]?.name || a.plan}</span>
                    {a.cancel_at_period_end ? (
                      <span style={{ color: "var(--warn)", fontSize: 11 }}>(cancelando)</span>
                    ) : (
                      <button
                        onClick={() => handleCancel(a.id)}
                        disabled={busy === a.id}
                        style={{ background: "none", border: "none", color: "var(--danger)", cursor: "pointer", fontSize: 11 }}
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
                        <span style={{ fontSize: 12 }}>LeadGen (plan base)</span>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>
                          {activeBase.credits_used.toLocaleString()} / {activeBase.credits_limit.toLocaleString()}
                        </span>
                      </div>
                      <div style={{ height: 5, background: "var(--surface-3)", borderRadius: 3 }}>
                        <div style={{
                          height: "100%",
                          width: `${Math.min(pct, 100)}%`,
                          background: pct > 80 ? "var(--danger)" : "var(--brand)",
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
                        <span className="cluster" style={{ fontSize: 12, gap: 5 }}>
                          <Icon name={agentMeta(ADDON_TO_AGENT[a.plan as AddonKey]).icon} size={13} />
                          {info?.name || a.plan}
                        </span>
                        <span style={{ fontSize: 12, color: "var(--muted)" }}>
                          {a.credits_used.toLocaleString()} / {a.credits_limit.toLocaleString()}
                        </span>
                      </div>
                      <div style={{ height: 5, background: "var(--surface-3)", borderRadius: 3 }}>
                        <div style={{
                          height: "100%",
                          width: `${Math.min(pct, 100)}%`,
                          background: pct > 80 ? "var(--danger)" : "var(--brand)",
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
                      <div style={{ flex: 1, height: 6, background: "var(--surface-3)", borderRadius: 3 }}>
                        <div style={{
                          height: "100%",
                          width: `${Math.min(pct, 100)}%`,
                          background: pct > 80 ? "var(--danger)" : "var(--brand)",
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
      <div style={{ textAlign: "center", marginBottom: 28 }}>
        <h2 style={{ fontSize: 22, marginBottom: 6 }}>Planes base</h2>
        <p className="muted" style={{ fontSize: 14 }}>
          Planes de outreach. Los agentes se contratan por separado.
        </p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20, marginBottom: 56, alignItems: "start" }}>
        {baseKeys.map((k) => {
          const p = PLAN_INFO[k];
          const isCurrent = activeBase?.plan === k && !activeBase?.cancel_at_period_end;
          const isCancelling = activeBase?.plan === k && activeBase?.cancel_at_period_end;
          const isFeatured = p.popular && !isCurrent && !isCancelling;
          return (
            <div
              key={k}
              style={{
                display: "flex",
                flexDirection: "column",
                padding: isFeatured ? "32px 24px" : "28px 24px",
                borderRadius: "var(--radius-lg)",
                opacity: isCancelling ? 0.6 : 1,
                background: isFeatured ? "var(--feature-bg)" : "var(--card)",
                border: isCurrent ? "1px solid var(--success)" : isFeatured ? "1px solid var(--feature-line)" : "1px solid var(--line)",
                boxShadow: isFeatured ? "var(--shadow-lg)" : "var(--shadow-sm)",
                transform: isFeatured ? "translateY(-8px)" : "none",
                transition: "transform 200ms ease, box-shadow 200ms ease",
              }}
            >
              <div style={{ minHeight: 24, marginBottom: 4 }}>
                {isFeatured && <span className="badge" style={{ background: "var(--brand)", color: "var(--brand-contrast)" }}>Más elegido</span>}
                {isCurrent && <span className="badge" style={{ background: "var(--success-tint)", color: "var(--success)" }}>Tu plan</span>}
                {isCancelling && <span className="badge" style={{ background: "var(--warn-tint)", color: "var(--warn)" }}>Cancelando</span>}
              </div>
              <h3 style={{ margin: "4px 0 2px", color: isFeatured ? "var(--feature-text)" : "var(--text)" }}>{p.name}</h3>
              <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-0.02em", color: isFeatured ? "var(--feature-text)" : "var(--text)" }}>
                {p.price}
                <span style={{ fontSize: 14, fontWeight: 500, color: isFeatured ? "var(--feature-muted)" : "var(--muted)" }}>{p.period}</span>
              </div>

              <ul style={{
                margin: "16px 0 24px", paddingLeft: 18, fontSize: 13.5, lineHeight: 1.9,
                color: isFeatured ? "var(--feature-muted)" : "var(--text-secondary)",
                flex: 1,
              }}>
                {p.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>

              {isCurrent ? (
                <div style={{ display: "flex", gap: 8 }}>
                  <div style={{ flex: 1, textAlign: "center", padding: 8, background: "var(--success-tint)", borderRadius: 6, color: "var(--success)", fontSize: 13 }}>
                    Activo
                  </div>
                  <button
                    className="btn btn-ghost"
                    onClick={() => activeBase && handleCancel(activeBase.id)}
                    disabled={busy === activeBase?.id}
                    style={{ fontSize: 13, color: "var(--danger)" }}
                  >
                    Cancelar
                  </button>
                </div>
              ) : isCancelling ? (
                <div style={{ textAlign: "center", padding: 8, fontSize: 13, color: "var(--warn)" }}>
                  Se cancela el {activeBase?.current_period_end ? new Date(activeBase.current_period_end).toLocaleDateString("es") : ""}
                </div>
              ) : (
                <button
                  className="btn"
                  style={isFeatured ? { width: "100%", background: "var(--feature-btn-bg)", color: "var(--feature-btn-text)" } : { width: "100%" }}
                  onClick={() => handleChoose(k)}
                  disabled={busy !== null}
                >
                  {busy === k ? "Redirigiendo..." : activeBase ? "Cambiar a este plan" : "Elegir plan"}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Agentes independientes */}
      <div style={{ textAlign: "center", marginBottom: 28 }}>
        <h2 style={{ fontSize: 22, marginBottom: 6 }}>Agentes independientes</h2>
        <p className="muted" style={{ fontSize: 14 }}>
          Contratá agentes especializados sin necesidad de un plan base.
        </p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 20 }}>
        {addonKeys.map((k) => {
          const a = ADDON_INFO[k];
          const comingSoon = !isAgentTypeAvailable(ADDON_TO_AGENT[k]);
          const isCurrent = activeAddons.some((s) => s.plan === k && !s.cancel_at_period_end);
          const isCancelling = activeAddons.some((s) => s.plan === k && s.cancel_at_period_end);
          const sub = activeAddons.find((s) => s.plan === k);
          return (
            <div
              key={k}
              className="card"
              style={{
                padding: 24,
                borderRadius: "var(--radius-lg)",
                opacity: comingSoon ? 0.62 : isCurrent ? 1 : isCancelling ? 0.6 : 1,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                  <span className="icon-box icon-box-lg" style={{
                    background: agentMeta(ADDON_TO_AGENT[k]).tint,
                    color: agentMeta(ADDON_TO_AGENT[k]).accent,
                  }}>
                    <Icon name={agentMeta(ADDON_TO_AGENT[k]).icon} size={20} />
                  </span>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontWeight: 600, fontSize: 16 }}>{a.name}</span>
                      {comingSoon && <span className="badge badge-outline">Próximamente</span>}
                    </div>
                    <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{a.description}</div>
                  </div>
                </div>
                {!comingSoon && (
                  <div style={{ fontSize: 20, fontWeight: 700, whiteSpace: "nowrap", letterSpacing: "-0.01em" }}>
                    {a.price}<span style={{ fontSize: 12, fontWeight: 500, color: "var(--muted)" }}>{a.period}</span>
                  </div>
                )}
              </div>

              <div style={{ marginTop: 16 }}>
                {isCurrent ? (
                  <div style={{ display: "flex", gap: 8 }}>
                    <div style={{ flex: 1, textAlign: "center", padding: 8, background: "var(--success-tint)", borderRadius: 6, color: "var(--success)", fontSize: 13 }}>
                      Activo
                    </div>
                    <button
                      className="btn btn-ghost"
                      onClick={() => sub && handleCancel(sub.id)}
                      disabled={busy === sub?.id}
                      style={{ fontSize: 13, color: "var(--danger)" }}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : isCancelling ? (
                  <div style={{ textAlign: "center", padding: 8, fontSize: 13, color: "var(--warn)" }}>
                    Se cancela el {sub ? new Date(sub.current_period_end!).toLocaleDateString("es") : ""}
                  </div>
                ) : sub && sub.status === "past_due" ? (
                  <div style={{ display: "flex", gap: 8 }}>
                    <div style={{ flex: 1, textAlign: "center", padding: 8, background: "var(--warn-tint)", borderRadius: 6, color: "var(--warn)", fontSize: 13 }}>
                      Pago pendiente
                    </div>
                    <button
                      className="btn btn-ghost"
                      onClick={() => sub && handleCancel(sub.id)}
                      disabled={busy === sub?.id}
                      style={{ fontSize: 13, color: "var(--danger)" }}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : comingSoon ? (
                  <button className="btn btn-ghost" style={{ width: "100%" }} disabled>
                    Próximamente
                  </button>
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
        <div style={{ marginTop: 16, padding: 12, background: "var(--danger-tint)", borderRadius: 8, fontSize: 13 }}>
          {error}
        </div>
      )}

      {/* Login prompt para no logueados */}
      {!user && !loading && (
        <div style={{ textAlign: "center", marginTop: 24 }}>
          <Link href="/login" style={{ color: "var(--brand)", fontSize: 14 }}>
            ¿Ya tenés cuenta? Iniciá sesión
          </Link>
        </div>
      )}
    </div>
  );
}
