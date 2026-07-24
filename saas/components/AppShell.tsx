"use client";

import { useEffect, useState, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import Icon, { type IconName } from "@/components/ui/Icon";

/**
 * Shell de la app: sidebar persistente + área de contenido.
 *
 * El top-nav anterior tenía 4 links y no escalaba — Tickets, Configuración y
 * Conocimiento no tenían dónde vivir y terminaron como "accesos rápidos"
 * sueltos en el dashboard. Agrupar por intención (qué estoy haciendo hoy /
 * qué agentes tengo / mi cuenta) hace que la nav siga sirviendo cuando
 * aparezca la próxima sección.
 */

const PUBLIC_ONLY_PATHS = ["/login", "/signup"];
/** El admin tiene su propio layout y su propia sesión. */
const NO_SHELL_PATHS = ["/admin"];

/**
 * Rutas que el middleware ya protege (ver `lib/supabase/middleware.ts`).
 *
 * Si estás viendo una de estas, el middleware te dejó pasar y por lo tanto hay
 * sesión: podemos dibujar el sidebar desde el primer frame en vez de esperar el
 * round-trip de `getUser()`. Sin esto, cada carga mostraba el header público
 * ("Iniciar sesión") durante ~900ms antes de acomodarse — parecía que la
 * navegación había fallado o que te habías deslogueado.
 */
const MIDDLEWARE_PROTECTED = ["/dashboard", "/agents", "/leads", "/agenda", "/settings", "/support-tickets"];

/**
 * Rutas que exigen tener el negocio cargado.
 *
 * El negocio no es un paso opcional del onboarding: `agents.business_id` es NOT
 * NULL y subir documentos también lo pide, así que sin él la app tira errores en
 * vez de guiar. Antes alguien recién registrado caía en /agents vacío, apretaba
 * "Crear agente" y recibía "Configurá tu negocio antes de crear agentes" sin
 * saber dónde estaba eso.
 *
 * `/planes` queda afuera a propósito: alguien sin suscripción tiene que poder
 * llegar a contratar sin que lo manden a llenar un formulario primero.
 */
const NEEDS_BUSINESS = ["/dashboard", "/agents", "/leads", "/agenda", "/support-tickets"];

type NavItem = { href: string; label: string; icon: IconName; badge?: "tickets" };
type NavSection = { title: string; items: NavItem[] };

const SECTIONS: NavSection[] = [
  {
    title: "Operación",
    items: [
      { href: "/dashboard", label: "Inicio", icon: "dashboard" },
      { href: "/support-tickets", label: "Tickets", icon: "tickets", badge: "tickets" },
      { href: "/leads", label: "Pipeline", icon: "pipeline" },
      { href: "/agenda", label: "Agenda", icon: "calendar" },
    ],
  },
  {
    title: "Agentes",
    items: [
      // El negocio va primero porque es requisito de todo lo de abajo: los
      // agentes leen su identidad y su conocimiento de acá.
      { href: "/negocio", label: "Mi negocio", icon: "knowledge" },
      { href: "/agents", label: "Mis agentes", icon: "agents" },
      { href: "/agents/new", label: "Crear agente", icon: "plus" },
    ],
  },
  {
    title: "Cuenta",
    items: [
      { href: "/planes", label: "Planes y créditos", icon: "plans" },
    ],
  },
];

function isActive(pathname: string, href: string) {
  // /agents/new no debe encender también /agents.
  if (href === "/agents") return pathname === "/agents" || /^\/agents\/(?!new$)/.test(pathname);
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isProtected = MIDDLEWARE_PROTECTED.some((p) => pathname.startsWith(p));
  // Optimista en rutas protegidas: ver MIDDLEWARE_PROTECTED.
  const [hasSession, setHasSession] = useState<boolean | null>(isProtected ? true : null);
  const [email, setEmail] = useState<string | null>(null);
  const [pendingTickets, setPendingTickets] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);

  const isPublicPage = PUBLIC_ONLY_PATHS.some((p) => pathname.startsWith(p));
  const isNoShellPage = NO_SHELL_PATHS.some((p) => pathname.startsWith(p));

  // Sin `pathname` en las dependencias: la sesión no cambia por navegar, y con
  // navegación client-side el shell ya no se desmonta entre páginas.
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      setHasSession(!!data.user);
      setEmail(data.user?.email ?? null);
    });
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("brota-theme") as "light" | "dark" | null;
    if (saved) {
      setTheme(saved);
      document.documentElement.setAttribute("data-theme", saved);
    }
  }, []);

  // El contador vive en el shell y no en el dashboard: el punto de un badge de
  // nav es que lo veas estando en cualquier otra página.
  useEffect(() => {
    if (!hasSession) return;
    let cancelled = false;
    fetch("/api/support-tickets?status=pending&limit=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && d) setPendingTickets(d.pendingCount || 0); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [hasSession, pathname]);

  // ── Gate de onboarding ──────────────────────────────────────────────
  // `null` = todavía no sabemos; no se redirige hasta tener la respuesta, para
  // no mandar a /negocio a alguien que sí lo tiene configurado.
  const [hasBusiness, setHasBusiness] = useState<boolean | null>(null);

  useEffect(() => {
    if (!hasSession) return;
    let cancelled = false;
    fetch("/api/business")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) setHasBusiness(d ? !!d.complete : true); })
      // Ante un error de red se asume que sí: bloquear la app entera por un
      // fetch fallido es peor que dejar pasar a alguien sin negocio, que como
      // mucho se topa con el mensaje de la API.
      .catch(() => { if (!cancelled) setHasBusiness(true); });
    return () => { cancelled = true; };
  }, [hasSession]);

  useEffect(() => {
    if (hasBusiness !== false) return;
    if (!NEEDS_BUSINESS.some((p) => pathname.startsWith(p))) return;
    router.replace("/negocio");
  }, [hasBusiness, pathname, router]);

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  const toggleTheme = useCallback(() => {
    const next = (theme ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("brota-theme", next);
  }, [theme]);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  if (isNoShellPage) return <>{children}</>;

  // Páginas de auth: sin nav de app. Alguien sin sesión no puede estar viendo
  // "Inicio" ni un botón de "Salir" de una sesión que no existe.
  if (isPublicPage) return <>{children}</>;

  if (!hasSession) {
    return (
      <>
        <header style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          height: "var(--topbar-h)", padding: "0 var(--sp-6)",
          borderBottom: "1px solid var(--line)", background: "var(--card)",
        }}>
          <Link href="/planes" className="cluster" style={{ gap: "var(--sp-2)", color: "var(--text)" }}>
            <Logo />
          </Link>
          <div className="cluster">
            <button className="btn btn-subtle btn-icon btn-sm" onClick={toggleTheme} aria-label="Cambiar tema">
              <Icon name={theme === "dark" ? "sun" : "moon"} size={15} />
            </button>
            <Link href="/login" className="btn btn-ghost btn-sm">Iniciar sesión</Link>
          </div>
        </header>
        {children}
      </>
    );
  }

  return (
    <div className="shell">
      {/* Barra superior solo en mobile: en desktop el sidebar ya tiene la marca. */}
      <div className="shell-topbar">
        <button className="btn btn-subtle btn-icon" onClick={() => setMobileOpen((v) => !v)} aria-label="Menú">
          <Icon name={mobileOpen ? "x" : "menu"} size={19} />
        </button>
        <Logo />
        <div className="spacer" />
        {pendingTickets > 0 && (
          <Link href="/support-tickets" className="badge badge-warn" style={{ textDecoration: "none" }}>
            <Icon name="tickets" size={11} strokeWidth={2.2} />
            {pendingTickets}
          </Link>
        )}
      </div>

      {mobileOpen && <div className="shell-scrim" onClick={() => setMobileOpen(false)} />}

      <aside className={`shell-sidebar ${mobileOpen ? "is-open" : ""}`}>
        <div className="sidebar-brand">
          <Logo />
        </div>

        <nav className="sidebar-nav">
          {SECTIONS.map((section) => (
            <div key={section.title} className="sidebar-section">
              <div className="eyebrow sidebar-section-title">{section.title}</div>
              {section.items.map((item) => {
                const active = isActive(pathname, item.href);
                const count = item.badge === "tickets" ? pendingTickets : 0;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch
                    className={`sidebar-link ${active ? "is-active" : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon name={item.icon} size={16} />
                    <span className="truncate">{item.label}</span>
                    {count > 0 && <span className="badge badge-warn sidebar-count">{count}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="cluster" style={{ gap: "var(--sp-2)", flexWrap: "nowrap", minWidth: 0 }}>
            <span className="icon-box icon-box-sm"><Icon name="user" size={14} /></span>
            <span className="text-sm truncate secondary" style={{ flex: 1 }} title={email ?? ""}>
              {email ?? "—"}
            </span>
          </div>
          <div className="cluster" style={{ gap: 2, marginTop: "var(--sp-2)" }}>
            <button className="btn btn-subtle btn-sm" onClick={toggleTheme}>
              <Icon name={theme === "dark" ? "sun" : "moon"} size={14} />
              Tema
            </button>
            <button className="btn btn-subtle btn-sm" onClick={handleLogout}>
              <Icon name="logout" size={14} />
              Salir
            </button>
          </div>
        </div>
      </aside>

      <main className="shell-main">{children}</main>
    </div>
  );
}

function Logo() {
  return (
    <span className="cluster" style={{ gap: "var(--sp-2)", flexWrap: "nowrap" }}>
      <span className="logo-mark">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 21V9" />
          <path d="M12 12c0-4 3-7 8-7 0 5-3.5 7.5-8 7.5Z" />
          <path d="M12 15c0-3-2.2-5.5-6-5.5 0 4 2.8 5.8 6 5.8Z" />
        </svg>
      </span>
      <span style={{ fontWeight: 650, fontSize: "var(--fs-lg)", letterSpacing: "-0.025em", color: "var(--text)" }}>
        Brota
      </span>
    </span>
  );
}
