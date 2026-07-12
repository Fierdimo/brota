import { deliverToWebhook } from "./webhook";
import { deliverToWhatsApp } from "./whatsapp";
import { deliverToTelegram } from "./telegram";

type DeliveryPayload = {
  id: string;
  user_id: string;
  nombre: string;
  industria: string | null;
  ciudad: string | null;
  web: string | null;
  telefono: string | null;
  fit_score: number;
  fit_label: string;
  opportunity_type: string | null;
  opportunity_detail: string | null;
  estimated_value: number | null;
  source: string;
};

type DeliveryConfig = {
  webhook_url?: string | null;
  webhook_active?: boolean;
  whatsapp_number?: string;
  whatsapp_active?: boolean;
  telegram_chat_id?: string | null;
  telegram_active?: boolean;
};

export async function deliverLead(
  lead: DeliveryPayload,
  config: DeliveryConfig,
): Promise<string[]> {
  const delivered: string[] = [];

  const payload: Record<string, unknown> = {
    id: lead.id,
    nombre: lead.nombre,
    industria: lead.industria,
    ciudad: lead.ciudad,
    web: lead.web,
    telefono: lead.telefono,
    fit_score: lead.fit_score,
    fit_label: lead.fit_label,
    opportunity_type: lead.opportunity_type,
    opportunity_detail: lead.opportunity_detail,
    estimated_value: lead.estimated_value,
    source: lead.source,
    url: lead.web,
    created_at: new Date().toISOString(),
  };

  if (config.webhook_url && config.webhook_active) {
    const result = await deliverToWebhook(config.webhook_url, payload);
    if (result.ok) delivered.push("webhook");
  }

  if (config.whatsapp_active && config.whatsapp_number) {
    const result = await deliverToWhatsApp(config.whatsapp_number, lead);
    if (result.ok) delivered.push("whatsapp");
  }

  if (config.telegram_active && config.telegram_chat_id) {
    const result = await deliverToTelegram(config.telegram_chat_id, lead);
    if (result.ok) delivered.push("telegram");
  }

  return delivered;
}
