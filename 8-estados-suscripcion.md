# Estados de Suscripción — SaaS self-serve

> Documentación del sistema de gestión de estados de suscripción, grace periods,
> control de acceso por addon y desactivación/reactivación automática de agentes.

## Estados posibles (Stripe → DB)

| Estado Stripe | Estado DB | Acceso | Descripción |
|---------------|-----------|--------|-------------|
| `active` | `active` | ✅ | Suscripción vigente y pagada |
| `trialing` | `active` | ✅ | Período de prueba activo |
| `past_due` | `past_due` | ✅ (3 días) | Pago fallido, grace period |
| `canceled` | `canceled` | ❌ | Cancelada, sin acceso |
| `unpaid` | `inactive` | ❌ | Múltiples intentos fallidos |
| `incomplete` | `inactive` | ❌ | Checkout no completado |
| `incomplete_expired` | `inactive` | ❌ | Checkout expirado |

## Grace period (past_due)

Cuando un pago fallia (`invoice.payment_failed`):
1. Stripe cambia la suscripción a `past_due`
2. `deriveAccountFromSubscriptions()` verifica `current_period_end`
3. Si la fecha de fin es futura → el usuario **sigue teniendo acceso**
4. Se muestra banner amarillo: "Pago pendiente — acceso hasta [fecha]"
5. Si `current_period_end` pasa → acceso se pierde, agentes se desactivan

```typescript
// lib/subscriptions.ts
export function isInGracePeriod(sub) {
  return sub.status === "past_due" &&
    sub.current_period_end &&
    new Date(sub.current_period_end) > new Date();
}

export function isEffectivelyActive(sub) {
  return sub.status === "active" ||
    sub.status === "trialing" ||
    isInGracePeriod(sub);
}
```

## Webhooks de Stripe

| Evento | Acción |
|--------|--------|
| `customer.subscription.created` | Crea registro en DB, activa agentes si es upgrade |
| `customer.subscription.updated` | Actualiza estado, desactiva/reactiva agentes según transición |
| `customer.subscription.deleted` | Marca `canceled`, desactiva todos los agentes del tipo |
| `invoice.payment_failed` | Marca `past_due`, logging |
| `invoice.paid` | Logging (vuelve a `active`) |
| `customer.subscription.trial_will_end` | Logging (3 días antes de expirar trial) |

### Transiciones de agente

```
active → inactive:  cuando la suscripción pasa de active a canceled/unpaid
inactive → active:  cuando se reactiva la suscripción (nuevo pago o upgrade)
```

Las funciones `deactivateAgentsForSubscription()` y
`reactivateAgentsForSubscription()` en `lib/agents.ts` manejan estos cambios.

## Control de acceso por tipo

| Tipo de agente | Requiere |
|----------------|----------|
| `leadgen` | Plan base (starter/growth/enterprise) activo |
| `support` | Addon "soporte" activo |
| `content` | Addon "contenido" activo |
| `research` | Addon "research" activo |
| `invoice` | Addon "invoice & pay" activo |

### Creación de agentes

Al crear un agente (`POST /api/agents`), se verifica:
- Para `leadgen`: debe existir una suscripción base activa
- Para otros tipos: debe existir el addon correspondiente activo
- Se permite crear agentes inactivos (se activan al tener suscripción)

### Reactivación de agentes

Al intentar activar un agente (`POST /api/agents/[id]/toggle`):
- Se verifica que la suscripción correspondiente esté activa
- Si no hay suscripción → se rechaza con 403

## UI — Restricciones y banners

### Dashboard (`/dashboard`)

| Condición | Banner | CTA |
|-----------|--------|-----|
| `status === "past_due"` | Amarillo: "Pago pendiente" con fecha de expiración | "Actualizar pago" → Stripe Portal |
| `status === "canceled"` | Gris: "Suscripción cancelada" | "Elegir plan" → `/planes` |
| `cancel_at_period_end` | Amarillo: "Plan cancelado" con fecha | "Reactivar" → `/planes` |
| `status === "inactive"` | Azul: "Empieza automatizando" | "Ver planes" → `/planes` |

- Sin suscripción: "Crear primer agente" → "Elegir plan para empezar"

### Agentes (`/agents`)

| Elemento | Sin suscripción | Con suscripción |
|----------|----------------|-----------------|
| Botón header | "Elegir plan" | "+ Crear agente" |
| Banner | Azul: "Sin suscripción activa" | Oculto |
| Agente inactivo | Badge "Sin suscripción activa" + link | Sin badge |
| Botón "Activar" | Deshabilitado: "Requiere plan" | "Activar" |

### Crear agente (`/agents/new`)

- Fetch de suscripciones al cargar el form
- Tipos sin acceso: deshabilitados (opacity 0.5, cursor not-allowed)
- Badge 🔒 en tipo bloqueado: "Requiere plan base" o "Requiere addon: X"
- Banner azul si no hay ninguna suscripción activa
- La API también bloquea (403) como segunda línea de defensa

### Planes (`/planes`)

- Badge de estado en suscripción actual: activo (verde), past_due (amarillo), cancelando (amarillo)
- Addons past_due muestran badge "⚠️ Pago pendiente"
- En dev: `past_due` se trata como activo (`isDev` bypass)

### Dev bypass

En desarrollo (`NODE_ENV !== "production"`), `past_due` se trata como activo en:
- `lib/subscriptions.ts` → `isEffectivelyActive()`
- `app/planes/page.tsx` → `isSubActive()`
- `app/agents/page.tsx` → `isSubscriptionActive()`, `hasAnyActiveSub`
- `app/agents/new/page.tsx` → `hasAccessToType()`

Esto permite testear el flujo completo sin necesidad de pagos reales.

## Archivos relevantes

```
saas/lib/subscriptions.ts    — Lógica de grace period, control de acceso
saas/lib/account.ts          — AccountStatus, checkAccess
saas/lib/agents.ts           — deactivateAgentsForSubscription, reactivateAgentsForSubscription
saas/app/api/webhooks/stripe/route.ts — Handlers de webhooks
saas/app/api/agents/route.ts — Creación con validación de addon
saas/app/api/agents/[id]/toggle/route.ts — Toggle con verificación
saas/app/dashboard/page.tsx  — Banners de estado
saas/app/planes/page.tsx     — Badges de estado en planes
saas/app/agents/page.tsx     — Badges de inactividad
```
