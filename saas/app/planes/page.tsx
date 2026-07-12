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
};

export default function PlanesPage() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [user, setUser] = useState<{ id: string } | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      setUser(user);

      if (user) {
        const res = await fetch("/api/subscriptions");
        const data = await res.json();
        setSubscriptions(data.subscriptions || []);
      }
      setLoading(false);
    }
    load();
  }, []);

  const isDev = process.env.NODE_ENV !== "production";
  const isActive = (s: Subscription) => s.status === "active" || (isDev && s.status === "past_due");

  const activeBase = subscriptions.find(
    (s) => s.type === "base" && isActive(s)
  );
  const activeAddons = subscriptions.filter(
    (s) => s.type === "addon" && isActive(s)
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
              <span className="badge" style={{ background: "#22c55e20", color: "#22c55e" }}>
                ✓ Activo
              </span>
              <span style={{ fontWeight: 600 }}>{PLAN_INFO[activeBase.plan as PlanKey]?.name || activeBase.plan}</span>
              {activeBase.cancel_at_period_end && (
                <span className="badge" style={{ background: "#eab30820", color: "#eab308" }}>
                  Se cancela el {new Date(activeBase.current_period_end!).toLocaleDateString("es")}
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
