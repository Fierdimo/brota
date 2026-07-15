import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  // For admin routes, check if user is admin
  if (request.nextUrl.pathname.startsWith("/admin") && 
      request.nextUrl.pathname !== "/admin/login") {
    // The session update will handle auth
    // Admin check is done in the layout and API routes
  }

  return await updateSession(request);
}

export const config = {
  matcher: [
    // Todo excepto estáticos y el webhook de Stripe (que valida por firma).
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
