"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Button, ButtonLink, Badge, Banner, Icon } from "@/components/ui";

/**
 * Cuentas de redes del negocio.
 *
 * Se conectan a nivel NEGOCIO y no por agente: la credencial es una sola y
 * reconectar el OAuth por cada agente sería insoportable. Después cada agente
 * de Contenido elige a cuál de estas cuentas publica.
 */

type Account = {
  id: string;
  platform: string;
  external_id: string;
  display_name: string | null;
  status: string;
  expires_at: string | null;
};

const PLATFORM_META: Record<string, { label: string; icon: "messageSquare" | "content" | "send" }> = {
  facebook: { label: "Facebook", icon: "messageSquare" },
  instagram: { label: "Instagram", icon: "content" },
  tiktok: { label: "TikTok", icon: "content" },
  linkedin: { label: "LinkedIn", icon: "send" },
  twitter: { label: "Twitter/X", icon: "send" },
};

const STATUS_META: Record<string, { label: string; tone: "success" | "warn" | "danger" }> = {
  connected: { label: "Conectada", tone: "success" },
  expired: { label: "Vencida", tone: "warn" },
  revoked: { label: "Revocada", tone: "danger" },
  error: { label: "Necesita reconectarse", tone: "danger" },
};

/** Qué pasó al volver del OAuth. La ruta de callback redirige con `?social=`. */
const RESULTADO: Record<string, { tone: "success" | "warn" | "danger"; title: string; detalle?: string }> = {
  conectado: { tone: "success", title: "Cuentas conectadas" },
  cancelado: { tone: "warn", title: "Cancelaste la conexión" },
  sin_paginas: {
    tone: "warn",
    title: "No encontramos ninguna Página",
    detalle: "Necesitás administrar al menos una Página de Facebook, y marcarla al dar el permiso.",
  },
  sin_negocio: { tone: "warn", title: "Configurá tu negocio primero" },
  sin_configurar: { tone: "danger", title: "Falta configurar la app de Meta" },
  state_invalido: {
    tone: "danger",
    title: "La conexión no se pudo validar",
    detalle: "Probá de nuevo desde este botón. Si el link estuvo abierto mucho rato, vence.",
  },
  token: { tone: "danger", title: "Meta rechazó la conexión" },
  paginas: { tone: "danger", title: "No pudimos leer tus Páginas" },
  guardar: { tone: "danger", title: "No pudimos guardar las cuentas" },
};

export function SocialAccounts() {
  const params = useSearchParams();
  const resultado = RESULTADO[params.get("social") ?? ""];
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    try {
      const res = await fetch("/api/social/accounts");
      const data = await res.json();
      setAccounts(data.accounts || []);
      setConfigured(!!data.configured);
    } catch { /* ignore */ }
    setLoading(false);
  }

  async function disconnect(id: string, nombre: string) {
    if (!confirm(`¿Desconectar ${nombre}? Las piezas programadas para esa cuenta no se van a publicar.`)) return;
    setBusy(id);
    await fetch(`/api/social/accounts/${id}`, { method: "DELETE" });
    await load();
    setBusy(null);
  }

  if (loading) return <p className="muted text-sm">Cargando cuentas…</p>;

  const rotas = accounts.filter((a) => a.status !== "connected");

  return (
    <div className="stack">
      <p className="muted text-sm">
        Conectá tus redes una vez y cualquier agente de Contenido puede publicar en ellas.
      </p>

      {resultado && (
        <Banner tone={resultado.tone} title={resultado.title}>
          {resultado.detalle}
        </Banner>
      )}

      {!configured && (
        <Banner tone="warn" title="Falta configurar la app de Meta">
          Definí <code>META_APP_ID</code> y <code>META_APP_SECRET</code> en <code>.env.local</code>{" "}
          para poder conectar Facebook e Instagram.
        </Banner>
      )}

      {/* Las cuentas rotas van arriba y con su motivo: si una se revocó, todo lo
          que se programe ahí va a fallar en silencio hasta que se reconecte. */}
      {rotas.length > 0 && (
        <Banner tone="danger" title={`${rotas.length} cuenta(s) necesitan reconectarse`}>
          Mientras tanto, lo que publiques ahí va a fallar.
        </Banner>
      )}

      {accounts.length === 0 ? (
        <p className="muted text-sm">Todavía no conectaste ninguna.</p>
      ) : (
        <div style={{ display: "grid", gap: 6 }}>
          {accounts.map((a) => {
            const meta = PLATFORM_META[a.platform] ?? { label: a.platform, icon: "content" as const };
            const estado = STATUS_META[a.status] ?? { label: a.status, tone: "warn" as const };
            return (
              <div
                key={a.id}
                className="cluster-between"
                style={{ padding: 10, background: "var(--surface-2)", borderRadius: 6, gap: 10 }}
              >
                <div className="cluster" style={{ gap: "var(--sp-2)", minWidth: 0 }}>
                  <Icon name={meta.icon} size={16} />
                  <div style={{ minWidth: 0 }}>
                    <div className="text-sm strong truncate">
                      {a.display_name || a.external_id}
                    </div>
                    <div className="text-xs muted">{meta.label}</div>
                  </div>
                </div>
                <div className="cluster" style={{ gap: 6, flexWrap: "nowrap" }}>
                  <Badge tone={estado.tone}>{estado.label}</Badge>
                  <button
                    className="btn btn-ghost"
                    style={{ fontSize: 11, padding: "4px 8px", color: "var(--danger)" }}
                    onClick={() => disconnect(a.id, a.display_name || meta.label)}
                    disabled={busy === a.id}
                  >
                    Desconectar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="cluster" style={{ gap: "var(--sp-2)" }}>
        <ButtonLink
          href="/api/social/meta/connect"
          variant="ghost"
          size="sm"
          icon="plus"
          {...(!configured ? { "aria-disabled": true } : {})}
        >
          Conectar Facebook e Instagram
        </ButtonLink>
      </div>

      <p className="text-xs muted">
        Instagram tiene que ser cuenta <strong>Business o Creator</strong> y estar ligada a una
        Página de Facebook. Con un solo permiso se conectan las dos.
      </p>
    </div>
  );
}
