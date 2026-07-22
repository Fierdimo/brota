"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PageSkeleton } from "@/components/ui";

/**
 * "Área de negocio" se mudó a la propia página del agente LeadGen (ver
 * sections/ConfigForms.tsx → LeadGenConfig, migración 032): antes vivía acá, separada
 * del agente y sin decir cuál era "la de" cada uno. Esta página redirige en vez de
 * desaparecer de golpe — evita un 404 a quien todavía tenga el link guardado.
 */
export default function SettingsRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    fetch("/api/agents")
      .then((r) => r.json())
      .then((data) => {
        const leadgen = (data.agents || []).find((a: { type: string }) => a.type === "leadgen");
        router.replace(leadgen ? `/agents/${leadgen.id}` : "/agents/new");
      })
      .catch(() => router.replace("/agents"));
  }, [router]);

  return <PageSkeleton />;
}
