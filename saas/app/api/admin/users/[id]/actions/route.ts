import { NextResponse } from "next/server";
import { checkAdmin } from "@/lib/admin-auth";
import { grantCredits, suspendAccount, reactivateAccount } from "@/lib/admin-actions";

type Params = { params: Promise<{ id: string }> };

/**
 * Acciones del back-office sobre un usuario.
 *
 * Un solo endpoint con `action` en el body en vez de tres rutas: todas
 * comparten el mismo gate y la misma auditoría, y separarlas invitaba a que una
 * cuarta se agregara sin registrar nada.
 *
 * body: { action: "grant_credits" | "suspend" | "reactivate", reason, credits? }
 */
export async function POST(req: Request, { params }: Params) {
  const admin = await checkAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Body inválido" }, { status: 400 });

  const { action, reason, credits } = body as {
    action?: string;
    reason?: string;
    credits?: number;
  };

  // El motivo es obligatorio en todas: un audit log sin el porqué solo dice
  // que algo pasó, que es justo lo que ya se sabía.
  if (!reason?.trim()) {
    return NextResponse.json({ error: "El motivo es obligatorio" }, { status: 400 });
  }

  try {
    switch (action) {
      case "grant_credits": {
        const res = await grantCredits(admin, id, Number(credits), reason);
        return NextResponse.json({ ok: true, ...res });
      }
      case "suspend": {
        const res = await suspendAccount(admin, id, reason);
        return NextResponse.json({ ok: true, ...res });
      }
      case "reactivate": {
        await reactivateAccount(admin, id, reason);
        return NextResponse.json({ ok: true });
      }
      default:
        return NextResponse.json({ error: `Acción desconocida: ${action}` }, { status: 400 });
    }
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error ejecutando la acción" },
      { status: 400 }
    );
  }
}
