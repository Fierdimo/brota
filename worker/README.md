# Brota Worker

Proceso de background de Brota, **separado del web** para poder desplegarlo y escalarlo en
su propia instancia/VPS. Hace tres cosas:

1. **Turnos de chat** (`turn_jobs`): procesa los mensajes de WhatsApp/Telegram que el web encola.
2. **Render de imágenes** (`template_image`): rasteriza la tarjeta HTML a PNG (~1-2s).
3. **Render de videos** (`template_video` con HyperFrames, o HeyGen/Kling): ~1-2 min por video.

El render de video satura todos los cores; por eso NO debe correr en el mismo host que
Next (le roba CPU y las páginas se traban). Este worker es el que se lleva esa carga.

## Cómo reusa el código de `saas/`

No duplica la lógica del agente: importa `saas/lib/**` vía el alias `@/`, que
[`tsconfig.json`](./tsconfig.json) mapea a `../saas/*`. Las dependencias pesadas
(`@hyperframes/*`, `playwright`, `puppeteer`, `@supabase/*`, ...) se resuelven desde
`saas/node_modules` (Node las busca según la ubicación del archivo importado). Este paquete
solo necesita `tsx` para ejecutarse.

> Consecuencia: el worker necesita el repo completo presente (o al menos `saas/` con sus
> `node_modules` instalados). No es un artefacto 100% independiente todavía — para eso habría
> que extraer `saas/lib` a un paquete compartido (monorepo). Es el próximo paso si hace falta.

## Correr en local

Desde la raíz del repo, el web y el worker juntos:

```bash
cd saas && pnpm run dev:all      # web + worker (usa la misma saas/.env.local)
```

O solo el worker (usa `../saas/.env.local`):

```bash
cd worker && pnpm install && pnpm run dev
```

## Desplegar en su propia VPS

> Lo más simple es `python3 deploy.py worker` desde la raíz del repo (ver el
> [README raíz](../README.md#despliegue-vps)). Abajo, los pasos manuales equivalentes.

```bash
# 1. En la VPS-worker: cloná el repo
git clone <repo> && cd growth-plan

# 2. Instalá deps del app (incluye los browsers de Playwright/Puppeteer) y del worker
cd saas && pnpm install --frozen-lockfile && pnpm exec playwright install --with-deps chromium && cd ../worker && pnpm install --frozen-lockfile

# 3. Env del worker (MISMOS valores que el web — comparten la Supabase)
cat > .env.local <<EOF
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
MOONSHOT_API_KEY=...
WORKER_CONCURRENCY=5        # opcional, default 5
EOF

# 4. Corré con un process manager (pm2 / systemd)
pnpm start                   # = tsx --env-file=.env.local worker.ts
```

Ejemplo systemd (`/etc/systemd/system/brota-worker.service`):

```ini
[Service]
WorkingDirectory=/opt/growth-plan/worker
ExecStart=/usr/bin/pnpm start
Restart=always
User=brota
[Install]
WantedBy=multi-user.target
```

**En la VPS-web**: corré solo `next start` (o `pnpm run start` en `saas/`) — **no** `start:all`.

## ffmpeg / Chromium

- ffmpeg/ffprobe: no hacen falta en el sistema; `hyperframes-render.ts` apunta el motor a
  `ffmpeg-static`/`ffprobe-static` (bundled) vía `HYPERFRAMES_FFMPEG_PATH`/`_FFPROBE_PATH`.
- Chromium: Playwright y Puppeteer bajan el suyo. En Docker usá una base con los libs del
  sistema (ver [`Dockerfile`](./Dockerfile)).

## Variables de entorno

Las mismas que usa `saas/lib` en runtime: `NEXT_PUBLIC_SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `MOONSHOT_API_KEY`, y opcional `WORKER_CONCURRENCY`.
