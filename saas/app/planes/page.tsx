"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PLAN, TOKEN_PACKS, CUSTOM_SERVICES, contactChannel, contactLinkFor } from "@/lib/plans";
import {
  Card, CardHeader, CardBody, Button, ButtonLink, Badge, Banner, Progress,
  Icon, PageHeader, Skeleton,
} from "@/components/ui";

/**
 * Plan y créditos.
 *
 * Antes esto era un catálogo: una card por tipo de agente, cada una su propia
 * suscripción. Eso desapareció — hay un plan que da acceso a todo, y agentes
 * ilimitados. Lo que queda por decidir no es "cuál contrato" sino "cuántos
 * créditos necesito", así que la página gira alrededor del saldo y de las
 * recargas, que ahora son la única forma de conseguir más.
 */

type Subscription = {
  id: string;
  plan: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end: string | null;
  credits_used: number;
  credits_limit: number;
};

type Balance = {
  used: number;
  limit: number;
  remaining: number;
  percentage: number;
  baseCredits: number;
  purchasedCredits: number;
};

type Usage = {
  total: number;
  days: number;
  byAgent: { agentId: string | null; name: string; credits: number }[];
  byOperation: { operation: string; credits: number }[];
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
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [active, setActive] = useState(false);
  const [balance, setBalance] = useState<Balance | null>(null);
  const [history, setHistory] = useState<CreditHistoryItem[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  async function load() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    setUser(user);

    if (user) {
      const [subRes, balRes, histRes, useRes] = await Promise.all([
        fetch("/api/subscriptions"),
        fetch("/api/credit-balances"),
        fetch("/api/credit-history"),
        fetch("/api/credit-usage?days=30"),
      ]);
      const subData = await subRes.json();
      setSubscription(subData.subscription ?? null);
      setActive(!!subData.active);
      if (balRes.ok) setBalance((await balRes.json()).balance ?? null);
      if (histRes.ok) setHistory((await histRes.json()).history || []);
      if (useRes.ok) setUsage(await useRes.json());
    }
    setLoading(false);
  }

  async function handleSubscribe() {
    if (!user) { router.push("/signup"); return; }
    setBusy("plan");
    setError("");
    const res = await fetch("/api/checkout", { method: "POST" });
    const data = await res.json();
    if (!res.ok) { setError(data.error || "Error"); setBusy(null); return; }
    window.location.href = data.url;
  }

  async function handleBuyTokens(pack: string) {
    setBusy(pack);
    setError("");
    const res = await fetch("/api/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pack }),
    });
    const data = await res.json();
    if (!res.ok) { setError(data.error || "Error"); setBusy(null); return; }
    window.location.href = data.url;
  }

  async function handleCancel() {
    if (!confirm("¿Cancelar la suscripción? Seguirá activa hasta el final del período.")) return;
    setBusy("cancel");
    const res = await fetch("/api/cancel", { method: "POST" });
    if (!res.ok) setError((await res.json()).error || "Error");
    await load();
    setBusy(null);
  }

  const pct = balance?.percentage ?? 0;
  const contact = contactChannel();
  // En desarrollo la sección se muestra igual aunque falte el contacto, con el
  // aviso de qué setear. Ocultarla del todo hacía que el error se viviera como
  // "no aparece la card" sin ninguna pista de por qué.
  const isDev = process.env.NODE_ENV !== "production";
  const showServices = !!contact || isDev;

  return (
    <div className="wrap stack-lg" style={{ maxWidth: 900 }}>
      <PageHeader
        title="Plan y créditos"
        subtitle="Una suscripción, agentes ilimitados y una sola bolsa de créditos para todo. Precios en USD, cancelás cuando quieras."
      />

      {error && <Banner tone="danger" title={error} />}

      {loading ? (
        <Skeleton height={220} radius={15} />
      ) : active && subscription ? (
        <>
          {/* ── Saldo del pool ─────────────────────────────────────────── */}
          <Card flush>
            <CardHeader
              title="Tu saldo"
              subtitle="Lo consumen todos tus agentes, de la misma bolsa."
              icon="plans"
              action={
                subscription.cancel_at_period_end && subscription.current_period_end ? (
                  <Badge tone="outline">
                    Se cancela el {new Date(subscription.current_period_end).toLocaleDateString("es")}
                  </Badge>
                ) : subscription.status === "past_due" ? (
                  <Badge tone="warn">Pago pendiente</Badge>
                ) : (
                  <Badge tone="success">Activa</Badge>
                )
              }
            />
            <CardBody>
              <div className="stack">
                <div>
                  <div className="cluster-between" style={{ marginBottom: 6 }}>
                    <span className="text-sm secondary strong">Créditos usados</span>
                    <span className="text-sm tnum muted">
                      {fmt(balance?.used ?? 0)} / {fmt(balance?.limit ?? 0)}
                    </span>
                  </div>
                  <Progress value={pct} tone={pct >= 90 ? "is-danger" : pct >= 75 ? "is-warn" : ""} />
                  <div className="text-xs faint tnum" style={{ marginTop: 4 }}>
                    {fmt(balance?.remaining ?? 0)} disponibles
                    {(balance?.purchasedCredits ?? 0) > 0 && (
                      <> · {fmt(balance!.baseCredits)} del plan + {fmt(balance!.purchasedCredits)} recargados</>
                    )}
                  </div>
                </div>

                {pct >= 75 && (
                  <Banner tone="warn" title="Te estás quedando sin créditos">
                    Recargá abajo para no quedarte sin agentes a mitad de mes.
                  </Banner>
                )}

                {!subscription.cancel_at_period_end && (
                  <div>
                    <Button
                      variant="subtle" size="sm"
                      onClick={handleCancel}
                      loading={busy === "cancel"}
                      style={{ color: "var(--danger)" }}
                    >
                      Cancelar suscripción
                    </Button>
                  </div>
                )}
              </div>
            </CardBody>
          </Card>

          {/* ── En qué se fue ──────────────────────────────────────────
              Con una bolsa compartida, ver el total gastado no alcanza: hay que
              poder decir cuál de los agentes se lo llevó. Si no, la única
              reacción posible ante un consumo alto es apagarlos todos. */}
          {usage && usage.total > 0 && (
            <Card flush>
              <CardHeader
                title="En qué se fueron tus créditos"
                subtitle={`Últimos ${usage.days} días.`}
                icon="trendingUp"
              />
              <CardBody>
                <div className="stack">
                  <UsageBars
                    title="Por agente"
                    total={usage.total}
                    items={usage.byAgent.map((a) => ({ label: a.name, credits: a.credits }))}
                  />
                  <UsageBars
                    title="Por actividad"
                    total={usage.total}
                    items={usage.byOperation.map((o) => ({
                      label: OPERATION_LABEL[o.operation] ?? o.operation,
                      credits: o.credits,
                    }))}
                  />
                </div>
              </CardBody>
            </Card>
          )}

          {/* ── Recargas ───────────────────────────────────────────────── */}
          <Card flush>
            <CardHeader
              title="Recargar créditos"
              subtitle="Se suman a tu saldo y no vencen al terminar el mes."
              icon="zap"
            />
            <CardBody>
              <div className="grid-auto" style={{ ["--min" as string]: "200px" }}>
                {TOKEN_PACKS.map((p) => (
                  <div key={p.key} className="stack" style={{
                    padding: "var(--sp-4)", border: "1px solid var(--line)",
                    borderRadius: "var(--radius)", gap: "var(--sp-2)",
                  }}>
                    <div className="cluster-between">
                      <span className="strong tnum">{fmt(p.credits)}</span>
                      {p.savings && <Badge tone="success">{p.savings}</Badge>}
                    </div>
                    <div className="text-sm muted">créditos</div>
                    <div style={{ fontSize: 24, fontWeight: 700 }}>{p.priceFormatted}</div>
                    <Button
                      variant="ghost" size="sm" block
                      onClick={() => handleBuyTokens(p.key)}
                      loading={busy === p.key}
                      disabled={busy !== null}
                    >
                      Comprar
                    </Button>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        </>
      ) : (
        /* ── Sin suscripción: el plan ─────────────────────────────────── */
        <Card className="stack" style={{ maxWidth: 420, margin: "0 auto" }}>
          <div>
            <div className="strong" style={{ fontSize: "var(--fs-md)" }}>{PLAN.name}</div>
            <div>
              <span style={{ fontSize: 36, fontWeight: 700, letterSpacing: "-0.02em" }}>{PLAN.price}</span>
              <span className="text-sm muted">{PLAN.period}</span>
            </div>
            <div className="text-sm muted tnum">{fmt(PLAN.credits)} créditos incluidos por mes</div>
          </div>

          <ul className="feature-list" style={{ flex: 1 }}>
            {PLAN.features.map((f) => (
              <li key={f}><Icon name="check" size={12} strokeWidth={2.4} />{f}</li>
            ))}
          </ul>

          <Button block onClick={handleSubscribe} loading={busy === "plan"} disabled={busy !== null}>
            {user ? "Contratar" : "Crear cuenta"}
          </Button>

          <p className="text-xs muted" style={{ textAlign: "center" }}>
            ¿Se te acaban? Recargás desde acá mismo, desde $10.
          </p>
        </Card>
      )}

      {/* ── Historial ─────────────────────────────────────────────────── */}
      {history.length > 0 && (
        <Card flush>
          <CardHeader title="Historial de uso" subtitle="Créditos consumidos por mes." icon="trendingUp" />
          <CardBody>
            <div className="stack">
              {history.map((h) => {
                const p = h.credits_limit > 0 ? (h.credits_used / h.credits_limit) * 100 : 0;
                return (
                  <div key={h.month} className="cluster" style={{ gap: "var(--sp-3)", flexWrap: "nowrap" }}>
                    <span className="text-sm muted" style={{ minWidth: 64 }}>{h.month}</span>
                    <div style={{ flex: 1 }}>
                      <Progress value={p} tone={p >= 90 ? "is-danger" : p >= 75 ? "is-warn" : ""} small />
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

      {/* ── Servicios a medida ────────────────────────────────────────
          Va al final y con otro peso visual a propósito: la acción principal de
          esta página sigue siendo contratar o recargar. Esto es para el
          visitante que llega con un problema que no entra en un agente, y que
          hasta ahora se iba sin nada que ofrecerle. */}
      {showServices && (
        <div className="stack" style={{ marginTop: "var(--sp-6)" }}>
          <div style={{ textAlign: "center" }}>
            <h2 style={{ fontSize: "var(--fs-lg)" }}>¿Necesitás algo a medida?</h2>
            <p className="text-sm muted" style={{ maxWidth: 520, margin: "6px auto 0" }}>
              No todo entra en un agente. Si tenés un proceso propio, un sistema con el
              que integrarte, o simplemente no sabés por dónde empezar, lo hablamos.
            </p>
          </div>

          {!contact && (
            <Banner tone="warn" title="Falta configurar el contacto">
              Esta sección no se muestra en producción hasta que definas{" "}
              <code>NEXT_PUBLIC_CONTACT_WHATSAPP</code> (o{" "}
              <code>NEXT_PUBLIC_CONTACT_EMAIL</code>) en <code>.env.local</code>. Acordate
              de reiniciar el dev server: las variables <code>NEXT_PUBLIC_</code> se
              inyectan al compilar, no se releen solas.
            </Banner>
          )}

          <div className="grid-auto" style={{ ["--min" as string]: "260px" }}>
            {CUSTOM_SERVICES.map((s) => (
              <Card key={s.key} className="stack">
                <div>
                  <div className="strong" style={{ fontSize: "var(--fs-md)" }}>{s.name}</div>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>{s.price}</div>
                  <div className="text-sm muted" style={{ marginTop: 4 }}>{s.description}</div>
                </div>

                <ul className="feature-list" style={{ flex: 1 }}>
                  {s.bullets.map((b) => (
                    <li key={b}><Icon name="check" size={12} strokeWidth={2.4} />{b}</li>
                  ))}
                </ul>

                {/* mailto y no un checkout: cotizar sin hablarlo antes es la
                    forma más rápida de cotizarlo mal. El asunto va prellenado
                    para que la consulta llegue ya clasificada. */}
                {/* WhatsApp y no un checkout: cotizar sin hablarlo antes es la
                    forma más rápida de cotizarlo mal. El mensaje va prellenado
                    para que del otro lado ya sepan por qué servicio vino. */}
                {contact ? (
                  <ButtonLink
                    href={contactLinkFor(contact, s.name)}
                    variant="ghost"
                    block
                    icon={contact.kind === "whatsapp" ? "messageSquare" : "send"}
                  >
                    {contact.kind === "whatsapp" ? "Consultar por WhatsApp" : "Consultar"}
                  </ButtonLink>
                ) : (
                  <Button variant="ghost" block disabled>Sin contacto configurado</Button>
                )}
              </Card>
            ))}
          </div>

          <p className="text-xs muted" style={{ textAlign: "center" }}>
            Los precios son rangos: dependen del alcance y lo cerramos después de
            entender el caso.
          </p>
        </div>
      )}

      {!user && !loading && (
        <p className="text-sm muted" style={{ textAlign: "center" }}>
          ¿Ya tenés cuenta? <Link href="/login">Iniciá sesión</Link>
        </p>
      )}
    </div>
  );
}

/** Nombres legibles de las operaciones del ledger. */
const OPERATION_LABEL: Record<string, string> = {
  llm_simple: "Respuestas del agente",
  llm_complex: "Análisis largos",
  test: "Pruebas del chat",
  search_web: "Búsqueda de leads",
  whatsapp_send: "Envíos por WhatsApp",
  telegram_send: "Envíos por Telegram",
  content_publish: "Publicaciones",
  avatar_video: "Video con avatar",
  generative_clip: "Clip generativo",
  otros: "Otros",
};

/**
 * Barras proporcionales. Se muestran todas las filas y no un top-N: con pocos
 * agentes el "otros" agrupado esconde justo lo que se vino a mirar.
 */
function UsageBars({
  title,
  items,
  total,
}: {
  title: string;
  items: { label: string; credits: number }[];
  total: number;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <div className="text-sm secondary strong" style={{ marginBottom: 8 }}>{title}</div>
      <div className="stack" style={{ gap: "var(--sp-2)" }}>
        {items.map((it) => {
          const pct = total > 0 ? Math.round((it.credits / total) * 100) : 0;
          return (
            <div key={it.label}>
              <div className="cluster-between text-sm" style={{ marginBottom: 3 }}>
                <span className="truncate">{it.label}</span>
                <span className="tnum muted">
                  {it.credits.toLocaleString("es")} · {pct}%
                </span>
              </div>
              <Progress value={pct} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
