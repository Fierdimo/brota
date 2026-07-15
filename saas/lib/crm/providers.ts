export const CRM_PROVIDERS = {
  hubspot: {
    name: "HubSpot",
    icon: "🟠",
    authUrl: "https://app.hubspot.com/oauth/authorize",
    tokenUrl: "https://api.hubapi.com/oauth/v1/token",
    scopes: ["contacts", "tickets"],
    baseUrl: "https://api.hubapi.com",
  },
  pipedrive: {
    name: "Pipedrive",
    icon: "🟢",
    authUrl: "https://oauth.pipedrive.com/oauth/authorize",
    tokenUrl: "https://oauth.pipedrive.com/oauth/token",
    scopes: ["contacts", "deals", "activities"],
    baseUrl: "https://api.pipedrive.com/v1",
  },
  salesforce: {
    name: "Salesforce",
    icon: "🔵",
    authUrl: "https://login.salesforce.com/services/oauth2/authorize",
    tokenUrl: "https://login.salesforce.com/services/oauth2/token",
    scopes: ["api", "refresh_token"],
    baseUrl: "",
  },
} as const;

export type CrmProvider = keyof typeof CRM_PROVIDERS;
