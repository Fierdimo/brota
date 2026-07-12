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

export function formatTelegram(lead: LeadInfo): string {
  const lines = [
    `🎯 *Nuevo prospecto efectivo*`,
    ``,
    `*${lead.nombre}*`,
  ];
  if (lead.opportunity_type) {
    lines.push(`Oportunidad: ${lead.opportunity_detail || lead.opportunity_type}`);
  }
  if (lead.estimated_value) {
    lines.push(`Valor estimado: $${lead.estimated_value.toLocaleString("es-MX")} USD`);
  }
  if (lead.telefono) lines.push(`Tel: ${lead.telefono}`);
  if (lead.web) lines.push(`Web: ${lead.web}`);
  lines.push(``, `Fit score: ${lead.fit_score}/100`);
  return lines.join("\n");
}

export async function deliverToTelegram(
  chatId: string,
  lead: LeadInfo,
): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return { ok: false, error: "Telegram no configurado" };
  }

  const text = formatTelegram(lead);

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: text.slice(0, 4096),
          parse_mode: "Markdown",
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
