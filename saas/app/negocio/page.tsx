"use client";

import { useState, useEffect } from "react";
import {
  Card, CardHeader, CardBody, Button, Banner, PageHeader, PageSkeleton, Icon,
} from "@/components/ui";

/**
 * El negocio del usuario. Uno solo.
 *
 * Es la fuente única de la identidad del negocio: antes esos datos estaban
 * duplicados en `areas` (para LeadGen) y en `agents.config` (para cada agente
 * de los demás tipos), así que cambiar el nombre en un lado no lo cambiaba en
 * el otro. Ahora todos los agentes leen de acá.
 */

type Business = {
  id: string;
  name: string;
  business_type: string;
  city: string;
  description: string;
  website: string | null;
  tone: string;
};

const TONES = ["profesional", "cercano", "divertido", "formal", "directo"];

const EMPTY = {
  name: "", business_type: "", city: "",
  description: "", website: "", tone: "profesional",
};

export default function NegocioPage() {
  const [form, setForm] = useState(EMPTY);
  const [saved, setSaved] = useState<typeof EMPTY | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    try {
      const res = await fetch("/api/business");
      const data = await res.json();
      if (data.business) {
        const b = data.business as Business;
        const next = {
          name: b.name ?? "",
          business_type: b.business_type ?? "",
          city: b.city ?? "",
          description: b.description ?? "",
          website: b.website ?? "",
          tone: b.tone ?? "profesional",
        };
        setForm(next);
        setSaved(next);
      }
    } catch {
      setMessage({ tone: "danger", text: "No se pudo cargar el negocio" });
    }
    setLoading(false);
  }

  async function handleSave() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/business", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ tone: "danger", text: data.error || "Error al guardar" });
      } else {
        setSaved(form);
        setMessage({ tone: "success", text: "Negocio guardado" });
      }
    } catch {
      setMessage({ tone: "danger", text: "Error de conexión" });
    }
    setSaving(false);
  }

  if (loading) return <PageSkeleton />;

  const isNew = saved === null;
  const dirty = JSON.stringify(saved ?? EMPTY) !== JSON.stringify(form);
  const canSave = form.name.trim() !== "" && form.business_type.trim() !== "" && dirty;
  const set = (k: keyof typeof EMPTY) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="wrap stack-lg">
      <PageHeader
        title="Mi negocio"
        subtitle="Lo que todos tus agentes saben sobre vos, sin tener que repetirlo en cada uno."
      />

      {message && <Banner tone={message.tone} title={message.text} />}

      {isNew && (
        <Banner tone="info" title="Todavía no configuraste tu negocio">
          Sin esto tus agentes responden en genérico. El nombre y el rubro alcanzan
          para empezar.
        </Banner>
      )}

      <Card flush>
        <CardHeader
          title="Identidad"
          subtitle="Va en el prompt de todos los agentes."
          icon="settings"
        />
        <CardBody>
          <div className="stack">
            <Field
              label="Nombre del negocio"
              required
              value={form.name}
              onChange={set("name")}
              placeholder="ej: Café Aurora"
            />
            <Field
              label="Rubro"
              required
              value={form.business_type}
              onChange={set("business_type")}
              placeholder="ej: cafetería de especialidad"
              hint="Con qué palabras describirías a qué se dedica."
            />
            <Field
              label="Ciudad"
              value={form.city}
              onChange={set("city")}
              placeholder="ej: Bogotá"
            />
            <Field
              label="Sitio web"
              value={form.website}
              onChange={set("website")}
              placeholder="https://..."
            />
          </div>
        </CardBody>
      </Card>

      <Card flush>
        <CardHeader
          title="Cómo hablás"
          subtitle="Define la voz por defecto de todo lo que generen tus agentes."
          icon="sparkles"
        />
        <CardBody>
          <div className="stack">
            <div>
              <label className="text-sm secondary strong" style={{ display: "block", marginBottom: 6 }}>
                Tono
              </label>
              <div className="cluster" style={{ gap: "var(--sp-2)" }}>
                {TONES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => set("tone")(t)}
                    aria-pressed={form.tone === t}
                    className={`btn btn-sm ${form.tone === t ? "" : "btn-ghost"}`}
                    style={{ borderRadius: "var(--radius-full)", textTransform: "capitalize" }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-sm secondary strong" style={{ display: "block", marginBottom: 6 }}>
                Sobre el negocio
              </label>
              <textarea
                value={form.description}
                onChange={(e) => set("description")(e.target.value)}
                rows={4}
                style={{ resize: "vertical" }}
                placeholder="Qué vendés, a quién le vendés, y qué te diferencia de los demás."
              />
              <p className="text-xs muted" style={{ marginTop: 4 }}>
                Cuanto más concreto, menos genéricas salen las respuestas y el contenido.
              </p>
            </div>
          </div>
        </CardBody>
      </Card>

      <div className="cluster" style={{ gap: "var(--sp-2)" }}>
        <Button icon="check" onClick={handleSave} loading={saving} disabled={!canSave}>
          Guardar
        </Button>
        {dirty && (
          <span className="text-sm muted cluster" style={{ gap: 5 }}>
            <Icon name="alert" size={14} />
            Cambios sin guardar
          </span>
        )}
      </div>
    </div>
  );
}

function Field({
  label, value, onChange, placeholder, hint, required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="text-sm secondary strong" style={{ display: "block", marginBottom: 6 }}>
        {label}
        {required && <span style={{ color: "var(--danger)" }}> *</span>}
      </label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      {hint && <p className="text-xs muted" style={{ marginTop: 4 }}>{hint}</p>}
    </div>
  );
}
