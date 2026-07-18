"use client";

import { useState, useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  role: string;
};

const NAV_ITEMS = [
  { path: "/admin", label: "Dashboard", icon: "📊" },
  { path: "/admin/whatsapp", label: "WhatsApp Lines", icon: "📱" },
  { path: "/admin/users", label: "Usuarios", icon: "👥" },
  { path: "/admin/settings", label: "Configuración", icon: "⚙️" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Skip auth check for login page
    if (pathname === "/admin/login") {
      setLoading(false);
      return;
    }

    async function checkAuth() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        router.push("/admin/login");
        return;
      }

      const { data: adminData } = await supabase
        .from("admins")
        .select("*")
        .eq("id", user.id)
        .single();

      if (!adminData) {
        await supabase.auth.signOut();
        router.push("/admin/login");
        return;
      }

      setAdmin(adminData);
      setLoading(false);
    }

    checkAuth();
  }, [pathname, router]);

  // Render login page without layout
  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <p className="muted">Cargando...</p>
      </div>
    );
  }

  if (!admin) return null;

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin/login");
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      {/* Sidebar */}
      <aside style={{
        width: 240,
        background: "var(--card)",
        borderRight: "1px solid var(--line)",
        padding: "20px 0",
        display: "flex",
        flexDirection: "column",
      }}>
        {/* Logo */}
        <div style={{ padding: "0 20px", marginBottom: 24 }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>🛡️ Admin Panel</div>
          <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
            {admin.role === "superadmin" ? "Super Admin" : "Admin"}
          </div>
        </div>

        {/* Navigation */}
        <nav style={{ flex: 1 }}>
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.path || 
              (item.path !== "/admin" && pathname.startsWith(item.path));
            return (
              <a
                key={item.path}
                href={item.path}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 20px",
                  fontSize: 14,
                  color: isActive ? "var(--brand)" : "var(--muted)",
                  background: isActive ? "var(--brand-tint)" : "transparent",
                  borderLeft: isActive ? "3px solid var(--brand)" : "3px solid transparent",
                  textDecoration: "none",
                  transition: "all 0.15s",
                }}
              >
                <span>{item.icon}</span>
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* User info */}
        <div style={{ padding: "16px 20px", borderTop: "1px solid var(--line)" }}>
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>
            {admin.email}
          </div>
          <button
            onClick={handleLogout}
            style={{
              width: "100%", padding: "8px 0", borderRadius: 6,
              fontSize: 12, background: "#1e293b", color: "var(--muted)",
              border: "1px solid var(--line)", cursor: "pointer",
            }}
          >
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main style={{ flex: 1, padding: 24, overflow: "auto" }}>
        {children}
      </main>
    </div>
  );
}
