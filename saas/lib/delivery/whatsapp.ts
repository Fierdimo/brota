type LeadInfo = {
  nombre: string;
  fit_score: number;
  opportunity_type?: string | null;
  opportunity_detail?: string | null;
  estimated_value?: number | null;
  telefono?: string | null;
  web?: string | null;
  source?: string | null;
};

export function formatWhatsApp(lead: LeadInfo): string {
  return [
    `🎯 *Nuevo prospecto efectivo*`,
    ``,
    `*${lead.nombre}*`,
    lead.opportunity_type ? `Oportunidad: ${lead.opportunity_detail || lead.opportunity_type}` : "",
    lead.estimated_value ? `Valor estimado: $${lead.estimated_value.toLocaleString("es-MX")} USD` : "",
    lead.telefono ? `Tel: ${lead.telefono}` : "",
    lead.web ? `Web: ${lead.web}` : "",
    ``,
    `Fit score: ${lead.fit_score}/100`,
  ].filter(Boolean).join("\n");
}

export async function deliverToWhatsApp(
  to: string,
  lead: LeadInfo,
): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneNumberId) {
    return { ok: false, error: "WhatsApp no configurado" };
  }

  const lines = formatWhatsApp(lead);

  try {
    const res = await fetch(
      `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || "v21.0"}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "text",
          text: { body: lines.slice(0, 4096) },
        }),
      },
    );
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}: ${await res.text()}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
