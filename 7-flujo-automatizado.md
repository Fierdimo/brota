# Flujo Automatizado — SaaS self-serve

> Decisión (2026-07-02): el producto es un **SaaS self-serve** con demo gratis
> limitado. Modelo: **solo suscripción** (sin instalación). Pagos: **Stripe** (USD).

## El embudo

```
1. Prospecto escribe por WhatsApp
        ↓
2. Bot de ventas (IA) responde: cualifica y envía un enlace de acceso al demo
        ↓
3. Demo microSaaS: el usuario prueba el sistema básico, por tiempo limitado
        ↓
4. Desde el demo: paga, elige su plan mensual y desbloquea el sistema completo
```

## Componentes

### 1. Bot de ventas (WhatsApp)
- Conversacional con Claude. El prospecto escribe primero → se abre la ventana de
  24h de Meta → el bot responde libre (sin plantillas).
- Cualifica (giro, ciudad, tamaño), resuelve dudas, y **entrega un enlace mágico**
  de acceso al demo. Reintenta/segueix si no entra.
- Evoluciona el `leadgen-agent/src/whatsapp.js` actual (hoy analiza; debe vender).

### 2. Demo microSaaS
- Login sin fricción: enlace mágico o código enviado por WhatsApp.
- **Acceso limitado**: por tiempo (ej. 7 días) y/o uso (ej. 10 búsquedas).
- Versión recortada del sistema real: buscar leads (Places) + calificar + generar
  mensajes + dashboard. Con tope y marca "demo".
- Reutiliza el dashboard + sourcing + agente que YA existen.

### 3. Pago + suscripción (self-serve)
- Botón "Activar sistema completo" → elige plan (Starter/Growth/Enterprise) →
  Stripe Checkout → webhook desbloquea beneficios.
- Portal de cliente de Stripe para gestionar/cancelar la suscripción.

### 4. Backend (nuevo)
- Base de datos de usuarios y estado (trial activo / expira / plan / activo).
- Límites por plan. Webhooks de Stripe → actualizan estado.
- **Estados de suscripción**: active, trialing, past_due (grace period 3 días),
  canceled, unpaid, incomplete_expired. Ver `8-estados-suscripcion.md`.
- **Control de acceso**: agentes desactivan/reactivan automáticamente al cambiar
  el estado de la suscripción. Addons requieren suscripción independiente.

## Stack propuesto

| Pieza | Recomendación | Por qué |
|-------|---------------|---------|
| App SaaS | **Next.js** (App Router) | Front + API + auth + billing en uno. Está en tu stack. |
| Auth + DB | **Supabase** (Postgres + magic link) | Acelera muchísimo auth y base de datos para un solo dev. |
| Pagos | **Stripe** (Checkout + Billing Portal + webhooks) | Suscripciones en USD. Requiere entidad compatible (Atlas/USA). |
| Núcleo IA | Reutiliza `agent.js` + `sourcing.js` | Son módulos ES simples; se importan en Next.js. |
| WhatsApp | Cloud API (ya integrado) | Solo hay que hacer el bot conversacional de ventas. |

## Fases de construcción

1. ✅ **Fundación SaaS**: Next.js + Supabase (auth magic link + tabla de usuarios) +
   demo con login.
2. ✅ **Trial y límites**: acceso por tiempo/uso + estado de cuenta + gating.
3. ✅ **Pagos Stripe**: Checkout de suscripción, planes, webhooks, desbloqueo, portal.
4. ✅ **Bot de ventas WhatsApp**: conversacional (`leadgen-agent/src/sales-agent.js`
   + `whatsapp.js`), cualifica y entrega el enlace al demo (`DEMO_URL`).
5. ✅ **Estados de suscripción**: grace period, desactivación automática de agentes,
   control de acceso por addon, UI de estados. Ver `8-estados-suscripcion.md`.
6. **Realinear** landing/pricing/outreach a "prueba gratis → suscríbete".
   (Landing, 4-pricing y 6-plan hechos; falta terminar el outreach.)

## Pendientes / riesgos

- **Stripe + Colombia**: requiere entidad en USA (Stripe Atlas/LLC) o país
  soportado. Confirmar antes de la Fase 3. Plan B: Merchant-of-Record.
- **Realineación de documentos**: landing, `4-pricing.md`, `6-plan-ingresos.md` y
  outreach hoy dicen "instalación + mensualidad" → cambiar a self-serve.
- **Cash**: self-serve = MRR puro (menos caja upfront). El volumen del embudo
  automatizado compensa.
