# LeadGen Agent — Despachos Contables

Agente IA vertical (el MVP del [plan de crecimiento](../README.md)). Toma una PyME, infiere sus dolores contables/fiscales, califica qué tan buen cliente sería para un despacho contable y **escribe el email en frío personalizado**.

Es el motor del producto self-serve: potencia el demo que los prospectos prueban gratis y el bot de ventas de WhatsApp. También sirve para grabar videos demo (TikTok/LinkedIn).

## Qué hace

- **Investiga + califica**: `fit_score` 0-100 y etiqueta (🔥 caliente / 🌤️ tibio / ❄️ frío).
- **Detecta dolores**: 2-4 problemas contables probables según el giro.
- **Escribe el outreach**: asunto + email en frío en español (máx. 120 palabras, un solo CTA).
- **Recomienda**: canal (email/LinkedIn/WhatsApp/llamada) y días para el seguimiento.

Salida garantizada como JSON estructurado (structured outputs de Claude), así que se integra fácil con un CRM o una hoja de cálculo.

## Stack

Node.js + Fastify + OpenAI SDK (apuntando a Moonshot AI — Kimi). Modelo `moonshot-v1-8k` por defecto. Dashboard en HTML plano.

## Uso

```bash
cd leadgen-agent
pnpm install
cp .env.example .env      # pon tu MOONSHOT_API_KEY y los datos de tu despacho
```

**Demo por terminal** (analiza 5 leads de ejemplo):

```bash
pnpm run demo
```

**Generar leads reales** (descubre con Google Places + califica):

```bash
pnpm run source -- "restaurantes" "Bogotá" 10
```

Necesita `GOOGLE_PLACES_API_KEY` en `.env`. Sin ella, el agente solo analiza
leads que le des; con ella los **descubre solo**.

**Dashboard web** (para grabar los videos demo):

```bash
pnpm start
# abre http://localhost:3000 → "Cargar 5 leads de ejemplo"
```

## API

| Método | Ruta | Body |
|--------|------|------|
| GET | `/api/config` | — |
| POST | `/api/analyze` | `{ nombre, industria?, empleados?, ciudad?, web?, notas? }` |
| POST | `/api/analyze-batch` | `{ leads: [...] }` |
| POST | `/api/source` | `{ giro, ciudad, limit? }` — descubre negocios reales |
| POST | `/api/source-and-analyze` | `{ giro, ciudad, limit? }` — descubre + califica |
| GET | `/webhook/whatsapp` | verificación de Meta |
| POST | `/webhook/whatsapp` | mensajes entrantes de WhatsApp |

## WhatsApp — Bot de ventas (Fase 4 del embudo)

Usa la **WhatsApp Cloud API oficial de Meta** (sin riesgo de baneo). Es un **bot
de ventas conversacional**: el prospecto escribe, el bot cualifica su negocio
(giro, ciudad), explica el valor y lo lleva a **probar el demo gratis** enviándole
el enlace (`DEMO_URL` → la app SaaS). Mantiene el hilo de conversación por número.

Configura `BRAND` y `DEMO_URL` en `.env` (a dónde mandas al prospecto).

**1. Crea la app en Meta** (gratis)
- Entra a https://developers.facebook.com/ → *Create App* → tipo *Business*.
- Agrega el producto **WhatsApp**. Meta te da un **número de prueba**, un
  **Phone number ID** y un **token temporal** (24h).
- Copia esos valores a tu `.env`: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`.
- Inventa un `WHATSAPP_VERIFY_TOKEN` (cualquier texto) y ponlo también en `.env`.

**2. Expón tu servidor con HTTPS** (Meta exige URL pública)
```bash
pnpm start                       # corre en localhost:3000
pnpm dlx cloudflared tunnel --url http://localhost:3000   # o: ngrok http 3000
```
Copia la URL https que te da (p.ej. `https://algo.trycloudflare.com`).

**3. Configura el webhook en Meta**
- En el panel de WhatsApp → *Configuration* → *Webhook* → *Edit*.
- **Callback URL:** `https://TU-URL/webhook/whatsapp`
- **Verify token:** el mismo `WHATSAPP_VERIFY_TOKEN` de tu `.env`.
- Suscríbete al campo **`messages`**.

**4. Pruébalo desde tu teléfono**
- En el panel, agrega tu número personal como *recipient* de prueba.
- Escríbele al número de prueba, por ejemplo: `Hola, tengo una clínica dental`.
- El bot cualifica, explica el valor y te manda el enlace del demo. 🎉

> Requiere `MOONSHOT_API_KEY` (el bot usa Kimi de Moonshot AI para conversar). El historial
> se guarda en memoria (se reinicia si reinicias el server) — suficiente para el MVP.

> El token de prueba dura 24h. Para un demo estable genera un **token permanente**
> (System User en Business Settings) o pon el número de producción.
>
> El servidor arranca aunque no configures WhatsApp; solo verás
> `📱 WhatsApp: inactivo`. Al poner las variables pasa a `ACTIVO`.

## Personalizar

- Datos de tu despacho: variables `DESPACHO_*` en `.env`.
- Tus leads reales: edita `src/leads.js` (o mándalos por la API).
- Costo: modelos más baratos como `moonshot-v1-8k` ya son económicos; para más contexto usa `moonshot-v1-32k` o `moonshot-v1-128k`.

## Siguiente paso del plan

Con esto grabas los **3 videos demo (Día 3)** y armas el **outreach de la Semana 2**. Después toca la landing y el kit de outreach.
