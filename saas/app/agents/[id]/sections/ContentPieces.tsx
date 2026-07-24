"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";
import Icon from "@/components/ui/Icon";
import Link from "next/link";

type ContentPlatform = "linkedin" | "twitter" | "tiktok" | "instagram" | "facebook";
type ContentOutputFormat =
  | "post"
  | "video_script"
  | "avatar_video"
  | "generative_clip"
  | "template_image"
  | "template_video";
type ContentDraftStatus = "draft" | "approved";
type ContentOutputStatus = "draft" | "generating" | "published" | "failed";
type WizardStep = "objective" | "draft_review" | "platform_selection" | "outputs";

type ScriptScene = { number: number; visual: string; dialogue: string; on_screen_text: string };
type ScriptContent = { hook: string; scenes: ScriptScene[] };

type ContentDraft = {
  id: string;
  objective: string;
  key_message: string | null;
  talking_points: string[];
  hashtags: string[];
  cta: string | null;
  status: ContentDraftStatus;
  created_at: string;
};

type AudioMood = "ambient" | "upbeat" | "playful" | "minimal";

const AUDIO_MOOD_LABEL: Record<AudioMood, string> = {
  ambient: "Profesional (calmado)",
  upbeat: "Dinámico (energético)",
  playful: "Divertido (alegre)",
  minimal: "Minimalista (casi sin música)",
};

type ContentOutput = {
  id: string;
  draft_id: string;
  platform: ContentPlatform;
  format: ContentOutputFormat;
  body: string;
  script_scenes: ScriptContent | null;
  caption: string | null;
  hashtags: string[];
  video_url: string | null;
  image_url: string | null;
  audio_mood: AudioMood | null;
  render_progress: number | null;
  video_error: string | null;
  status: ContentOutputStatus;
  publish_status: PublishStatus | null;
  publish_error: string | null;
  published_external_id: string | null;
  social_account_id: string | null;
  created_at: string;
};

type PublishStatus = "unpublished" | "queued" | "publishing" | "published" | "failed";

type SocialAccount = { id: string; platform: string; display_name: string | null; status: string };

const PUBLISH_LABEL: Record<PublishStatus, { text: string; color: string }> = {
  unpublished: { text: "", color: "" },
  queued: { text: "En cola para publicar…", color: "var(--info)" },
  publishing: { text: "Publicando…", color: "var(--warn)" },
  published: { text: "Publicado", color: "var(--success)" },
  failed: { text: "Falló la publicación", color: "var(--danger)" },
};

const CONTENT_PLATFORM_FORMATS: Record<ContentPlatform, ContentOutputFormat[]> = {
  linkedin: ["post", "template_image"],
  twitter: ["post", "template_image"],
  tiktok: ["video_script", "avatar_video", "generative_clip", "template_video", "template_image"],
  instagram: ["video_script", "avatar_video", "generative_clip", "template_video", "template_image"],
  facebook: ["video_script", "avatar_video", "generative_clip", "template_video", "template_image"],
};

const CONTENT_FORMAT_LABEL: Record<ContentOutputFormat, string> = {
  post: "Post de texto",
  video_script: "Solo guion",
  avatar_video: "Avatar hablando",
  generative_clip: "Clip generativo",
  template_image: "Imagen (gratis)",
  template_video: "Video con texto (gratis)",
};

const CONTENT_PLATFORM_LABEL: Record<ContentPlatform, string> = {
  linkedin: "LinkedIn", twitter: "Twitter/X", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook",
};

const CONTENT_OUTPUT_STATUS_LABEL: Record<ContentOutputStatus, string> = {
  draft: "Borrador", generating: "Generando...", published: "Publicado", failed: "Falló",
};

const CONTENT_OUTPUT_STATUS_COLOR: Record<ContentOutputStatus, string> = {
  draft: "var(--info)", generating: "var(--warn)", published: "var(--success)", failed: "var(--danger)",
};

// ── Card de una salida individual (reusada en la lista anidada) ──

