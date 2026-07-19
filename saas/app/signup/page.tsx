"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PLAN_INFO, ADDON_INFO, isPlan, isAddon } from "@/lib/plans";
import Link from "next/link";

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupForm />
    </Suspense>
  );
}

function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const planParam = searchParams.get("plan") || "starter";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error" | "done">("idle");
  const [msg, setMsg] = useState("");

  const isBase = isPlan(planParam);
  const isAddon = planParam === "support" || planParam === "content" || planParam === "research" || planParam === "invoice";
  const planName = isBase ? PLAN_INFO[planParam]?.name : isAddon ? ADDON_INFO[planParam]?.name : planParam;
  const planPrice = isBase ? PLAN_INFO[planParam]?.price : isAddon ? ADDON_INFO[planParam]?.price : "";

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setStatus("loading");
    setMsg("");

    const supabase = createClient();

    // 1. Crear cuenta
    const { data, error: signupError } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${location.origin}/auth/callback` },
    });

    if (signupError) {
      if (signupError.message.includes("already") || signupError.message.includes("exist")) {
        setStatus("error");
        setMsg("Ya existe una cuenta con este correo. Iniciá sesión.");
        return;
      }
      setStatus("error");
      setMsg(signupError.message);
      return;
    }

    // 2. Intentar login inmediato (funciona si auto-confirm está habilitado)
    if (!data.session) {
      const { error: loginError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (loginError) {
        setStatus("done");
        setMsg("Cuenta creada. Revisa tu correo para confirmar tu cuenta.");
        return;
      }
    }

    // 3. Redirect a checkout con el plan
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan: planParam }),
    });

    const checkoutData = await res.json();

    if (!res.ok) {
      setStatus("error");
      setMsg(checkoutData.error || "Error al crear el checkout. Tu cuenta fue creada, podés iniciar sesión.");
      return;
    }

    // 4. Redirect a Stripe checkout
    window.location.href = checkoutData.url;
  }

  return (
    <div className="wrap" style={{ maxWidth: 420, marginTop: 60 }}>
      <h1 style={{ marginBottom: 6 }}>Brota</h1>
      <p className="muted" style={{ marginBottom: 20 }}>
        Creá tu cuenta para empezar con <b>{planName}</b>.
      </p>
      <div className="card">
        {/* Resumen del plan */}
        <div style={{
          padding: 12, background: "var(--surface-2)", borderRadius: 8, marginBottom: 16,
          display: "flex", justifyContent: "space-between", alignItems: "center",
        }}>
          <div>
            <div style={{ fontWeight: 600 }}>{planName}</div>
            <div className="muted" style={{ fontSize: 12 }}>Plan {isBase ? "base" : "adicional"}</div>
          </div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>
            {planPrice}<span style={{ fontSize: 12, color: "var(--muted)" }}>/mes</span>
          </div>
        </div>

        <form onSubmit={handleSignup}>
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
              ? "Creando cuenta y redirigiendo a pago..."
              : `Crear cuenta y pagar ${planPrice}/mes`}
          </button>
        </form>

        {status === "error" && (
          <div style={{ marginTop: 12 }}>
            <p style={{ color: "var(--danger)", fontSize: 13 }}>{msg}</p>
            {msg.includes("Ya existe") && (
              <Link href="/login" style={{ color: "var(--brand)", fontSize: 13 }}>
                Ir a iniciar sesión
              </Link>
            )}
          </div>
        )}

        <p style={{ marginTop: 16, textAlign: "center", fontSize: 14 }}>
          <Link href="/login" style={{ color: "var(--brand)" }}>
            ¿Ya tenés cuenta? Iniciá sesión
          </Link>
        </p>
      </div>
    </div>
  );
}
