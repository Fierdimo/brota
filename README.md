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
├── saas/                   ← 🟡 App SaaS (Next.js + Supabase) — web + API
├── worker/                 ← Proceso de background (chat + render de contenido)
├── deploy.py               ← Despliegue de web/worker en un VPS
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

## Despliegue (VPS)

El SaaS corre en dos roles separados que comparten la misma Supabase (que es la cola de
trabajo y el storage): el **web** (`saas/`, Next.js — liviano) y el **worker** (`worker/` —
chat + render de contenido). El render de video (Puppeteer + ffmpeg) satura los cores ~2 min,
así que conviene desplegar el worker en **su propia VPS** para que no le robe CPU a las
páginas. Detalle del worker en [worker/README.md](worker/README.md).

`deploy.py` despliega el rol que le pases:

```bash
python3 deploy.py web       # despliega la web (saas/)
python3 deploy.py worker    # despliega el worker (worker/ + deps de saas/)
python3 deploy.py both      # ambos en un host (solo para bajo volumen — avisa)
```

Qué hace cada rol:

- **web**: `git pull` → `pnpm install` → `pnpm run build` → reinicia el servicio `brota-web`.
- **worker**: `git pull` → `pnpm install` en `saas/` **y** `worker/` (el worker reusa las deps de
  saas) → opcional Chromium → reinicia el servicio `brota-worker`.

### Primer deploy en un VPS nuevo

```bash
git clone <repo> && cd growth-plan

# Crear el .env.local del rol (mismos valores de Supabase/Moonshot en ambos VPS):
#   web    → saas/.env.local
#   worker → worker/.env.local
# con: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, MOONSHOT_API_KEY
#      (worker opcional: WORKER_CONCURRENCY)

python3 deploy.py web --setup-service                      # en la VPS-web
python3 deploy.py worker --install-browsers --setup-service  # en la VPS-worker
```

`--setup-service` genera y habilita la unit de systemd (`brota-web` / `brota-worker`) con las
rutas absolutas de node/pnpm — systemd no hereda tu PATH. Requiere root/sudo.

### Deploys siguientes

Una vez creado el servicio, cada actualización es solo:

```bash
python3 deploy.py web        # o: worker
```

### Flags

| Flag | Efecto |
|------|--------|
| `--branch NAME` | rama a checkout+pull (default: la actual) |
| `--no-pull` | no hacer `git pull` (deploy del código ya presente) |
| `--no-install` | saltear `pnpm install` |
| `--no-build` | (web) saltear `next build` |
| `--install-browsers` | (worker) instalar Chromium de Playwright/Puppeteer |
| `--setup-service` | (re)instalar la unit de systemd antes de reiniciar |
| `--no-restart` | no reiniciar el servicio (solo build/install) |
| `--user NAME` | usuario del servicio systemd (default: usuario actual) |
| `--dry-run` | imprimir los comandos (y la unit) sin ejecutar |

El script **avisa** si falta el `.env.local` del rol y si desplegás web y worker en el mismo
host (la contención de CPU que se busca evitar). Requisitos en el VPS: `git` y Node.js 22 (vía
[fnm](https://github.com/Schniz/fnm), ver `.node-version`) — `deploy.py` habilita `pnpm` solo
(corre `corepack enable` la primera vez si hace falta) — y `sudo`/root si usás `--setup-service`.

Las migraciones de Supabase se aplican a mano en el SQL Editor (no hay CLI) — ver
[saas/supabase/migrations/README.md](saas/supabase/migrations/README.md).
