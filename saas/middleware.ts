import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * Gate del back-office.
 *
 * Antes esto era una rama vacía con un comentario diciendo que el chequeo lo
 * hacían el layout y cada ruta de API. Eso dependía de que toda ruta nueva se
 * acordara de llamar a `checkAdmin()` — y con el back-office escribiendo datos
 * de otros usuarios, olvidarse una vez expone la cuenta ajena. Acá el default
 * pasa a ser "denegado".
 *
 * No reemplaza a `checkAdmin()` en cada ruta: es una segunda capa. El
 * middleware corre en el edge y sobre la request, así que sirve de red, no de
 * autorización fina.
 */

async function isAdmin(request: NextRequest): Promise<boolean> {
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: () => {},
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;

  // Con RLS, la policy "admin self" deja que cada admin lea SU propia fila.
  // Si no es admin, la consulta devuelve vacío y el gate cierra.
  const { data } = await supabase.from("admins").select("id").eq("id", user.id).maybeSingle();
  return !!data;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isAdminPage = pathname.startsWith("/admin") && pathname !== "/admin/login";
  const isAdminApi = pathname.startsWith("/api/admin");

  if (isAdminPage || isAdminApi) {
    if (!(await isAdmin(request))) {
      // La API responde 403; la página redirige al login del back-office, que
      // es lo que espera alguien que pegó una URL sin sesión.
      return isAdminApi
        ? NextResponse.json({ error: "No autorizado" }, { status: 403 })
        : NextResponse.redirect(new URL("/admin/login", request.url));
    }
  }

  return await updateSession(request);
}

export const config = {
  matcher: [
    // Todo excepto estáticos y el webhook de Stripe (que valida por firma).
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
