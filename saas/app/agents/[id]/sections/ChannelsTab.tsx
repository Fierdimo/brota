"use client";

import { useState, useEffect, useRef } from "react";
import type { AgentType, AgentPrompt, KnowledgeDoc, Conversation, TestUsage } from "../types";
import { INPUT_STYLE } from "../types";
import { IconBox } from "@/components/ui";

// LeadGen le escribe en frío a prospectos (ver lib/leadgen-outreach.ts): si comparte
// número/bot con Support, una respuesta del prospecto podía terminar en la conversación
// de Support (ver migración 033). Por eso LeadGen siempre guarda sus credenciales
// propias (agent_id), en vez de compartidas — los demás tipos siguen compartiendo por
// default, no hace falta que nadie reconfigure nada.
const AGENT_SCOPED_TYPES = new Set(["leadgen"]);

export function ChannelsTab({ agentId, agentType }: { agentId: string; agentType?: string }) {
  const scopeToAgent = agentType ? AGENT_SCOPED_TYPES.has(agentType) : false;
  const [channels, setChannels] = useState<any[]>([]);
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  // Forms de credenciales
  const [tgToken, setTgToken] = useState("");
  const [waPhone, setWaPhone] = useState("");
  const [waToken, setWaToken] = useState("");

  // Estado del webhook de Telegram
  const [tgWebhook, setTgWebhook] = useState<{ url: string; pendingUpdateCount: number } | null>(null);
  const [tgWebhookLoading, setTgWebhookLoading] = useState(false);

  // WhatsApp line request
  const [waRequestLoading, setWaRequestLoading] = useState(false);
  const [waRequestStatus, setWaRequestStatus] = useState<string | null>(null);

  // Cargar datos
  useEffect(() => {
    Promise.all([
      fetch(`/api/integrations?agent_id=${agentId}`).then(r => r.json()),
      fetch(`/api/agents/${agentId}/channels`).then(r => r.json()),
      fetch("/api/whatsapp-line").then(r => r.json()),
    ]).then(([intData, chData, waData]) => {
      setIntegrations(intData.integrations || []);
      setChannels(chData.channels || []);

      // Check for pending WhatsApp line request
      const pendingRequest = (waData.requests || []).find((r: any) => r.status === "pending");
      if (pendingRequest) {
        setWaRequestStatus("pending");
      }

      // Precargar credenciales existentes
      for (const int of intData.integrations || []) {
        if (int.provider === "telegram") {
          setTgToken(int.config?.bot_token || "");
        } else if (int.provider === "whatsapp" && !int.platform_provided) {
          // Only load user-provided credentials, not platform-provided
          setWaPhone(int.config?.phone_number_id || "");
          setWaToken(int.config?.access_token || "");
        }
      }
    }).catch(() => {}).finally(() => setLoading(false));
  }, [agentId]);

  function getIntegrationStatus(provider: string) {
    return integrations.find(i => i.provider === provider);
  }

  function getChannelActive(channel: string) {
    return channels.find(c => c.channel === channel)?.active ?? false;
  }

  // Guardar credenciales de Telegram
  async function saveTelegram() {
    setSaving("telegram");
    setMessage("");
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "telegram",
          credentials: { bot_token: tgToken },
          ...(scopeToAgent ? { agent_id: agentId } : {}),
        }),
      });
      if (!res.ok) throw new Error("Error guardando credenciales");
      const data = await res.json();
      setIntegrations(prev => {
        const idx = prev.findIndex(i => i.provider === "telegram");
        if (idx >= 0) { prev[idx] = data.integration; return [...prev]; }
        return [...prev, data.integration];
      });
      setMessage("Credenciales de Telegram guardadas");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error");
    }
    setSaving(null);
  }

  // Guardar credenciales de WhatsApp
  async function saveWhatsApp() {
    setSaving("whatsapp");
    setMessage("");
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: "whatsapp",
          credentials: { phone_number_id: waPhone, access_token: waToken },
          ...(scopeToAgent ? { agent_id: agentId } : {}),
        }),
      });
      if (!res.ok) throw new Error("Error guardando credenciales");
      const data = await res.json();
      setIntegrations(prev => {
        const idx = prev.findIndex(i => i.provider === "whatsapp");
        if (idx >= 0) { prev[idx] = data.integration; return [...prev]; }
        return [...prev, data.integration];
      });
      setMessage("Credenciales de WhatsApp guardadas");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error");
    }
    setSaving(null);
  }

  // Solicitar línea de WhatsApp de la plataforma
  async function requestWhatsAppLine() {
    setWaRequestLoading(true);
    setMessage("");
    try {
      const res = await fetch("/api/whatsapp-line", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_id: agentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error al solicitar línea");
      setWaRequestStatus("pending");
      setMessage("Solicitud enviada. El administrador procesará tu solicitud.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error");
    }
    setWaRequestLoading(false);
  }

  // Configurar webhook de Telegram
  async function configureTelegramWebhook() {
    setTgWebhookLoading(true);
    setMessage("");
    try {
      const res = await fetch("/api/integrations/telegram-webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error configurando webhook");
      setMessage(`Webhook configurado: ${data.url}`);
      // Actualizar info del webhook
      const infoRes = await fetch("/api/integrations/telegram-webhook");
      const infoData = await infoRes.json();
      setTgWebhook(infoData);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error");
    }
    setTgWebhookLoading(false);
  }

  // Toggle canal
  async function toggleChannel(channel: string) {
    const active = getChannelActive(channel);
    setSaving(channel);
    setMessage("");
    try {
      if (active) {
        await fetch(`/api/agents/${agentId}/channels?channel=${channel}`, { method: "DELETE" });
        setChannels(prev => prev.filter(c => c.channel !== channel));
      } else {
        const res = await fetch(`/api/agents/${agentId}/channels`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel, active: true }),
        });
        if (!res.ok) throw new Error("Error activando canal");
        const data = await res.json();
        setChannels(prev => {
          const idx = prev.findIndex(c => c.channel === channel);
          if (idx >= 0) { prev[idx] = data.channel; return [...prev]; }
          return [...prev, data.channel];
        });
        setMessage(`Canal ${channel} activado`);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Error");
    }
    setSaving(null);
  }

  const INPUT_STYLE = {
    width: "100%", padding: "8px 12px", background: "var(--surface-3)", border: "1px solid var(--line)",
    borderRadius: 6, color: "var(--text)", fontSize: 13,
  };

  if (loading) return <p className="muted">Cargando canales...</p>;

  const webhookBase = process.env.NEXT_PUBLIC_APP_URL || "https://tu-dominio.com";

  const channelDefs = [
    { key: "whatsapp", name: "WhatsApp", icon: "messageSquare" as const, desc: "WhatsApp Business API" },
    { key: "telegram", name: "Telegram", icon: "send" as const, desc: "Telegram Bot API" },
    { key: "web", name: "Web Chat", icon: "code" as const, desc: "Widget para tu sitio web" },
    { key: "email", name: "Email", icon: "inbox" as const, desc: "Respuestas por email" },
  ];

  return (
    <div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
        Configurá los canales por los que este agente recibe y envía mensajes.
      </p>

      {message && (
        <div style={{ marginBottom: 12, padding: 10, borderRadius: 6, fontSize: 13,
          background: message.includes("Error") ? "var(--danger-tint)" : "var(--brand-tint)",
          color: message.includes("Error") ? "var(--danger)" : "var(--success)",
        }}>
          {message}
        </div>
      )}

      <div style={{ display: "grid", gap: 12 }}>
        {channelDefs.map((ch) => {
          const integration = getIntegrationStatus(ch.key);
          const isActive = getChannelActive(ch.key);
          const isAvailable = ch.key === "whatsapp" || ch.key === "telegram";

          return (
            <div key={ch.key} style={{
              padding: 16, background: "var(--surface-2)", borderRadius: 8,
              border: `1px solid ${isActive ? "var(--success-line)" : "var(--line)"}`,
            }}>
              {/* Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <IconBox name={ch.icon} />
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{ch.name}</div>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>{ch.desc}</div>
                  </div>
                </div>
                {isAvailable ? (
                  <button
                    onClick={() => toggleChannel(ch.key)}
                    disabled={saving === ch.key}
                    style={{
                      padding: "6px 16px", borderRadius: 6, fontSize: 12, fontWeight: 600,
                      background: isActive ? "var(--success-tint)" : "var(--surface-3)",
                      color: isActive ? "var(--success)" : "var(--muted)",
                      border: `1px solid ${isActive ? "var(--success)" : "var(--line)"}`,
                      cursor: "pointer",
                    }}
                  >
                    {saving === ch.key ? "..." : isActive ? "Activo" : "Inactivo"}
                  </button>
                ) : (
                  <span style={{ fontSize: 11, padding: "2px 8px", background: "var(--info-tint)", borderRadius: 4, color: "var(--info)" }}>
                    Próximamente
                  </span>
                )}
              </div>

              {/* Estado de integración */}
              {isAvailable && (
                <div style={{ fontSize: 12, color: integration ? "var(--success)" : "var(--warn)", marginBottom: 8 }}>
                  {integration
                    ? `Integración configurada (${integration.status})`
                    : "Sin credenciales configuradas"}
                </div>
              )}

              {/* Formulario de credenciales */}
              {ch.key === "telegram" && isAvailable && (
                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  <input
                    type="password"
                    placeholder="Bot Token (de @BotFather)"
                    value={tgToken}
                    onChange={(e) => setTgToken(e.target.value)}
                    style={INPUT_STYLE}
                  />
                  <button
                    className="btn"
                    onClick={saveTelegram}
                    disabled={saving === "telegram" || !tgToken}
                    style={{ fontSize: 12, padding: "6px 12px" }}
                  >
                    {saving === "telegram" ? "Guardando..." : "Guardar credenciales"}
                  </button>
                </div>
              )}

              {ch.key === "whatsapp" && isAvailable && (
                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  {/* Check if user has platform-provided WhatsApp */}
                  {integration?.platform_provided ? (
                    <div style={{ padding: 10, background: "var(--brand-tint)", borderRadius: 6, fontSize: 12 }}>
                      <div style={{ color: "var(--success)", fontWeight: 600, marginBottom: 4 }}>
                        Línea de WhatsApp activa
                      </div>
                      <div style={{ color: "var(--muted)", fontSize: 11 }}>
                        Línea proporcionada por la plataforma. No se muestran las credenciales por seguridad.
                      </div>
                    </div>
                  ) : waRequestStatus === "pending" ? (
                    <div style={{ padding: 10, background: "var(--warn-tint)", borderRadius: 6, fontSize: 12 }}>
                      <div style={{ color: "var(--warn)", fontWeight: 600, marginBottom: 4 }}>
                        ⏳ Solicitud pendiente
                      </div>
                      <div style={{ color: "var(--warn)", fontSize: 11 }}>
                        Tu solicitud de línea está siendo procesada por el administrador.
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Option 1: Request platform line */}
                      <div style={{ padding: 10, background: "var(--info-tint)", borderRadius: 6, fontSize: 12 }}>
                        <div style={{ color: "var(--info)", fontWeight: 600, marginBottom: 4 }}>
                          ¿No tenés credenciales de WhatsApp?
                        </div>
                        <div style={{ color: "var(--muted)", fontSize: 11, marginBottom: 8 }}>
                          Solicitá una línea proporcionada por la plataforma. Costo adicional de créditos por uso.
                        </div>
                        <button
                          className="btn"
                          onClick={requestWhatsAppLine}
                          disabled={waRequestLoading}
                          style={{ fontSize: 11, padding: "6px 12px" }}
                        >
                          {waRequestLoading ? "Enviando..." : "Solicitar línea de WhatsApp"}
                        </button>
                      </div>

                      {/* Option 2: Add own credentials */}
                      <div style={{ borderTop: "1px solid var(--line)", paddingTop: 8, marginTop: 4 }}>
                        <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 6 }}>
                          O agregá tus propias credenciales (no tenés costo de créditos extra):
                        </div>
                        <input
                          type="text"
                          placeholder="Phone Number ID (de Meta Business)"
                          value={waPhone}
                          onChange={(e) => setWaPhone(e.target.value)}
                          style={INPUT_STYLE}
                        />
                        <input
                          type="password"
                          placeholder="Access Token (de Meta Business)"
                          value={waToken}
                          onChange={(e) => setWaToken(e.target.value)}
                          style={{ ...INPUT_STYLE, marginTop: 8 }}
                        />
                        <button
                          className="btn"
                          onClick={saveWhatsApp}
                          disabled={saving === "whatsapp" || !waPhone || !waToken}
                          style={{ fontSize: 12, padding: "6px 12px", marginTop: 8 }}
                        >
                          {saving === "whatsapp" ? "Guardando..." : "Guardar credenciales"}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Webhook info */}
              {isActive && isAvailable && (
                <div style={{ marginTop: 8, padding: 10, background: "var(--surface-3)", borderRadius: 6, fontSize: 12 }}>
                  <div style={{ color: "var(--muted)", marginBottom: 6 }}>
                    <strong>Webhook URL:</strong> Configurá esta URL en {ch.key === "whatsapp" ? "Meta Business" : "@BotFather"}:
                  </div>
                  <code style={{ display: "block", padding: 8, background: "var(--surface-2)", borderRadius: 4, fontSize: 11, color: "var(--info)", wordBreak: "break-all" }}>
                    {ch.key === "whatsapp"
                      ? `${webhookBase}/api/webhooks/whatsapp?agent_id=${agentId}`
                      : `${webhookBase}/api/webhooks/telegram?agent_id=${agentId}`}
                  </code>
                  {ch.key === "telegram" && integration && (
                    <button
                      className="btn"
                      onClick={configureTelegramWebhook}
                      disabled={tgWebhookLoading}
                      style={{ marginTop: 8, fontSize: 11, padding: "4px 10px" }}
                    >
                      {tgWebhookLoading ? "Configurando..." : "Configurar webhook automáticamente"}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

