# Imagen del worker. Se buildea desde la RAÍZ del repo (necesita saas/ y worker/):
#   docker build -f worker/Dockerfile -t brota-worker .
#
# Base de Playwright: trae Chromium + los libs del sistema (fonts, nss, etc.) que también
# necesita el Chromium de Puppeteer que usa HyperFrames. El tag debe coincidir con la
# versión de `playwright` en saas/package.json.
FROM mcr.microsoft.com/playwright:v1.61.1-jammy

WORKDIR /app

RUN corepack enable

# Deps del app (saas) — de acá salen @hyperframes/*, playwright, supabase, etc. que el
# worker resuelve por ubicación de archivo. pnpm no corre scripts de terceros salvo los
# aprobados en pnpm-workspace.yaml (allowBuilds), así que no hace falta --ignore-scripts.
COPY saas/package.json saas/pnpm-lock.yaml saas/pnpm-workspace.yaml ./saas/
RUN cd saas && pnpm install --frozen-lockfile

# Deps del worker (solo tsx)
COPY worker/package.json worker/pnpm-lock.yaml ./worker/
RUN cd worker && pnpm install --frozen-lockfile

# Código
COPY saas ./saas
COPY worker ./worker

# Puppeteer (HyperFrames) baja su propio Chrome; con los libs de la base ya funciona.
RUN cd saas && pnpm exec puppeteer browsers install chrome || true

WORKDIR /app/worker
# El env se inyecta por el orquestador (docker run --env-file / secrets), no por archivo.
CMD ["pnpm", "exec", "tsx", "worker.ts"]
