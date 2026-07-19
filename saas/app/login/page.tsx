"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignUp, setIsSignUp] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("loading");
    setMsg("");

    const supabase = createClient();

    if (isSignUp) {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${location.origin}/auth/callback` },
      });
      if (error) {
        setStatus("error");
        setMsg(error.message);
      } else {
        setStatus("done");
        setMsg("Revisa tu correo para confirmar tu cuenta.");
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        setStatus("error");
        setMsg(error.message);
      } else {
        window.location.href = "/dashboard";
      }
    }
  }

  return (
    <div className="wrap" style={{ maxWidth: 420, marginTop: 80 }}>
      <h1 style={{ marginBottom: 6 }}>Brota</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        Automatiza tu negocio con agentes IA.
      </p>
      <div className="card">
        <form onSubmit={handleSubmit}>
          <label htmlFor="email">Correo</label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@correo.com"
          />

          <label htmlFor="password" style={{ marginTop: 12 }}>Contraseña</label>
          <input
            id="password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 6 caracteres"
          />

          <button
            className="btn"
            type="submit"
            style={{ marginTop: 16, width: "100%" }}
            disabled={status === "loading"}
          >
            {status === "loading"
              ? "Cargando..."
              : isSignUp
                ? "Crear cuenta"
                : "Iniciar sesión"}
          </button>
        </form>

        {status === "done" && (
          <p style={{ marginTop: 12, color: "var(--success)" }}>{msg}</p>
        )}
        {status === "error" && (
          <p style={{ marginTop: 12, color: "var(--danger)" }}>{msg}</p>
        )}

        <p style={{ marginTop: 16, textAlign: "center", fontSize: 14 }}>
          <button
            onClick={() => { setIsSignUp(!isSignUp); setStatus("idle"); setMsg(""); }}
            style={{ background: "none", border: "none", color: "var(--brand)", cursor: "pointer", fontFamily: "inherit", fontSize: 14 }}
          >
            {isSignUp ? "¿Ya tenés cuenta? Iniciá sesión" : "¿No tenés cuenta? Registrate"}
          </button>
        </p>
      </div>
    </div>
  );
}
