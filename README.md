# Growth Plan — Fullstack + AI Agents

## Estructura

```
growth-plan/
├── README.md              ← Este archivo (visión general)
├── 1-productos.md          ← Qué vender: servicios y productos
├── 2-canales.md            ← Cómo promocionarse
├── 3-clientes.md           ← Cómo conseguir los primeros 10 clientes
├── 4-pricing.md            ← Precios, paquetes y upsells
├── 5-roadmap-30-dias.md    ← Plan de acción día a día
├── templates/              ← Plantillas base
│   ├── cold-email.md
│   ├── proposal.md
│   └── discovery-call.md
├── 7-flujo-automatizado.md ← Embudo SaaS self-serve (WhatsApp → demo → pago)
├── leadgen-agent/          ← 🟢 MVP: agente IA + sourcing + dashboard + WhatsApp
├── saas/                   ← 🟡 App SaaS (Next.js + Supabase) — Fase 1 en curso
├── landing/                ← 🟢 Landing page (desplegable a Vercel/Netlify)
└── outreach/               ← 🟢 Kit de outreach (leads, mensajes, discovery)
```

## Ejecución (en marcha)

Nicho elegido: **despachos contables**. Primer agente: **LeadGen Agent**.

1. **[leadgen-agent/](leadgen-agent/)** — agente funcional que investiga PyMEs,
   califica el fit y escribe el outreach. CLI, dashboard web e integración con
   WhatsApp (Cloud API oficial).
2. **[landing/](landing/)** — página para captar leads y dar credibilidad.
3. **[outreach/](outreach/)** — sourcing, mini-CRM, mensajes y guión de discovery
   para conseguir los primeros clientes.

## Stack (Fullstack + IA)

- **Frontend**: React Native / Expo / Next.js
- **Backend**: Node.js, Express/Fastify
- **IA**: Agentes personalizados, LLMs, automatización
- **Diferenciador**: Agentes verticales que resuelven problemas específicos de principio a fin

## Objetivo

Conseguir los primeros **10 clientes de pago** en 90 días, con un ticket promedio de $1,000-$5,000 USD/mes.
