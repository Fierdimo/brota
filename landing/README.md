# Landing — Brota (negocios de servicios, multi-nicho)

Página de aterrizaje para captar leads y dar credibilidad antes del outreach.
Audiencia: negocios de servicios (clínicas, despachos, inmobiliarias…).
Modelo **suscripción directa**: el lead descubre el sistema vía WhatsApp → se suscribe. Precios en USD (3 planes
mensuales). HTML estático, sin build.

## Configura antes de publicar

Abre [index.html](index.html) y edita el bloque `CONFIG` (al final, en `<script>`):

```js
const CONFIG = {
  brand: "Brota",              // nombre de marca — se actualiza en toda la página
  appUrl: "http://localhost:3000",// URL de tu app SaaS (los botones "Ver planes" apuntan aquí)
  whatsapp: "573000000000",       // tu número con código país, SIN "+" (Colombia: 57...)
  apiBase: "",                    // opcional: servidor para capturar el formulario de contacto
};
```

Modelo **self-serve**: los CTA principales ("Ver planes") llevan a tu app
SaaS (`saas/`), donde el usuario se suscribe. WhatsApp es la demo principal
como canal secundario de contacto.

> **Antes de publicar:** verifica el dominio de "Brota" (`brota.com` seguramente
> está tomado; usa una variante como `brota.ai` / `getbrota.com`). Si cambias de
> marca, solo edita `CONFIG.brand`.

- **Solo WhatsApp (más simple):** deja `apiBase: ""`. Los botones y el formulario
  llevan a tu WhatsApp con el mensaje prellenado. Cero backend.
- **Captura en servidor:** pon `apiBase` con la URL pública de tu `leadgen-agent`
  (p.ej. `https://tu-servidor.com`). El formulario hace `POST /api/lead` y los
  leads se guardan en `leads-capturados.jsonl`.

## Probar en local

```bash
# cualquiera de estos:
npx serve .          # http://localhost:3000
python3 -m http.server 8080
```

## Publicar

**Vercel:** `npx vercel` en esta carpeta (o arrastra la carpeta en vercel.com).
**Netlify:** arrastra la carpeta en app.netlify.com/drop.
**GitHub Pages:** sube el `index.html` y actívalo en Settings → Pages.

Todos te dan una URL HTTPS lista para poner en tu bio de TikTok/LinkedIn.

## Encaja con el plan

Cubre el **Día 4 (crear landing)** del roadmap. El CTA principal es tu WhatsApp,
que ya conecta con el agente. Siguiente entregable: el **kit de outreach**.
