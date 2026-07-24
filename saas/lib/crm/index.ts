import { getAdmin } from "@/lib/admin";
import { CRM_PROVIDERS } from "./providers";
import { decrypt } from "@/lib/crypto";

export { CRM_PROVIDERS } from "./providers";

export type CrmContact = {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  notes?: string;
  source?: string;
  tags?: string[];
};

export type CrmTicket = {
  subject?: string;
  description?: string;
  status?: string;
  priority?: string;
  contactEmail?: string;
  contactPhone?: string;
};

export type AgentCrmConfig = {
  enabled: boolean;
  provider: string; // hubspot, pipedrive
  syncLeads: boolean;
  syncTickets: boolean;
};

// Get CRM config from agent's config JSON
export async function getAgentCrmConfig(agentId: string): Promise<AgentCrmConfig | null> {
  const { data } = await getAdmin()
    .from("agents")
    .select("config")
    .eq("id", agentId)
    .single();

  if (!data?.config) return null;
  const config = data.config as Record<string, unknown>;
  const crm = config.crm as Record<string, unknown> | undefined;
  if (!crm?.enabled) return null;

  return {
    enabled: true,
    provider: (crm.provider as string) || "",
    syncLeads: crm.syncLeads !== false,
    syncTickets: crm.syncTickets !== false,
  };
}

// Update CRM config in agent
export async function updateAgentCrmConfig(agentId: string, crmConfig: AgentCrmConfig): Promise<void> {
  const { data } = await getAdmin()
    .from("agents")
    .select("config")
    .eq("id", agentId)
    .single();

  const config = (data?.config || {}) as Record<string, unknown>;
  await getAdmin()
    .from("agents")
    .update({ config: { ...config, crm: crmConfig } })
    .eq("id", agentId);
}

// Get CRM integration for a user
async function getIntegration(userId: string, provider: string) {
  const { data } = await getAdmin()
    .from("crm_integrations")
    .select("*")
    .eq("user_id", userId)
    .eq("provider", provider)
    .eq("status", "active")
    .single();

  return data;
}

// Log sync operation
async function logSync(
  userId: string,
  agentId: string | null,
  integrationId: string,
  entityType: string,
  entityId: string,
  direction: "push" | "pull",
  status: "success" | "failed",
  crmEntityId?: string,
  errorMessage?: string
) {
  await getAdmin()
    .from("crm_sync_logs")
    .insert({
      user_id: userId,
      agent_id: agentId,
      crm_integration: integrationId,
      entity_type: entityType,
      entity_id: entityId,
      direction,
      status,
      crm_entity_id: crmEntityId,
      error_message: errorMessage,
    });
}

// ── HubSpot ──────────────────────────────────────────────────

async function pushToHubSpot(integration: any, contact: CrmContact) {
  const res = await fetch("https://api.hubapi.com/crm/v3/objects/contacts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${decrypt(integration.access_token)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      properties: {
        email: contact.email,
        phone: contact.phone,
        firstname: contact.firstName,
        lastname: contact.lastName,
        company: contact.company,
        notes: contact.notes,
        lead_source: contact.source || "AI Agent",
      },
    }),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "HubSpot API error");
  return data.id;
}

async function createHubSpotTicket(integration: any, ticket: CrmTicket) {
  const res = await fetch("https://api.hubapi.com/crm/v3/objects/tickets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${decrypt(integration.access_token)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      properties: {
        subject: ticket.subject,
        content: ticket.description,
        hs_pipeline_stage: ticket.status || "new",
        hs_ticket_priority: ticket.priority || "low",
      },
    }),
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "HubSpot API error");
  return data.id;
}

// ── Pipedrive ────────────────────────────────────────────────

async function pushToPipedrive(integration: any, contact: CrmContact) {
  const res = await fetch(`https://api.pipedrive.com/v1/persons?api_token=${decrypt(integration.access_token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: [contact.firstName, contact.lastName].filter(Boolean).join(" ") || contact.email,
      email: contact.email ? [{ value: contact.email, primary: true }] : [],
      phone: contact.phone ? [{ value: contact.phone, primary: true }] : [],
      org_name: contact.company,
      notes: contact.notes,
    }),
  });

  const data = await res.json();
  if (!data.success) throw new Error(data.error || "Pipedrive API error");
  return data.data.id;
}

async function createPipedriveDeal(integration: any, contact: CrmContact) {
  const res = await fetch(`https://api.pipedrive.com/v1/deals?api_token=${decrypt(integration.access_token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: `Lead from ${contact.source || "AI Agent"}`,
      person_name: [contact.firstName, contact.lastName].filter(Boolean).join(" "),
      org_name: contact.company,
    }),
  });

  const data = await res.json();
  if (!data.success) throw new Error(data.error || "Pipedrive API error");
  return data.data.id;
}

// ── Main sync functions ──────────────────────────────────────

export async function pushContactToCrm(
  userId: string,
  provider: string,
  contact: CrmContact,
  agentId?: string
): Promise<{ success: boolean; crmId?: string; error?: string }> {
  const integration = await getIntegration(userId, provider);
  if (!integration) {
    return { success: false, error: "CRM no conectado" };
  }

  try {
    let crmId: string;

    if (provider === "hubspot") {
      crmId = await pushToHubSpot(integration, contact);
    } else if (provider === "pipedrive") {
      crmId = await pushToPipedrive(integration, contact);
    } else {
      return { success: false, error: "Provider no soportado" };
    }

    await logSync(userId, agentId || null, integration.id, "contact", contact.email || "", "push", "success", crmId);

    return { success: true, crmId };
  } catch (e) {
    const errorMsg = e instanceof Error ? e.message : "Unknown error";
    await logSync(userId, agentId || null, integration.id, "contact", contact.email || "", "push", "failed", undefined, errorMsg);
    return { success: false, error: errorMsg };
  }
}

export async function pushTicketToCrm(
  userId: string,
  provider: string,
  ticket: CrmTicket,
  agentId?: string
): Promise<{ success: boolean; crmId?: string; error?: string }> {
  const integration = await getIntegration(userId, provider);
  if (!integration) {
    return { success: false, error: "CRM no conectado" };
  }

  try {
    let crmId: string;

    if (provider === "hubspot") {
      crmId = await createHubSpotTicket(integration, ticket);
    } else if (provider === "pipedrive") {
      crmId = await createPipedriveDeal(integration, { email: ticket.contactEmail, phone: ticket.contactPhone, notes: ticket.description });
    } else {
      return { success: false, error: "Provider no soportado" };
    }

    await logSync(userId, agentId || null, integration.id, "ticket", ticket.subject || "", "push", "success", crmId);

    return { success: true, crmId };
  } catch (e) {
    const errorMsg = e instanceof Error ? e.message : "Unknown error";
    await logSync(userId, agentId || null, integration.id, "ticket", ticket.subject || "", "push", "failed", undefined, errorMsg);
    return { success: false, error: errorMsg };
  }
}
