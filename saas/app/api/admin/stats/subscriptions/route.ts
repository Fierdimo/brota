import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { checkAdmin } from "@/lib/admin-auth";

// GET: Count active subscriptions
export async function GET() {
  const admin = await checkAdmin();
  if (!admin) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { count } = await getAdmin()
    .from("subscriptions")
    .select("id", { count: "exact", head: true })
    .in("status", ["active", "trialing"]);

  return NextResponse.json({ count: count || 0 });
}