export function OutputCard({ output, onUpdate, onDelete, onPublished }: {
  output: ContentOutput;
  onUpdate: (updates: Record<string, unknown>) => void;
  onDelete: () => void;
  onPublished?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState(output.body);

  return (
    <div style={{ padding: 12, background: "var(--surface-3)", borderRadius: 8, border: "1px solid var(--line)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>
          {CONTENT_PLATFORM_LABEL[output.platform]} · {CONTENT_FORMAT_LABEL[output.format]}
        </div>
        <span style={{
          fontSize: 11, padding: "2px 8px", borderRadius: 4,
          background: `${CONTENT_OUTPUT_STATUS_COLOR[output.status]}20`,
          color: CONTENT_OUTPUT_STATUS_COLOR[output.status],
        }}>
          {CONTENT_OUTPUT_STATUS_LABEL[output.status]}
        </span>
      </div>

      {output.status === "generating" && (
        <div style={{ marginBottom: 8 }}>
          {/* Tres estados distintos: null = en cola (esperando al worker), 0 = el worker lo
              agarró y arrancó, >0 = renderizando con % real. */}
          {(() => {
            const p = output.render_progress;
            const started = p != null;
            const rendering = p != null && p > 0;
            return (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {rendering ? "Renderizando video…" : started ? "Iniciando render…" : "En cola…"}
                  </span>
                  {rendering && <span style={{ fontSize: 12, fontWeight: 600, color: "var(--warn)" }}>{p}%</span>}
                </div>
                <div style={{ height: 6, borderRadius: 3, background: "var(--surface-2)", overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      borderRadius: 3,
                      background: "var(--warn)",
                      width: rendering ? `${p}%` : "30%",
                      opacity: rendering ? 1 : 0.5,
                      transition: "width 0.6s ease",
                      animation: rendering ? "none" : "hf-pulse 1.2s ease-in-out infinite",
                    }}
                  />
                </div>
              </>
            );
          })()}
          <p className="muted" style={{ fontSize: 11, marginTop: 4 }}>
            Puede tardar unos minutos. Esta lista se actualiza sola.
          </p>
          <style>{`@keyframes hf-pulse { 0%,100% { opacity: 0.3 } 50% { opacity: 0.6 } }`}</style>
        </div>
      )}

      {output.publish_status && output.publish_status !== "unpublished" && (
        <div style={{ fontSize: 12, marginBottom: 6, color: PUBLISH_LABEL[output.publish_status].color }}>
          {PUBLISH_LABEL[output.publish_status].text}
          {output.publish_status === "failed" && output.publish_error && (
            <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>{output.publish_error}</div>
          )}
        </div>
      )}

      {output.audio_mood && (
        <div className="muted" style={{ fontSize: 11, marginBottom: 6 }}>
          Audio: {AUDIO_MOOD_LABEL[output.audio_mood]}
        </div>
      )}

      {output.status === "failed" && (
        <div style={{ fontSize: 12, color: "var(--danger)", marginBottom: 8 }}>
          {output.video_error || "Falló la generación."}
        </div>
      )}

      {output.video_url && (
        <video src={output.video_url} controls style={{ width: "100%", maxWidth: 320, borderRadius: 6, marginBottom: 8 }} />
      )}

      {output.image_url && (
        <img src={output.image_url} alt="" style={{ width: "100%", maxWidth: 320, borderRadius: 6, marginBottom: 8 }} />
      )}

      {editing ? (
        <div style={{ marginBottom: 8 }}>
          <textarea
            value={editBody}
            onChange={(e) => setEditBody(e.target.value)}
            rows={6}
            style={{ ...INPUT_STYLE, resize: "vertical", fontFamily: "monospace", fontSize: 12 }}
          />
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
            <button
              className="btn"
              style={{ fontSize: 11, padding: "4px 10px" }}
              onClick={() => { onUpdate({ body: editBody }); setEditing(false); }}
            >
              Guardar
            </button>
            <button className="btn btn-ghost" style={{ fontSize: 11, padding: "4px 10px" }} onClick={() => setEditing(false)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : output.format !== "post" && output.script_scenes ? (
        <div style={{ fontSize: 12, marginBottom: 8 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Hook: {output.script_scenes.hook}</div>
          {output.script_scenes.scenes.map((scene) => (
            <div key={scene.number} style={{ padding: "6px 0", borderTop: "1px solid var(--line)" }}>
              <div style={{ color: "var(--muted)" }}>Escena {scene.number}</div>
              <div>Se ve: {scene.visual}</div>
              <div>Se dice: {scene.dialogue}</div>
              {scene.on_screen_text && <div>Texto en pantalla: {scene.on_screen_text}</div>}
            </div>
          ))}
          {output.caption && (
            <div style={{ marginTop: 6, padding: 8, background: "var(--surface-2)", borderRadius: 6 }}>
              <div style={{ color: "var(--muted)", fontSize: 11 }}>Caption</div>
              {output.caption}
            </div>
          )}
        </div>
      ) : (
        <div style={{ fontSize: 13, marginBottom: 8, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
          {output.body}
        </div>
      )}

      {output.hashtags.length > 0 && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 8 }}>
          {output.hashtags.map((h) => (
            <span key={h} style={{ fontSize: 11, padding: "2px 8px", borderRadius: 4, background: "var(--info-tint)", color: "var(--info)" }}>
              #{h.replace(/^#/, "")}
            </span>
          ))}
        </div>
      )}

      {output.status !== "generating" && !editing && (
        <div style={{ display: "flex", gap: 6 }}>
          <button
            className="btn btn-ghost"
            style={{ fontSize: 11, padding: "4px 10px" }}
            onClick={() => { setEditing(true); setEditBody(output.body); }}
          >
            Editar
          </button>
          {/* Publicar de verdad y "marcar publicado" son cosas distintas: lo
              segundo es para quien publicó a mano y solo quiere registrarlo. */}
          {output.status === "draft" && output.publish_status !== "published" && (
            <PublishButton output={output} onQueued={onPublished} />
          )}
          {output.status === "draft" && (
            <button
              className="btn btn-ghost"
              style={{ fontSize: 11, padding: "4px 10px", color: "var(--success)" }}
              onClick={() => onUpdate({ status: "published" })}
            >
              Marcar publicado
            </button>
          )}
          <button
            className="btn btn-ghost"
            style={{ fontSize: 11, padding: "4px 10px", color: "var(--danger)" }}
            onClick={onDelete}
          >
            Eliminar
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Publica la pieza en una cuenta conectada.
 *
 * Pide a cuál antes de publicar en vez de adivinar por `output.platform`: la
 * plataforma dice "instagram", pero el negocio puede tener dos cuentas de
 * Instagram conectadas y publicar en la equivocada no se deshace.
 *
 * Si hay una sola cuenta compatible, la usa sin preguntar — elegir entre una
 * opción no es una decisión.
 */
function PublishButton({ output, onQueued }: { output: ContentOutput; onQueued?: () => void }) {
  const [accounts, setAccounts] = useState<SocialAccount[] | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function cargar() {
    const res = await fetch("/api/social/accounts");
    const data = await res.json();
    const compatibles = (data.accounts || []).filter(
      (a: SocialAccount) => a.platform === output.platform && a.status === "connected"
    );
    setAccounts(compatibles);
    return compatibles as SocialAccount[];
  }

  async function publicar(accountId: string) {
    setBusy(true);
    setError("");
    const res = await fetch("/api/social/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ output_id: output.id, social_account_id: accountId }),
    });
    const data = await res.json();
    if (!res.ok) setError(data.error || "Error");
    else { setAbierto(false); onQueued?.(); }
    setBusy(false);
  }

  async function onClick() {
    const compatibles = accounts ?? (await cargar());
    if (compatibles.length === 1) return publicar(compatibles[0].id);
    setAbierto(true);
  }

  return (
    <span style={{ position: "relative" }}>
      <button
        className="btn btn-ghost"
        style={{ fontSize: 11, padding: "4px 10px" }}
        onClick={onClick}
        disabled={busy}
      >
        {busy ? "Publicando…" : "Publicar"}
      </button>

      {abierto && accounts && (
        <div style={{
          position: "absolute", top: "100%", left: 0, zIndex: 10, marginTop: 4,
          background: "var(--card)", border: "1px solid var(--line)", borderRadius: 6,
          padding: 8, minWidth: 220, boxShadow: "var(--shadow-md, 0 4px 16px rgba(0,0,0,.12))",
        }}>
          {accounts.length === 0 ? (
            <div className="text-xs muted">
              No tenés ninguna cuenta de {output.platform} conectada.{" "}
              <Link href="/negocio">Conectala acá</Link>.
            </div>
          ) : (
            <>
              <div className="text-xs muted" style={{ marginBottom: 6 }}>¿En cuál publicamos?</div>
              {accounts.map((a) => (
                <button
                  key={a.id}
                  className="btn btn-ghost"
                  style={{ fontSize: 12, padding: "4px 8px", width: "100%", justifyContent: "flex-start" }}
                  onClick={() => publicar(a.id)}
                  disabled={busy}
                >
                  {a.display_name || a.id.slice(0, 8)}
                </button>
              ))}
            </>
          )}
          {error && <div className="text-xs" style={{ color: "var(--danger)", marginTop: 6 }}>{error}</div>}
          <button
            className="btn btn-ghost"
            style={{ fontSize: 11, padding: "2px 8px", marginTop: 4 }}
            onClick={() => setAbierto(false)}
          >
            Cerrar
          </button>
        </div>
      )}
    </span>
  );
}

// ── Wizard: objetivo → libreto → plataformas → salida ────

type PlatformSelection = {
  platform: ContentPlatform;
  format: ContentOutputFormat;
  estimatedCredits: number | null;
  estimating: boolean;
  audioMood?: AudioMood | "auto";
};

export function ContentWizard({ agentId, platforms, initialDraft, initialStep, onClose, onDone }: {
  agentId: string;
  platforms: string[];
  initialDraft?: ContentDraft;
  initialStep?: WizardStep;
  onClose: () => void;
  onDone: () => void;
}) {
  const availablePlatforms = platforms.filter(
    (p): p is ContentPlatform => p in CONTENT_PLATFORM_FORMATS
  );

  const [step, setStep] = useState<WizardStep>(initialStep || "objective");
  const [objective, setObjective] = useState("");
  const [draft, setDraft] = useState<ContentDraft | null>(initialDraft || null);
  const [keyMessage, setKeyMessage] = useState(initialDraft?.key_message || "");
  const [talkingPoints, setTalkingPoints] = useState<string[]>(initialDraft?.talking_points || []);
  const [hashtags, setHashtags] = useState<string[]>(initialDraft?.hashtags || []);
  const [cta, setCta] = useState(initialDraft?.cta || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [selections, setSelections] = useState<PlatformSelection[]>([]);
  const [pendingPlatform, setPendingPlatform] = useState<ContentPlatform | "">("");
  const [pendingFormat, setPendingFormat] = useState<ContentOutputFormat | "">("");
  const [pendingAudioMood, setPendingAudioMood] = useState<AudioMood | "auto">("auto");
  // 'generating' = la fila se creó pero el video se sigue renderizando en el worker; se
  // consulta su progreso hasta que pase a done/error. post/imagen resuelven directo a done.
  // progress: null = en cola (el worker todavía no la agarró), 0 = arrancó el render,
  // >0 = renderizando con % real.
  const [outputResults, setOutputResults] = useState<
    Record<number, { status: "pending" | "generating" | "done" | "error"; message?: string; outputId?: string; progress?: number | null }>
  >({});

  async function handleGenerateDraft() {
    if (!objective.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/agents/${agentId}/content-drafts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ objective: objective.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Error generando el libreto");
        setLoading(false);
        return;
      }
      setDraft(data.draft);
      setKeyMessage(data.draft.key_message || "");
      setTalkingPoints(data.draft.talking_points || []);
      setHashtags(data.draft.hashtags || []);
      setCta(data.draft.cta || "");
      setStep("draft_review");
    } catch {
      setError("Error de conexión");
    }
    setLoading(false);
  }

  async function saveDraftEdits(extra?: Record<string, unknown>): Promise<ContentDraft | null> {
    if (!draft) return null;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/agents/${agentId}/content-drafts`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft_id: draft.id, key_message: keyMessage, talking_points: talkingPoints, hashtags, cta, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Error guardando");
        setLoading(false);
        return null;
      }
      setDraft(data.draft);
      setLoading(false);
      return data.draft as ContentDraft;
    } catch {
      setError("Error de conexión");
      setLoading(false);
      return null;
    }
  }

  async function handleApprove() {
    const updated = await saveDraftEdits({ status: "approved" });
    if (updated) setStep("platform_selection");
  }

  const formatOptions = pendingPlatform ? CONTENT_PLATFORM_FORMATS[pendingPlatform] : [];

  function addSelection() {
    if (!pendingPlatform || !pendingFormat) return;
    if (selections.some((s) => s.platform === pendingPlatform && s.format === pendingFormat)) return;
    const needsEstimate = pendingFormat === "avatar_video" || pendingFormat === "generative_clip";
    // template_image/template_video son gratis siempre (sin proveedor externo) — no hace
    // falta pegarle al API para saberlo, se muestra "Gratis" de una.
    const isFree = pendingFormat === "template_image" || pendingFormat === "template_video";
    setSelections((prev) => [
      ...prev,
      {
        platform: pendingPlatform,
        format: pendingFormat,
        estimatedCredits: isFree ? 0 : null,
        estimating: needsEstimate,
        audioMood: pendingFormat === "template_video" ? pendingAudioMood : undefined,
      },
    ]);
    setPendingPlatform("");
    setPendingFormat("");
    setPendingAudioMood("auto");
  }

  function removeSelection(idx: number) {
    setSelections((prev) => prev.filter((_, i) => i !== idx));
  }

  // Estimar costo de cada selección de video recién agregada (una vez, no en loop).
  useEffect(() => {
    selections.forEach((sel, idx) => {
      if (!sel.estimating || !draft) return;
      fetch(`/api/agents/${agentId}/content-outputs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft_id: draft.id, platform: sel.platform, format: sel.format, confirm: false }),
      })
        .then((r) => r.json())
        .then((data) => {
          setSelections((prev) => prev.map((s, i) => (i === idx ? { ...s, estimatedCredits: data.estimated_credits ?? null, estimating: false } : s)));
        })
        .catch(() => setSelections((prev) => prev.map((s, i) => (i === idx ? { ...s, estimating: false } : s))));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selections.length]);

  async function handleGenerateOutputs() {
    if (!draft || selections.length === 0) return;
    setStep("outputs");
    setOutputResults(Object.fromEntries(selections.map((_, i) => [i, { status: "pending" as const }])));

    await Promise.allSettled(
      selections.map(async (sel, idx) => {
        try {
          const res = await fetch(`/api/agents/${agentId}/content-outputs`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              draft_id: draft.id,
              platform: sel.platform,
              format: sel.format,
              confirm: true,
              audio_mood: sel.audioMood,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            setOutputResults((prev) => ({ ...prev, [idx]: { status: "error", message: data.error } }));
          } else if (data.output?.status === "generating") {
            // Video: la fila existe pero el render sigue en el worker → seguir el progreso.
            // progress arranca en null (en cola) hasta que el worker la agarre.
            setOutputResults((prev) => ({
              ...prev,
              [idx]: { status: "generating", outputId: data.output.id, progress: data.output.render_progress ?? null },
            }));
          } else {
            setOutputResults((prev) => ({ ...prev, [idx]: { status: "done" } }));
          }
        } catch {
          setOutputResults((prev) => ({ ...prev, [idx]: { status: "error", message: "Error de conexión" } }));
        }
      })
    );
  }

  // Mientras haya salidas de video renderizándose, refrescar su progreso desde el server.
  // Es el mismo dato que muestra OutputCard, pero acá —en el paso 4— es donde el usuario
  // está mirando justo después de darle a "Generar".
  useEffect(() => {
    const generating = Object.values(outputResults).some((r) => r?.status === "generating");
    if (!generating || !draft) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/agents/${agentId}/content-outputs?draft_id=${draft.id}`);
        const data = await res.json();
        const byId = new Map<string, ContentOutput>((data.outputs || []).map((o: ContentOutput) => [o.id, o]));
        setOutputResults((prev) => {
          const next = { ...prev };
          for (const [k, r] of Object.entries(prev)) {
            if (r?.status !== "generating" || !r.outputId) continue;
            const row = byId.get(r.outputId);
            if (!row) continue;
            if (row.status === "generating") {
              next[Number(k)] = { ...r, progress: row.render_progress ?? r.progress ?? null };
            } else if (row.status === "failed") {
              next[Number(k)] = { status: "error", message: row.video_error || "Falló el render" };
            } else {
              next[Number(k)] = { status: "done" };
            }
          }
          return next;
        });
      } catch { /* reintenta en el próximo tick */ }
    }, 3000);
    return () => clearTimeout(t);
  }, [outputResults, agentId, draft]);

  return (
    <div style={{ padding: 16, background: "var(--surface-2)", borderRadius: 8, border: "1px solid var(--line)", marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)" }}>
          {step === "objective" && "Paso 1 de 4 · Objetivo"}
          {step === "draft_review" && "Paso 2 de 4 · Revisar libreto"}
          {step === "platform_selection" && "Paso 3 de 4 · Elegir dónde publicar"}
          {step === "outputs" && "Paso 4 de 4 · Generando"}
        </div>
        <button className="btn btn-ghost" style={{ fontSize: 11, padding: "4px 10px" }} onClick={onClose}>Cerrar</button>
      </div>

      {error && <div style={{ fontSize: 12, color: "var(--danger)", marginBottom: 12 }}>{error}</div>}

      {step === "objective" && (
        <div style={{ display: "grid", gap: 10 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>
              ¿Cuál es tu objetivo con este contenido?
            </label>
            <textarea
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="ej: promocionar el nuevo menú de la semana, explicar cómo funciona mi servicio..."
              rows={3}
              style={{ ...INPUT_STYLE, resize: "vertical" }}
            />
          </div>
          {/* La validación va acá y no en el paso 3: generar el libreto ya
              cobra créditos, así que enterarte después de pagar de que no hay
              dónde publicarlo es tarde. */}
          {availablePlatforms.length === 0 && (
            <div className="banner banner-warn" style={{ padding: "var(--sp-2) var(--sp-3)" }}>
              <span className="banner-icon"><Icon name="alert" size={14} /></span>
              <span className="text-sm">
                Este agente no tiene plataformas configuradas, así que no habría dónde
                publicar la pieza. Abrí <strong>Ajustes</strong> y elegí al menos una.
              </span>
            </div>
          )}
          <button
            className="btn"
            onClick={handleGenerateDraft}
            disabled={!objective.trim() || loading || availablePlatforms.length === 0}
            style={{ justifySelf: "start" }}
          >
            {loading ? "Generando..." : "Generar libreto"}
          </button>
        </div>
      )}

      {step === "draft_review" && (
        <div style={{ display: "grid", gap: 10 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Mensaje central</label>
            <textarea value={keyMessage} onChange={(e) => setKeyMessage(e.target.value)} rows={2} style={{ ...INPUT_STYLE, resize: "vertical" }} />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Puntos a cubrir</label>
            {talkingPoints.map((point, i) => (
              <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
                <input
                  type="text"
                  value={point}
                  onChange={(e) => setTalkingPoints((prev) => prev.map((p, idx) => (idx === i ? e.target.value : p)))}
                  style={INPUT_STYLE}
                />
                <button
                  className="btn btn-ghost"
                  style={{ fontSize: 11, padding: "0 10px" }}
                  onClick={() => setTalkingPoints((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  ×
                </button>
              </div>
            ))}
            <button className="btn btn-ghost" style={{ fontSize: 11, padding: "4px 10px" }} onClick={() => setTalkingPoints((prev) => [...prev, ""])}>
              + Agregar punto
            </button>
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Hashtags (separados por coma)</label>
            <input
              type="text"
              value={hashtags.join(", ")}
              onChange={(e) => setHashtags(e.target.value.split(",").map((h) => h.trim()).filter(Boolean))}
              style={INPUT_STYLE}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Llamado a la acción (opcional)</label>
            <input type="text" value={cta} onChange={(e) => setCta(e.target.value)} style={INPUT_STYLE} />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-ghost" onClick={() => saveDraftEdits()} disabled={loading}>Guardar cambios</button>
            <button className="btn" onClick={handleApprove} disabled={loading}>Aprobar y continuar</button>
          </div>
        </div>
      )}

      {step === "platform_selection" && (
        <div style={{ display: "grid", gap: 10 }}>
          {availablePlatforms.length === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>No hay plataformas configuradas. Abrí Ajustes y elegí al menos una.</p>
          ) : (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: pendingFormat === "template_video" ? "1fr 1fr 1fr auto" : "1fr 1fr auto",
                  gap: 10,
                  alignItems: "end",
                }}
              >
                <div>
                  <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Plataforma</label>
                  <select
                    value={pendingPlatform}
                    onChange={(e) => { setPendingPlatform(e.target.value as ContentPlatform); setPendingFormat(""); }}
                    style={INPUT_STYLE}
                  >
                    <option value="">Elegir...</option>
                    {availablePlatforms.map((p) => (
                      <option key={p} value={p}>{CONTENT_PLATFORM_LABEL[p]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Formato</label>
                  <select
                    value={pendingFormat}
                    onChange={(e) => setPendingFormat(e.target.value as ContentOutputFormat)}
                    disabled={!pendingPlatform}
                    style={INPUT_STYLE}
                  >
                    <option value="">Elegir...</option>
                    {formatOptions.map((f) => (
                      <option key={f} value={f}>{CONTENT_FORMAT_LABEL[f]}</option>
                    ))}
                  </select>
                </div>
                {pendingFormat === "template_video" && (
                  <div>
                    <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--muted)" }}>Estilo de audio</label>
                    <select
                      value={pendingAudioMood}
                      onChange={(e) => setPendingAudioMood(e.target.value as AudioMood | "auto")}
                      style={INPUT_STYLE}
                    >
                      <option value="auto">Automático (según tu negocio)</option>
                      {(Object.keys(AUDIO_MOOD_LABEL) as AudioMood[]).map((m) => (
                        <option key={m} value={m}>{AUDIO_MOOD_LABEL[m]}</option>
                      ))}
                    </select>
                  </div>
                )}
                <button className="btn btn-ghost" onClick={addSelection} disabled={!pendingPlatform || !pendingFormat}>+ Agregar</button>
              </div>

              {selections.length > 0 && (
                <div style={{ display: "grid", gap: 6 }}>
                  {selections.map((sel, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", background: "var(--surface-3)", borderRadius: 6, fontSize: 12 }}>
                      <span>
                        {CONTENT_PLATFORM_LABEL[sel.platform]} · {CONTENT_FORMAT_LABEL[sel.format]}
                        {sel.format === "template_video" && (
                          <span className="muted"> · {sel.audioMood === "auto" || !sel.audioMood ? "Audio automático" : AUDIO_MOOD_LABEL[sel.audioMood]}</span>
                        )}
                      </span>
                      <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        {sel.format !== "post" && sel.format !== "video_script" && (
                          <span
                            style={{
                              color:
                                sel.estimatedCredits === 0
                                  ? "var(--success)"
                                  : sel.estimatedCredits && sel.estimatedCredits > 500
                                  ? "var(--warn)"
                                  : "var(--muted)",
                            }}
                          >
                            {sel.estimating
                              ? "calculando..."
                              : sel.estimatedCredits === 0
                              ? "Gratis"
                              : sel.estimatedCredits !== null
                              ? `~${sel.estimatedCredits.toLocaleString()} créditos`
                              : ""}
                          </span>
                        )}
                        <button className="btn btn-ghost" style={{ fontSize: 11, padding: "2px 8px" }} onClick={() => removeSelection(i)}>Quitar</button>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <button className="btn" onClick={handleGenerateOutputs} disabled={selections.length === 0} style={{ justifySelf: "start" }}>
                Generar {selections.length > 1 ? `${selections.length} salidas` : "salida"}
              </button>
            </>
          )}
        </div>
      )}

      {step === "outputs" && (
        <div style={{ display: "grid", gap: 8 }}>
          {selections.map((sel, i) => {
            const result = outputResults[i];
            const st = result?.status ?? "pending";
            const p = result?.progress; // null = en cola, 0 = arrancó, >0 = renderizando
            const started = p != null;
            const rendering = p != null && p > 0;
            return (
              <div key={i} style={{ padding: "8px 12px", background: "var(--surface-3)", borderRadius: 6, fontSize: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>{CONTENT_PLATFORM_LABEL[sel.platform]} · {CONTENT_FORMAT_LABEL[sel.format]}</span>
                  <span style={{ color: st === "done" ? "var(--success)" : st === "error" ? "var(--danger)" : "var(--warn)" }}>
                    {st === "done"
                      ? "Generado"
                      : st === "error"
                      ? (result?.message || "Error")
                      : st === "generating"
                      ? (rendering ? `Renderizando ${p}%` : started ? "Iniciando render…" : "En cola…")
                      : "Generando..."}
                  </span>
                </div>
                {st === "generating" && (
                  <div style={{ height: 6, borderRadius: 3, background: "var(--surface-2)", overflow: "hidden", marginTop: 6 }}>
                    <div
                      style={{
                        height: "100%",
                        borderRadius: 3,
                        background: "var(--warn)",
                        width: rendering ? `${p}%` : "30%",
                        opacity: rendering ? 1 : 0.5,
                        transition: "width 0.6s ease",
                        animation: rendering ? "none" : "hf-pulse 1.2s ease-in-out infinite",
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
          {Object.values(outputResults).some((r) => r?.status === "generating") && (
            <p className="muted" style={{ fontSize: 11 }}>
              El video se está renderizando (puede tardar unos minutos). Podés cerrar esta ventana: lo vas a
              encontrar en “Ver salidas”, se termina solo.
            </p>
          )}
          <style>{`@keyframes hf-pulse { 0%,100% { opacity: 0.3 } 50% { opacity: 0.6 } }`}</style>
          <button className="btn" onClick={onDone} style={{ justifySelf: "start", marginTop: 8 }}>Listo</button>
        </div>
      )}
    </div>
  );
}

// ── Tab principal: lista de libretos con sus salidas anidadas ────

export function ContentPiecesTab({ agentId, platforms }: { agentId: string; platforms: string[] }) {
  const [drafts, setDrafts] = useState<ContentDraft[]>([]);
  const [outputsByDraft, setOutputsByDraft] = useState<Record<string, ContentOutput[]>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [wizard, setWizard] = useState<{ initialDraft?: ContentDraft; initialStep?: WizardStep } | null>(null);

  async function loadDrafts() {
    try {
      const res = await fetch(`/api/agents/${agentId}/content-drafts`);
      const data = await res.json();
      const list: ContentDraft[] = data.drafts || [];
      setDrafts(list);
      // Traer las salidas de cada libreto de una: así la lista muestra cuántas piezas
      // produjo cada uno sin tener que abrir cada acordeón. Sin esto, "Ver salidas"
      // arrancaba en 0 aunque el libreto ya tuviera piezas generadas.
      const results = await Promise.all(
        list.map(async (d) => {
          try {
            const r = await fetch(`/api/agents/${agentId}/content-outputs?draft_id=${d.id}`);
            const od = await r.json();
            return [d.id, (od.outputs || []) as ContentOutput[]] as const;
          } catch {
            return [d.id, [] as ContentOutput[]] as const;
          }
        })
      );
      setOutputsByDraft(Object.fromEntries(results));
      // Abrir por defecto los libretos que ya tienen piezas: lo que el usuario produjo
      // es lo que vino a ver, no debería estar escondido detrás de un click.
      setExpanded((prev) => {
        const next = { ...prev };
        for (const [id, outs] of results) if (outs.length > 0 && next[id] === undefined) next[id] = true;
        return next;
      });
    } catch { /* ignore */ }
    setLoading(false);
  }

  useEffect(() => { loadDrafts(); }, [agentId]);

  async function loadOutputsFor(draftId: string) {
    try {
      const res = await fetch(`/api/agents/${agentId}/content-outputs?draft_id=${draftId}`);
      const data = await res.json();
      setOutputsByDraft((prev) => ({ ...prev, [draftId]: data.outputs || [] }));
    } catch { /* ignore */ }
  }

  function toggleExpand(draftId: string) {
    const next = !expanded[draftId];
    setExpanded((prev) => ({ ...prev, [draftId]: next }));
    if (next && !outputsByDraft[draftId]) loadOutputsFor(draftId);
  }

  // Mientras haya alguna salida generando un video, refrescar solo esos drafts.
  useEffect(() => {
    // También mientras algo se publica: Instagram procesa el video de su lado,
    // así que el estado cambia solo y sin esto habría que recargar a mano.
    const generatingDraftIds = Object.entries(outputsByDraft)
      .filter(([, outs]) =>
        outs.some(
          (o) =>
            o.status === "generating" ||
            o.publish_status === "queued" ||
            o.publish_status === "publishing"
        )
      )
      .map(([draftId]) => draftId);
    if (generatingDraftIds.length === 0) return;
    const t = setTimeout(() => generatingDraftIds.forEach(loadOutputsFor), 5000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outputsByDraft]);

  async function updateOutput(draftId: string, outputId: string, updates: Record<string, unknown>) {
    await fetch(`/api/agents/${agentId}/content-outputs`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ output_id: outputId, ...updates }),
    });
    loadOutputsFor(draftId);
  }

  async function deleteOutput(draftId: string, outputId: string) {
    if (!window.confirm("¿Eliminar esta salida?")) return;
    await fetch(`/api/agents/${agentId}/content-outputs`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ output_id: outputId }),
    });
    loadOutputsFor(draftId);
  }

  async function deleteDraft(draftId: string) {
    if (!window.confirm("¿Eliminar este libreto y todas sus salidas?")) return;
    await fetch(`/api/agents/${agentId}/content-drafts`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft_id: draftId }),
    });
    loadDrafts();
  }

  function closeWizard() {
    setWizard(null);
    loadDrafts();
  }

  if (loading) return <p className="muted">Cargando contenido...</p>;

  return (
    <div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
        Definí un objetivo, aprobá el libreto, y elegí a qué plataformas adaptarlo — un
        mismo libreto puede generar varias salidas, en momentos distintos.
      </p>

      {wizard ? (
        <ContentWizard
          agentId={agentId}
          platforms={platforms}
          initialDraft={wizard.initialDraft}
          initialStep={wizard.initialStep}
          onClose={closeWizard}
          onDone={closeWizard}
        />
      ) : (
        <button className="btn" onClick={() => setWizard({})} style={{ marginBottom: 20 }}>
          + Nueva pieza de contenido
        </button>
      )}

      {drafts.length === 0 ? (
        <p className="muted" style={{ fontSize: 13 }}>No hay libretos todavía.</p>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {drafts.map((draft) => {
            const outputs = outputsByDraft[draft.id] || [];
            const isExpanded = expanded[draft.id] || false;
            return (
              <div key={draft.id} style={{ padding: 12, background: "var(--surface-2)", borderRadius: 8, border: "1px solid var(--line)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{draft.key_message || draft.objective}</div>
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                      {new Date(draft.created_at).toLocaleString("es-CO")}
                    </div>
                  </div>
                  <span style={{
                    fontSize: 11, padding: "2px 8px", borderRadius: 4,
                    background: draft.status === "approved" ? "var(--success-tint)" : "var(--info-tint)",
                    color: draft.status === "approved" ? "var(--success)" : "var(--info)",
                  }}>
                    {draft.status === "approved" ? "Aprobado" : "Borrador"}
                  </span>
                </div>

                <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap", alignItems: "center" }}>
                  {draft.status === "draft" && (
                    <button
                      className="btn"
                      style={{ fontSize: 12, padding: "5px 12px" }}
                      onClick={() => setWizard({ initialDraft: draft, initialStep: "draft_review" })}
                    >
                      Continuar libreto
                    </button>
                  )}
                  {/* Acción principal del libreto aprobado: generar OTRA pieza. Antes decía
                      "+ Agregar plataforma" en gris — nadie entendía que ése era el camino
                      para sacar varias piezas del mismo libreto. Ahora es el botón sólido. */}
                  {draft.status === "approved" && (
                    <button
                      className="btn"
                      style={{ fontSize: 12, padding: "5px 12px" }}
                      onClick={() => setWizard({ initialDraft: draft, initialStep: "platform_selection" })}
                    >
                      {outputs.length > 0 ? "+ Generar otra pieza" : "+ Generar pieza"}
                    </button>
                  )}
                  {outputs.length > 0 && (
                    <button
                      className="btn btn-ghost"
                      style={{ fontSize: 12, padding: "5px 10px" }}
                      onClick={() => toggleExpand(draft.id)}
                    >
                      {isExpanded ? "Ocultar piezas" : `Ver piezas (${outputs.length})`}
                    </button>
                  )}
                  <button
                    className="btn btn-ghost"
                    style={{ fontSize: 12, padding: "5px 10px", color: "var(--danger)", marginLeft: "auto" }}
                    onClick={() => deleteDraft(draft.id)}
                  >
                    Eliminar
                  </button>
                </div>

                {isExpanded && (
                  <div style={{ display: "grid", gap: 8, marginTop: 8, paddingLeft: 12, borderLeft: "2px solid var(--line)" }}>
                    {outputs.length === 0 ? (
                      <p className="muted" style={{ fontSize: 12 }}>Todavía no se generó ninguna salida para este libreto.</p>
                    ) : (
                      outputs.map((output) => (
                        <OutputCard
                          key={output.id}
                          output={output}
                          onUpdate={(updates) => updateOutput(draft.id, output.id, updates)}
                          onDelete={() => deleteOutput(draft.id, output.id)}
                          onPublished={() => loadOutputsFor(draft.id)}
                        />
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

