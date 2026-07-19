import { getAdmin } from "@/lib/admin";

export type AccountStatus = "inactive" | "active" | "canceled" | "past_due";

export type Account = {
  id: string;
  email: string | null;
  status: AccountStatus;
  agents_limit: number;
  stripe_customer_id: string | null;
  created_at: string;
};

export async function getAccount(userId: string): Promise<Account | null> {
  const { data } = await getAdmin()
    .from("accounts")
    .select("*")
    .eq("id", userId)
    .single();
  return (data as Account) ?? null;
}

/**
 * `checkAccess`, `incrementUsage` y `getPlanLimit` vivían acá para gatear la
 * extracción de leads contra `accounts.usage_count/usage_limit`. Ese era el
 * único consumidor: existían porque LeadGen venía con un plan base en vez de
 * tener su propia suscripción.
 *
 * Con una suscripción por agente, el único gate es el saldo de créditos
 * (`getCreditBalance` / `deductCredits` en lib/subscriptions.ts). Las columnas
 * quedan en la tabla hasta que se confirme que nada las lee; ver la migración
 * 029.
 */

export async function updateAccount(
  userId: string,
  fields: Partial<Account>,
): Promise<void> {
  await getAdmin().from("accounts").update(fields).eq("id", userId);
}

export async function updateAccountByCustomer(
  customerId: string,
  fields: Partial<Account>,
): Promise<void> {
  await getAdmin().from("accounts").update(fields).eq("stripe_customer_id", customerId);
}
