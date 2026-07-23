"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

/**
 * Listado de usuarios del back-office.
 *
 * La columna de consumo está a propósito: el reclamo típico llega como "algo no
 * me anda" sin más datos, y ver de un vistazo quién está al 95% del pool o quién
 * tiene agentes pero cero uso ahorra abrir las cuentas de a una.
 */

type User = {
  id: string;
  email: string | null;
  status: string;
  created_at: string;
  business: { name: string; business_type: string } | null;
  agents: { total: number; active: number };
  subscription_status: string | null;
  credits_used: number;
  credits_limit: number;
};

const fmt = (n: number) => n.toLocaleString("es");

const STATUS_COLOR: Record<string, string> = {
  active: "var(--success)",
  past_due: "var(--warn)",
  canceled: "var(--danger)",
  inactive: "var(--muted)",
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  async function load() {
    setLoading(true);
    const res = await fetch(`/api/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`);
    const data = await res.json();
    setUsers(data.users || []);
    setLoading(false);
  }

  return (
    <div>
      <h1 style={{ marginBottom: 16 }}>Usuarios</h1>

      <input
        type="text"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar por email..."
        style={{ marginBottom: 20, maxWidth: 320 }}
      />

      {loading ? (
        <p className="muted">Cargando...</p>
      ) : users.length === 0 ? (
        <p className="muted">{q ? "Sin resultados." : "Todavía no hay usuarios."}</p>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {users.map((u) => {
            const pct = u.credits_limit > 0 ? Math.round((u.credits_used / u.credits_limit) * 100) : 0;
            return (
              <Link
                key={u.id}
                href={`/admin/users/${u.id}`}
                style={{
                  display: "flex", alignItems: "center", gap: 16,
                  padding: 14, background: "var(--card)", borderRadius: 8,
                  border: "1px solid var(--line)", textDecoration: "none", color: "inherit",
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{u.email || "(sin email)"}</div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {u.business
                      ? `${u.business.name} · ${u.business.business_type}`
                      : "Sin negocio configurado"}
                  </div>
                </div>

                <div style={{ textAlign: "right", minWidth: 90 }}>
                  <div style={{ fontSize: 13 }}>
                    {u.agents.total} agente{u.agents.total === 1 ? "" : "s"}
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>{u.agents.active} activos</div>
                </div>

                <div style={{ textAlign: "right", minWidth: 130 }}>
                  <div style={{ fontSize: 13 }} className="tnum">
                    {u.credits_limit > 0 ? `${fmt(u.credits_used)} / ${fmt(u.credits_limit)}` : "—"}
                  </div>
                  <div
                    className="muted"
                    style={{ fontSize: 12, color: pct >= 90 ? "var(--danger)" : undefined }}
                  >
                    {u.credits_limit > 0 ? `${pct}% usado` : "sin plan"}
                  </div>
                </div>

                <span
                  style={{
                    fontSize: 11, padding: "3px 9px", borderRadius: 4, minWidth: 74,
                    textAlign: "center", background: "var(--surface-2)",
                    color: STATUS_COLOR[u.status] ?? "var(--muted)",
                  }}
                >
                  {u.status}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
