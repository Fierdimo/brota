# Imagen del worker. Se buildea desde la RAÍZ del repo (necesita saas/ y worker/):
#   docker build -f worker/Dockerfile -t brota-worker .
#
# Base de Playwright: trae Chromium + los libs del sistema (fonts, nss, etc.) que también
# necesita el Chromium de Puppeteer que usa HyperFrames. El tag debe coincidir con la
# versión de `playwright` en saas/package.json.
FROM mcr.microsoft.com/playwright:v1.61.1-jammy

WORKDIR /app

# Deps del app (saas) — de acá salen @hyperframes/*, playwright, supabase, etc. que el
# worker resuelve por ubicación de archivo. --ignore-scripts evita el postinstall de Next.
COPY saas/package.json saas/package-lock.json ./saas/
RUN cd saas && npm ci

# Deps del worker (solo tsx)
COPY worker/package.json ./worker/
RUN cd worker && npm ci

# Código
COPY saas ./saas
COPY worker ./worker

# Puppeteer (HyperFrames) baja su propio Chrome; con los libs de la base ya funciona.
RUN cd saas && npx puppeteer browsers install chrome || true

WORKDIR /app/worker
# El env se inyecta por el orquestador (docker run --env-file / secrets), no por archivo.
CMD ["npx", "tsx", "worker.ts"]
