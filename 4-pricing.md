# Pricing

> Precios en **USD**. La fuente de verdad es `PLAN` y `TOKEN_PACKS` en
> `saas/lib/plans.ts`; esto es el resumen comercial.

## Modelo: un plan, consumo medido

El usuario se suscribe desde el panel, sin instalación ni venta manual (ver
[7-flujo-automatizado.md](7-flujo-automatizado.md)). La suscripción da acceso a
**todo**; lo que se mide es cuánto consume.

| | Precio | Créditos/mes |
|---|---|---|
| **Brota** | $199/mes *(provisorio)* | 200.000 |

Incluye:
- Agentes **ilimitados**, de los tres tipos (LeadGen, Soporte, Contenido)
- Una sola bolsa de créditos compartida por todos
- Base de conocimiento del negocio, compartida por todos los agentes

### Recargas de créditos

Cuando el cupo mensual no alcanza. Son **pago único** y no vencen al cerrar el mes.

| Pack | Precio | Por crédito |
|------|--------|-------------|
| 10.000 | $10 | $0.0010 |
| 50.000 | $40 | $0.0008 *(20% off)* |
| 100.000 | $70 | $0.0007 *(30% off)* |

El pack de 10k define el valor del crédito: **1 crédito = 0,1¢**. De ahí sale
`CENTS_PER_CREDIT` en `lib/runtime.ts`, que cobra las pruebas del agente a costo.
Cambiar ese pack desalinea ese cálculo.

### Qué consume créditos

El acceso no se cobra por tipo de agente; el **consumo** sí varía por actividad
(`CREDIT_COSTS` en `lib/subscriptions.ts`):

| Operación | Créditos |
|-----------|----------|
| Respuesta simple del LLM | 100 |
| Análisis o reporte | 500 |
| Búsqueda web + LLM | 200 |
| Envío por WhatsApp | 50 |
| Envío por Telegram | 10 |
| Publicación en redes | 25 |

Los videos con proveedor externo (avatar, clip generativo) se cotizan aparte
según duración, y se muestra el estimado antes de confirmar.

## Por qué un solo plan

Hubo dos modelos antes y los dos fallaban igual:

1. **Planes base + addons** (Starter/Growth/Enterprise): el plan traía LeadGen y
   el resto se compraba suelto. La división no le importaba a nadie más que a la
   facturación.
2. **Una suscripción por tipo de agente**: cada una con su propia bolsa. Si te
   sobraban créditos en Contenido no los podías usar en Soporte, y crear un
   agente exigía contratar ese tipo.

Los dos partían la misma bolsa en compartimentos que el cliente no pedía. Un plan
único con consumo medido cobra por lo que se usa sin obligar a adivinar de
antemano qué agente se va a necesitar.

## Builds a la medida (empresas grandes)

- Web app / sistema completo con agentes integrados: $5,000 - $20,000
- API de automatización: $2,000 - $8,000
- Consultoría (por hora): $150 - $300/h

## Estrategia de Precios

### Cómo crece la cuenta
El upgrade natural ya no es cambiar de plan: es **recargar créditos**. Un cliente
que usa más agentes consume más y recarga más seguido, sin tener que renegociar
nada ni migrar de tier.

### Descuentos Estratégicos
- Pago anual: 2 meses gratis (16.6% off)
- Startup (< 10 empleados): 30% off primeros 3 meses
- Referido: $500 off para el que refiere

## Lo Que NO Hacer

- No competir por precio más bajo
- No prometer cantidades fijas de leads/resultados — se vende capacidad de trabajo
- No agregar planes por tipo de agente: ya se probó dos veces y el problema
  siempre fue el mismo
