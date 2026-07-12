# Plan de Ingresos — SaaS self-serve (MRR)

> Decisión (2026-07-02): el producto es un **SaaS self-serve**. El usuario prueba
> gratis (demo) y **se suscribe él mismo** a un plan mensual. Sin instalación,
> sin venta manual. Ingreso = **MRR (suscripción recurrente)**.

## Por qué este modelo

- El embudo es automatizado ([7-flujo-automatizado.md](7-flujo-automatizado.md)):
  WhatsApp → demo → pago. Escala sin depender de tu tiempo en llamadas.
- Trade-off aceptado: **menos caja upfront** (no hay instalación de golpe), pero
  MRR puro, predecible y escalable. El volumen del embudo compensa.

## El modelo

- **Prueba gratis** (demo limitado por tiempo/uso, sin tarjeta) → engancha.
- **Suscripción mensual** (planes en [4-pricing.md](4-pricing.md)):
  Starter $499 · Growth $1,499 · Enterprise $3,999 (USD).
- El pago y la elección de plan ocurren **dentro del producto** (Stripe).

## Palancas de ingreso

| Palanca | Cómo la mueves |
|---------|----------------|
| **Tráfico al demo** | Contenido (TikTok/LinkedIn), bot de WhatsApp, outreach → todos apuntan a "prueba gratis". |
| **Conversión trial → pago** | Que el demo entregue valor real rápido (prospectos calificados en minutos). |
| **Plan promedio (ARPU)** | Empujar Growth como el plan "más elegido". |
| **Retención (churn bajo)** | Que el sistema siga trayendo clientes cada semana. |
| **Upgrades** | Starter → Growth cuando crecen. |

## Metas revisadas (MRR)

| Horizonte | Suscriptores de pago | MRR |
|-----------|----------------------|-----|
| 30 días | 3–5 | ~$2,000 |
| 60 días | 8–12 | ~$5,000 |
| 90 días | 15–25 | ~$10,000 |

Supuesto: mezcla con peso en Growth ($1,499). Ajusta según tu conversión real
de trial → pago (mide desde el día 1).

## La métrica que manda

**Conversión de trial a pago.** Todo lo demás (tráfico, contenido, outreach) solo
importa si el demo convierte. Prioriza que la primera experiencia en el demo sea
un "¡wow!": prospectos reales y buenos mensajes, rápido.

## Lo que sigue igual

- El producto (agente + sourcing + demo) es el corazón.
- Los 3 planes ([4-pricing.md](4-pricing.md)).
- El outreach y el contenido: ya no venden "instalación", empujan la **prueba gratis**.
