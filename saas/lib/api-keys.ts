import { getAdmin } from "@/lib/admin";
import type { AgentType } from "@/lib/agent-meta";

/**
 * Autenticación de la API pública por clave de agente.
 *
 * Estaba embebida en `app/api/v1/agent/route.ts`; se extrae acá porque ahora
 * hay más de un endpoint público y la verificación tiene que ser la misma
 * (incluido el chequeo de expiración y de que el agente esté activo).
 */

export type ApiKeyRow = {
  id: string;
  agent_id: string;
  user_id: string;
  name: string;
  permissions: string[];
  expires_at: string | null;
  active: boolean;
};

export type AuthedAgent = {
  id: string;
  user_id: string;
  type: AgentType;
  config: Record<string, unknown>;
  status: string;
};

export type ApiAuth = { key: ApiKeyRow; agent: AuthedAgent };

/** Extrae `api_key:api_secret` del header Authorization. */
export function parseAuthHeader(authHeader: string | null): [string, string] | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const [apiKey, apiSecret] = authHeader.slice(7).split(":");
  if (!apiKey || !apiSecret) return null;
  return [apiKey, apiSecret];
}

export async function verifyApiKey(apiKey: string, apiSecret: string): Promise<ApiAuth | null> {
  const { data: keyData } = await getAdmin()
    .from("agent_api_keys")
    .select("*")
    .eq("api_key", apiKey)
    .eq("api_secret", apiSecret)
    .eq("active", true)
    .single();

  if (!keyData) return null;
  if (keyData.expires_at && new Date(keyData.expires_at) < new Date()) return null;

  const { data: agent } = await getAdmin()
    .from("agents")
    .select("id, user_id, type, config, status")
    .eq("id", keyData.agent_id)
    .single();

  if (!agent || agent.status !== "active") return null;

  await getAdmin()
    .from("agent_api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", keyData.id);

  return { key: keyData as ApiKeyRow, agent: agent as AuthedAgent };
}

/**
 * Autentica y verifica permisos en un solo paso.
 *
 * Devuelve `{ error, status }` en vez de tirar, para que cada route lo traduzca
 * a su NextResponse sin repetir el árbol de chequeos.
 */
export async function authenticate(
  req: Request,
  required: string,
): Promise<{ auth: ApiAuth } | { error: string; status: number }> {
  const parsed = parseAuthHeader(req.headers.get("authorization"));
  if (!parsed) {
    return { error: "Falta el header Authorization. Formato: Bearer api_key:api_secret", status: 401 };
  }

  const auth = await verifyApiKey(parsed[0], parsed[1]);
  if (!auth) return { error: "Clave de API inválida o expirada", status: 401 };

  if (!auth.key.permissions?.includes(required)) {
    return {
      error: `La clave no tiene el permiso "${required}". Permisos de esta clave: ${(auth.key.permissions ?? []).join(", ") || "ninguno"}`,
      status: 403,
    };
  }

  return { auth };
}
