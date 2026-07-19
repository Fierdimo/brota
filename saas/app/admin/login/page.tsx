"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const supabase = createClient();

    const { error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (authError) {
      setError("Credenciales inválidas");
      setLoading(false);
      return;
    }

    // Check if user is admin
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setError("Error de autenticación");
      setLoading(false);
      return;
    }

    const { data: admin } = await supabase
      .from("admins")
      .select("id")
      .eq("id", user.id)
      .single();

    if (!admin) {
      setError("No tenés permisos de administrador");
      await supabase.auth.signOut();
      setLoading(false);
      return;
    }

    router.push("/admin");
    router.refresh();
  }

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "var(--bg)",
    }}>
      <div style={{
        width: 360,
        padding: 32,
        background: "var(--card)",
        borderRadius: 12,
        border: "1px solid var(--line)",
        boxShadow: "var(--shadow-md)",
      }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Admin Panel</h1>
          <p style={{ fontSize: 13, color: "var(--muted)", margin: "4px 0 0" }}>
            Acceso restringido a administradores
          </p>
        </div>

        <form onSubmit={handleLogin}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={{
                width: "100%", padding: "10px 12px", background: "var(--card)",
                border: "1px solid var(--line-strong)", borderRadius: 6,
                color: "var(--text)", fontSize: 14,
              }}
            />
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={{ display: "block", fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>
              Contraseña
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              style={{
                width: "100%", padding: "10px 12px", background: "var(--card)",
                border: "1px solid var(--line-strong)", borderRadius: 6,
                color: "var(--text)", fontSize: 14,
              }}
            />
          </div>

          {error && (
            <div style={{
              padding: 10, marginBottom: 16, borderRadius: 6,
              background: "var(--danger-tint)", color: "var(--danger)", fontSize: 13,
            }}>
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !email || !password}
            style={{
              width: "100%", padding: "10px 0", borderRadius: 6,
              fontSize: 14, fontWeight: 600,
              background: loading ? "var(--line-strong)" : "var(--brand)",
              color: "var(--brand-contrast)", border: "none", cursor: loading ? "default" : "pointer",
            }}
          >
            {loading ? "Ingresando..." : "Ingresar"}
          </button>
        </form>

        <div style={{ marginTop: 20, textAlign: "center" }}>
          <Link href="/login" style={{ fontSize: 12, color: "var(--muted)" }}>
            Volver al login de usuarios
          </Link>
        </div>
      </div>
    </div>
  );
}
