import { NextResponse } from "next/server";
import { TOKEN_PACKS } from "@/lib/plans";

// GET: List available token packs
export async function GET() {
  return NextResponse.json({ packs: TOKEN_PACKS });
}
