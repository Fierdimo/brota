import type { Metadata } from "next";
import "./globals.css";
import LogoutButton from "@/components/LogoutButton";

export const metadata: Metadata = {
  title: "Brota — Agentes IA para tu negocio",
  description: "Automatiza tu negocio con agentes IA especializados.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es">
      <body>
        <nav style={{
          display: "flex", gap: 16, alignItems: "center",
          padding: "12px 24px", borderBottom: "1px solid var(--line)",
          background: "var(--card)",
        }}>
          <a href="/dashboard" style={{ fontWeight: 700, color: "var(--brand)", textDecoration: "none" }}>
            Brota
          </a>
          <a href="/dashboard" style={{ color: "var(--muted)", textDecoration: "none", fontSize: 14 }}>Dashboard</a>
          <a href="/agents" style={{ color: "var(--muted)", textDecoration: "none", fontSize: 14 }}>Agentes</a>
          <a href="/leads" style={{ color: "var(--muted)", textDecoration: "none", fontSize: 14 }}>Pipeline</a>
          <a href="/planes" style={{ color: "var(--muted)", textDecoration: "none", fontSize: 14 }}>Planes</a>
          <div style={{ flex: 1 }} />
          <LogoutButton />
        </nav>
        {children}
      </body>
    </html>
  );
}
