import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/admin";
import { checkAdmin } from "@/lib/admin-auth";

// GET: Count total agents
export async function GET() {
  const admin = await checkAdmin();
  if (!admin) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { count } = await getAdmin()
    .from("agents")
    .select("id", { count: "exact", head: true });

  return NextResponse.json({ count: count || 0 });
}
