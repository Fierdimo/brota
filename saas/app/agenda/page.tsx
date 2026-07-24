"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, Button, Badge, EmptyState, PageHeader, PageSkeleton, Icon } from "@/components/ui";

/**
 * La agenda del negocio.
 *
 * Reemplaza al Google Calendar del cliente: las citas que agendan los agentes
 * viven acá, así que ésta es la pantalla donde el dueño ve su día sin salir de
 * la app.
 *
 * Vista por semana y no por mes: para un negocio que agenda por WhatsApp lo que
 * importa es "qué tengo esta semana", y un mes entero de casillas casi vacías
 * ocupa la pantalla sin decir más.
 */

type Evento = {
  id: string;
  summary: string;
  starts_at: string;
  ends_at: string | null;
  is_test: boolean;
  agent_name: string | null;
};

const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

/** Lunes de la semana que contiene `d`, a las 00:00 locales. */
function lunesDe(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  // getDay(): 0 = domingo. Se corre al lunes anterior.
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

export default function AgendaPage() {
  const [lunes, setLunes] = useState(() => lunesDe(new Date()));
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [verPruebas, setVerPruebas] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const desde = new Date(lunes);
    const hasta = new Date(lunes);
    hasta.setDate(hasta.getDate() + 7);

    const params = new URLSearchParams({ from: desde.toISOString(), to: hasta.toISOString() });
    if (verPruebas) params.set("includeTests", "1");

    const res = await fetch(`/api/calendar-events?${params}`);
    if (res.ok) setEventos((await res.json()).events || []);
    setLoading(false);
  }, [lunes, verPruebas]);

  useEffect(() => { cargar(); }, [cargar]);

  async function cancelar(id: string, titulo: string) {
    if (!confirm(`¿Cancelar "${titulo}"? El cliente no recibe aviso automático.`)) return;
    setBusy(id);
    await fetch("/api/calendar-events", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_id: id }),
    });
    await cargar();
    setBusy(null);
  }

  if (loading) return <PageSkeleton />;

  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const dias = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(lunes);
    d.setDate(d.getDate() + i);
    return d;
  });

  const delDia = (d: Date) =>
    eventos.filter((e) => new Date(e.starts_at).toDateString() === d.toDateString());

  const rango = `${dias[0].toLocaleDateString("es", { day: "numeric", month: "short" })} – ${dias[6].toLocaleDateString("es", { day: "numeric", month: "short" })}`;

  return (
    <div className="wrap stack-lg">
      <PageHeader
        title="Agenda"
        subtitle="Las citas que agendaron tus agentes."
        action={
          <div className="cluster" style={{ gap: "var(--sp-2)" }}>
            <Button variant="ghost" size="sm" onClick={() => setLunes(lunesDe(new Date()))}>
              Hoy
            </Button>
            <Button
              variant="ghost" size="sm" icon="chevronRight"
              className="btn-back"
              onClick={() => setLunes((l) => { const x = new Date(l); x.setDate(x.getDate() - 7); return x; })}
            >
              Anterior
            </Button>
            <Button
              variant="ghost" size="sm" iconRight="chevronRight"
              onClick={() => setLunes((l) => { const x = new Date(l); x.setDate(x.getDate() + 7); return x; })}
            >
              Siguiente
            </Button>
          </div>
        }
      />

      <div className="cluster-between">
        <span className="strong">{rango}</span>
        <label className="cluster text-sm muted" style={{ gap: 6 }}>
          <input type="checkbox" checked={verPruebas} onChange={(e) => setVerPruebas(e.target.checked)} />
          Mostrar pruebas
        </label>
      </div>

      {eventos.length === 0 ? (
        <Card>
          <EmptyState
            icon="calendar"
            title="No hay citas esta semana"
            text="Cuando un agente agende algo, va a aparecer acá."
          />
        </Card>
      ) : (
        <div className="stack">
          {dias.map((d) => {
            const delD = delDia(d);
            const esHoy = d.getTime() === hoy.getTime();
            // Los días vacíos no se dibujan salvo hoy: una semana de tarjetas
            // vacías ocupa toda la pantalla sin decir nada.
            if (delD.length === 0 && !esHoy) return null;

            return (
              <div key={d.toISOString()}>
                <div className="cluster" style={{ gap: "var(--sp-2)", marginBottom: 6 }}>
                  <span className="strong text-sm">
                    {DIAS[(d.getDay() + 6) % 7]} {d.getDate()}
                  </span>
                  {esHoy && <Badge tone="brand">Hoy</Badge>}
                </div>

                {delD.length === 0 ? (
                  <p className="muted text-sm" style={{ paddingLeft: 4 }}>Sin citas.</p>
                ) : (
                  <div style={{ display: "grid", gap: 6 }}>
                    {delD.map((e) => (
                      <div
                        key={e.id}
                        className="cluster-between"
                        style={{
                          padding: 10, background: "var(--surface-2)", borderRadius: 6, gap: 10,
                          opacity: e.is_test ? 0.65 : 1,
                        }}
                      >
                        <div className="cluster" style={{ gap: "var(--sp-3)", minWidth: 0 }}>
                          <span className="tnum strong text-sm" style={{ minWidth: 92 }}>
                            {hora(e.starts_at)}{e.ends_at ? `–${hora(e.ends_at)}` : ""}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div className="text-sm truncate">{e.summary}</div>
                            {e.agent_name && <div className="text-xs muted">{e.agent_name}</div>}
                          </div>
                        </div>
                        <div className="cluster" style={{ gap: 6, flexWrap: "nowrap" }}>
                          {e.is_test && <Badge tone="outline">Prueba</Badge>}
                          <button
                            className="btn btn-ghost"
                            style={{ fontSize: 11, padding: "4px 8px", color: "var(--danger)" }}
                            onClick={() => cancelar(e.id, e.summary)}
                            disabled={busy === e.id}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-xs muted cluster" style={{ gap: 5 }}>
        <Icon name="info" size={13} />
        Cancelar borra la cita de tu agenda; al cliente hay que avisarle vos.
      </p>
    </div>
  );
}
