"use client";

import { useState, useEffect } from "react";
import {
  Card, CardHeader, CardBody, Button, ButtonLink, Banner, PageHeader, PageSkeleton, Icon,
} from "@/components/ui";
import { KnowledgeDocs } from "@/components/KnowledgeDocs";
import { SocialAccounts } from "@/components/SocialAccounts";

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
  /** Recién guardado y ANTES no había negocio: es quien acaba de terminar el onboarding. */
  const [justSaved, setJustSaved] = useState(false);
  /** Sin agente de Contenido no hay dónde publicar: la sección de redes sobra. */
  const [contentOn, setContentOn] = useState(false);

  useEffect(() => { load(); }, []);

  async function load() {
    fetch("/api/agents")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && typeof d.contentEnabled === "boolean") setContentOn(d.contentEnabled); })
      .catch(() => {});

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
        if (saved === null) setJustSaved(true);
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

      {/* Con el banner de onboarding visible, "Negocio guardado" es ruido:
          dicen lo mismo y el de abajo además ofrece el paso siguiente. */}
      {message && !justSaved && <Banner tone={message.tone} title={message.text} />}

      {isNew && (
        <Banner tone="info" title="Empecemos por acá">
          Es el primer paso: tus agentes necesitan saber a qué se dedica tu negocio
          antes de poder trabajar. El nombre y el rubro alcanzan para arrancar —
          el resto lo podés completar después.
        </Banner>
      )}

      {/* Después de guardar por primera vez, el camino sigue. Sin esto quedaba
          un "Negocio guardado" y nada más: el usuario que vino redirigido no
          tenía indicio de a dónde ir. */}
      {justSaved && (
        <Banner
          tone="success"
          title="Listo, ya podés crear tu primer agente"
          action={<ButtonLink href="/agents/new" size="sm">Crear agente</ButtonLink>}
        >
          Todos tus agentes van a trabajar con esta información.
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

            {/* Va acá y no bajo "Cómo hablás": esto es QUÉ hace el negocio, no
                cómo suena. Agrupado con el tono se leía como parte de la voz,
                cuando en realidad es la información con la que los agentes
                responden. */}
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

      <Card flush>
        <CardHeader
          title="Tono por defecto"
          subtitle="La voz que usan tus agentes salvo que definan la suya."
          icon="sparkles"
        />
        <CardBody>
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
          <p className="text-xs muted" style={{ marginTop: 8 }}>
            Cada agente puede tener el suyo: uno de contenido para TikTok y uno de
            soporte no tienen por qué sonar igual. Se cambia desde el agente.
          </p>
        </CardBody>
      </Card>

      {/* Los documentos van después de la identidad y solo si el negocio ya
          existe: `knowledge_docs.business_id` es NOT NULL, así que subir antes
          de guardar fallaría del lado del server. */}
      {!isNew && (
        <Card flush>
          <CardHeader
            title="Base de conocimiento"
            subtitle="Todos tus agentes pueden consultarla."
            icon="knowledge"
          />
          <CardBody><KnowledgeDocs /></CardBody>
        </Card>
      )}

      {/* Las redes se conectan a nivel negocio, no por agente: la credencial es
          una sola. Después cada agente de Contenido elige a cuál publica. */}
      {!isNew && contentOn && (
        <Card flush>
          <CardHeader
            title="Redes conectadas"
            subtitle="Dónde pueden publicar tus agentes de Contenido."
            icon="send"
          />
          <CardBody><SocialAccounts /></CardBody>
        </Card>
      )}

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
