"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PageSkeleton } from "@/components/ui";

/**
 * El corpus de conocimiento se mudó a la pestaña "Documentos" de cada agente (ya
 * soportaba agent_id desde antes — esta página solo era una entrada aparte, con otro
 * estilo, atada al viejo modelo de "Área" en vez de al agente). Redirige en vez de
 * desaparecer de golpe, por si alguien todavía tiene el link guardado.
 */
export default function KnowledgeRedirectPage() {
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
