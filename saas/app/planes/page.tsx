"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AGENT_PLAN_KEYS, agentPlanInfo, type AgentPlanKey } from "@/lib/plans";
import { agentMeta, isAgentTypeAvailable } from "@/lib/agent-meta";
import {
  Card, CardHeader, CardBody, Button, Badge, Banner, Progress,
  IconBox, Icon, PageHeader, Skeleton,
} from "@/components/ui";

/**
 * Catálogo de agentes.
 *
 * Antes tenía dos secciones: "planes base" arriba y "agentes independientes"
 * abajo. Esa división venía del modelo de cobro viejo, no de nada que le
 * importara al cliente: hoy cada agente es una suscripción y se muestran todos
 * en la misma grilla.
 */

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

const fmt = (n: number) => n.toLocaleString("es");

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
      !!s.current_period_end &&
      new Date(s.current_period_end) > new Date());

  const subFor = (key: AgentPlanKey) =>
    subscriptions.find((s) => s.plan === key && isSubActive(s)) ?? null;

  async function handleChoose(key: AgentPlanKey) {
    if (!user) {
      router.push(`/signup?plan=${key}`);
      return;
    }
    setBusy(key);
    setError("");
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan: key }),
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
    const res = await fetch("/api/subscriptions");
    const data = await res.json();
    setSubscriptions(data.subscriptions || []);
    setBusy(null);
  }

  const active = subscriptions.filter(isSubActive);

  return (
    <div className="wrap stack-lg" style={{ maxWidth: 1060 }}>
      <PageHeader
        title="Agentes"
        subtitle="Contratá solo los que necesites. Cada uno trae su cupo mensual de créditos; si te quedás corto, recargás. Precios en USD, cancelás cuando quieras."
      />

      {error && <Banner tone="danger" title={error} />}

      {/* ── Suscripciones activas ────────────────────────────────────────── */}
      {user && !loading && active.length > 0 && (
        <Card flush>
          <CardHeader title="Tus agentes" subtitle={`${active.length} activo${active.length > 1 ? "s" : ""}`} icon="agents" />
          <div className="list">
            {active.map((s) => {
              const meta = agentMeta(s.plan);
              const pct = s.credits_limit > 0 ? (s.credits_used / s.credits_limit) * 100 : 0;
              return (
                <div key={s.id} className="list-item">
                  <IconBox name={meta.icon} accent={meta.accent} tint={meta.tint} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cluster" style={{ gap: "var(--sp-2)" }}>
                      <span className="strong">{meta.name}</span>
                      {s.status === "past_due" && <Badge tone="warn">Pago pendiente</Badge>}
                      {s.cancel_at_period_end && s.current_period_end && (
                        <Badge tone="outline">
                          Se cancela el {new Date(s.current_period_end).toLocaleDateString("es")}
                        </Badge>
                      )}
                    </div>
                    <div className="text-sm muted tnum">
                      {fmt(s.credits_used)} / {fmt(s.credits_limit)} créditos
                    </div>
                  </div>
                  <div style={{ width: 130 }}>
                    <Progress value={pct} tone={pct >= 90 ? "is-danger" : pct >= 75 ? "is-warn" : ""} small />
                  </div>
                  {!s.cancel_at_period_end && (
                    <Button
                      variant="subtle" size="sm"
                      onClick={() => handleCancel(s.id)}
                      loading={busy === s.id}
                      style={{ color: "var(--danger)" }}
                    >
                      Cancelar
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* ── Catálogo ─────────────────────────────────────────────────────── */}
      {loading ? (
        <div className="grid-auto" style={{ ["--min" as string]: "300px" }}>
          {[0, 1, 2].map((i) => <Skeleton key={i} height={280} radius={15} />)}
        </div>
      ) : (
        <div className="grid-auto" style={{ ["--min" as string]: "300px" }}>
          {AGENT_PLAN_KEYS.map((key) => {
            const info = agentPlanInfo(key);
            const meta = agentMeta(key);
            const comingSoon = !isAgentTypeAvailable(key);
            const sub = subFor(key);
            const isCurrent = !!sub && !sub.cancel_at_period_end;

            return (
              <Card
                key={key}
                accent={meta.accent}
                className="stack"
                style={{ opacity: comingSoon ? 0.62 : 1 }}
              >
                <div className="cluster-between" style={{ alignItems: "flex-start" }}>
                  <div className="cluster" style={{ gap: "var(--sp-3)", flexWrap: "nowrap", minWidth: 0 }}>
                    <IconBox name={meta.icon} accent={meta.accent} tint={meta.tint} size="lg" />
                    <div style={{ minWidth: 0 }}>
                      <div className="cluster" style={{ gap: "var(--sp-2)" }}>
                        <span className="strong" style={{ fontSize: "var(--fs-md)" }}>{meta.name}</span>
                        {comingSoon && <Badge tone="outline" icon="clock">Próximamente</Badge>}
                        {isCurrent && <Badge tone="success">Activo</Badge>}
                      </div>
                      <div className="text-sm muted">{info.description}</div>
                    </div>
                  </div>
                </div>

                {!comingSoon && (
                  <div>
                    <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: "-0.02em" }}>
                      {info.price}
                    </span>
                    <span className="text-sm muted">{info.period}</span>
                    <div className="text-sm muted tnum">
                      {fmt(info.credits)} créditos incluidos
                    </div>
                  </div>
                )}

                <ul className="feature-list" style={{ flex: 1 }}>
                  {info.features.map((f: string) => (
                    <li key={f}>
                      <Icon name="check" size={12} strokeWidth={2.4} />
                      {f}
                    </li>
                  ))}
                </ul>

                {comingSoon ? (
                  <Button variant="ghost" block disabled>Próximamente</Button>
                ) : isCurrent ? (
                  <Button variant="ghost" block disabled icon="checkCircle">Ya lo tenés</Button>
                ) : (
                  <Button
                    block
                    onClick={() => handleChoose(key)}
                    loading={busy === key}
                    disabled={busy !== null}
                  >
                    Contratar
                  </Button>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* ── Historial de créditos ────────────────────────────────────────── */}
      {creditHistory.length > 0 && (
        <Card flush>
          <CardHeader title="Historial de uso" subtitle="Créditos consumidos por mes." icon="trendingUp" />
          <CardBody>
            <div className="stack">
              {creditHistory.map((h) => {
                const pct = h.credits_limit > 0 ? (h.credits_used / h.credits_limit) * 100 : 0;
                return (
                  <div key={h.month} className="cluster" style={{ gap: "var(--sp-3)", flexWrap: "nowrap" }}>
                    <span className="text-sm muted" style={{ minWidth: 64 }}>{h.month}</span>
                    <div style={{ flex: 1 }}>
                      <Progress value={pct} tone={pct >= 90 ? "is-danger" : pct >= 75 ? "is-warn" : ""} small />
                    </div>
                    <span className="text-sm muted tnum" style={{ minWidth: 110, textAlign: "right" }}>
                      {fmt(h.credits_used)} / {fmt(h.credits_limit)}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardBody>
        </Card>
      )}

      {!user && !loading && (
        <p className="text-sm muted" style={{ textAlign: "center" }}>
          ¿Ya tenés cuenta? <Link href="/login">Iniciá sesión</Link>
        </p>
      )}
    </div>
  );
}
