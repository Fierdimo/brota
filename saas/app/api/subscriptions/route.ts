import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSubscriptions } from "@/lib/subscriptions";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ subscriptions: [] });

  const subscriptions = await getSubscriptions(user.id);
  return NextResponse.json({ subscriptions });
}
