import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSubscription, isEffectivelyActive } from "@/lib/subscriptions";

/** LA suscripción del usuario. Devuelve null si no tiene. */
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ subscription: null, active: false });

  const subscription = await getSubscription(user.id);
  return NextResponse.json({
    subscription,
    active: !!subscription && isEffectivelyActive(subscription),
  });
}
