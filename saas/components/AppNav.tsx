"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import LogoutButton from "@/components/LogoutButton";

// Páginas donde nunca tiene sentido mostrar un nav de app logueada: alguien que
// todavía no tiene sesión (o la está por crear) no puede estar viendo "Dashboard"
// o un botón de "Salir" de una sesión que no existe.
const PUBLIC_ONLY_PATHS = ["/login", "/signup"];

const NAV_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/agents", label: "Agentes" },
  { href: "/leads", label: "Pipeline" },
  { href: "/planes", label: "Planes" },
];

export default function AppNav() {
  const pathname = usePathname();
  const [hasSession, setHasSession] = useState<boolean | null>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => setHasSession(!!data.user));
  }, []);

  if (PUBLIC_ONLY_PATHS.some((p) => pathname.startsWith(p))) return null;

  // Mientras se resuelve la sesión (o si no hay), un header público mínimo — nunca
  // "Dashboard"/"Salir" para alguien que no probó tener cuenta todavía (ej. /planes
  // visitado antes de registrarse).
  if (!hasSession) {
    return (
      <header style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "16px 24px", borderBottom: "1px solid var(--line)",
        background: "var(--card)",
      }}>
        <a href="/planes" style={{ fontWeight: 700, fontSize: 17, color: "var(--text)", letterSpacing: "-0.02em" }}>
          Brota
        </a>
        <a href="/login" className="btn btn-ghost" style={{ padding: "8px 16px", fontSize: 13 }}>
          Iniciar sesión
        </a>
      </header>
    );
  }

  return (
    <nav style={{
      display: "flex", gap: 4, alignItems: "center",
      padding: "12px 24px", borderBottom: "1px solid var(--line)",
      background: "var(--card)",
    }}>
      <a href="/dashboard" style={{ fontWeight: 700, fontSize: 17, color: "var(--text)", letterSpacing: "-0.02em", marginRight: 20 }}>
        Brota
      </a>
      {NAV_LINKS.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <a
            key={link.href}
            href={link.href}
            style={{
              color: active ? "var(--text)" : "var(--muted)",
              fontWeight: active ? 600 : 500,
              fontSize: 14,
              padding: "6px 12px",
              borderRadius: "var(--radius-sm)",
              background: active ? "var(--surface-2)" : "transparent",
              transition: "background-color 150ms ease, color 150ms ease",
            }}
          >
            {link.label}
          </a>
        );
      })}
      <div style={{ flex: 1 }} />
      <LogoutButton />
    </nav>
  );
}
