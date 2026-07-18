"use client";

import { useState, useEffect } from "react";

type Stats = {
  totalUsers: number;
  activeSubscriptions: number;
  pendingWhatsAppRequests: number;
  totalAgents: number;
};

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        // For now, we'll use basic counts
        // In production, create a proper admin stats API
        const [usersRes, subsRes, waRes, agentsRes] = await Promise.all([
          fetch("/api/admin/stats/users"),
          fetch("/api/admin/stats/subscriptions"),
          fetch("/api/admin/whatsapp-line?status=pending"),
          fetch("/api/admin/stats/agents"),
        ]);

        const usersData = await usersRes.json();
        const subsData = await subsRes.json();
        const waData = await waRes.json();
        const agentsData = await agentsRes.json();

        setStats({
          totalUsers: usersData.count || 0,
          activeSubscriptions: subsData.count || 0,
          pendingWhatsAppRequests: (waData.requests || []).length,
          totalAgents: agentsData.count || 0,
        });
      } catch (e) {
        console.error("Error loading stats:", e);
      }
      setLoading(false);
    }
    load();
  }, []);

  if (loading) return <p className="muted">Cargando estadísticas...</p>;

  const cards = [
    { label: "Usuarios totales", value: stats?.totalUsers || 0, icon: "👥", color: "#3b82f6" },
    { label: "Suscripciones activas", value: stats?.activeSubscriptions || 0, icon: "💳", color: "#22c55e" },
    { label: "Solicitudes WhatsApp pendientes", value: stats?.pendingWhatsAppRequests || 0, icon: "📱", color: "#f59e0b", link: "/admin/whatsapp" },
    { label: "Agentes totales", value: stats?.totalAgents || 0, icon: "🤖", color: "#a855f7" },
  ];

  return (
    <div>
      <h1 style={{ marginBottom: 24 }}>Dashboard</h1>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16 }}>
        {cards.map((card) => (
          <a
            key={card.label}
            href={card.link || "#"}
            style={{
              padding: 20,
              background: "var(--card)",
              borderRadius: 8,
              border: "1px solid var(--line)",
              textDecoration: "none",
              display: "block",
              cursor: card.link ? "pointer" : "default",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>
                  {card.label}
                </div>
                <div style={{ fontSize: 28, fontWeight: 700, color: card.color }}>
                  {card.value.toLocaleString()}
                </div>
              </div>
              <span style={{ fontSize: 24 }}>{card.icon}</span>
            </div>
          </a>
        ))}
      </div>

      {/* Quick actions */}
      <div style={{ marginTop: 32 }}>
        <h2 style={{ fontSize: 16, marginBottom: 12 }}>Acciones rápidas</h2>
        <div style={{ display: "flex", gap: 12 }}>
          <a
            href="/admin/whatsapp"
            className="btn"
            style={{ textDecoration: "none" }}
          >
            📱 Revisar solicitudes WhatsApp
          </a>
          <a
            href="/admin/users"
            className="btn btn-ghost"
            style={{ textDecoration: "none" }}
          >
            👥 Gestionar usuarios
          </a>
        </div>
      </div>
    </div>
  );
}
