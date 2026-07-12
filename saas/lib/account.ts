import { getAdmin } from "@/lib/admin";

export type Plan = "none" | "starter" | "growth" | "enterprise";

export type Account = {
  id: string;
  email: string | null;
  plan: Plan;
  status: "inactive" | "active" | "canceled";
  usage_count: number;
  usage_limit: number;
  agents_limit: number;
  stripe_customer_id: string | null;
  created_at: string;
};

const PLAN_LIMITS: Record<Plan, number> = {
  none: 0,
  starter: 1000,
  growth: 5000,
  enterprise: 999999,
};

export function getPlanLimit(plan: Plan): number {
  return PLAN_LIMITS[plan] || 0;
}

export async function getAccount(userId: string): Promise<Account | null> {
  const { data } = await getAdmin()
    .from("accounts")
    .select("*")
    .eq("id", userId)
    .single();
  return (data as Account) ?? null;
}

export type AccessCheck = {
  allowed: boolean;
  reason?: "no_account" | "no_plan" | "limit_reached" | "inactive";
  account: Account | null;
};

export async function checkAccess(userId: string): Promise<AccessCheck> {
  const account = await getAccount(userId);
  if (!account) return { allowed: false, reason: "no_account", account: null };
  if (account.plan === "none" || account.status !== "active")
    return { allowed: false, reason: "no_plan", account };
  if (account.usage_count >= getPlanLimit(account.plan))
    return { allowed: false, reason: "limit_reached", account };

  return { allowed: true, account };
}

export async function incrementUsage(userId: string): Promise<void> {
  await getAdmin().rpc("increment_usage", { uid: userId });
}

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
