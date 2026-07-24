#!/usr/bin/env python3
"""
Despliegue de Brota en un VPS. El mismo repo corre en dos roles (en VPS distintas o, para
bajo volumen, en una sola): el WEB (Next.js, liviano) y el WORKER (chat + render, CPU-heavy).
Qué se despliega depende del parámetro.

Uso:
    python3 deploy.py web            # despliega solo la web (saas/)
    python3 deploy.py worker         # despliega solo el worker (worker/ + deps de saas/)
    python3 deploy.py both           # ambos en el mismo host (solo para bajo volumen)

Flags útiles:
    --branch main            rama a desplegar (default: la actual)
    --no-pull                no hacer git pull (deploy del código ya presente)
    --no-install             saltear pnpm install
    --no-build               (web) saltear next build
    --install-browsers       (worker) instalar Chromium de Playwright/Puppeteer.
                             SOLO hace falta con el agente de Contenido encendido
                             (CONTENT_AGENT_ENABLED=true): render de video/imagen.
                             Con Contenido apagado NO lo pases — son ~540 MB de
                             navegador que no se usan.
    --setup-service          (re)instalar la unit de systemd antes de reiniciar
    --no-restart             no reiniciar el servicio (solo build/install)
    --user NAME              usuario del servicio systemd (default: usuario actual)
    --dry-run                imprimir los comandos sin ejecutarlos

Requisitos en el VPS: git, Node.js + pnpm (vía Corepack), y (si usás --setup-service) permisos para escribir
en /etc/systemd/system y correr systemctl (sudo). El env NO lo maneja este script: cada rol
lee su propio archivo (saas/.env.local para la web, worker/.env.local para el worker), con
los mismos valores de Supabase/Moonshot en ambos.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent

# Nombres de los servicios systemd por rol.
SERVICES = {"web": "brota-web", "worker": "brota-worker"}


def log(msg: str) -> None:
    print(f"\033[1;36m[deploy]\033[0m {msg}", flush=True)


def warn(msg: str) -> None:
    print(f"\033[1;33m[deploy] AVISO:\033[0m {msg}", flush=True)


def die(msg: str) -> None:
    print(f"\033[1;31m[deploy] ERROR:\033[0m {msg}", file=sys.stderr, flush=True)
    sys.exit(1)


def sh(cmd: list[str], cwd: Path | None = None, *, dry: bool = False) -> None:
    """Corre un comando, mostrándolo. Aborta el deploy si falla."""
    where = f" (cwd={cwd})" if cwd else ""
    log(f"$ {' '.join(cmd)}{where}")
    if dry:
        return
    result = subprocess.run(cmd, cwd=str(cwd) if cwd else None)
    if result.returncode != 0:
        die(f"el comando falló con código {result.returncode}: {' '.join(cmd)}")


def tool(name: str) -> str:
    """Ruta absoluta a un binario (pnpm/node/git/systemctl). Necesaria para las units."""
    path = shutil.which(name)
    if not path:
        die(f"no se encontró '{name}' en el PATH. Instalalo en el VPS antes de desplegar.")
    return path  # type: ignore[return-value]


def check_env_file(role: str) -> None:
    env = REPO / ("saas/.env.local" if role == "web" else "worker/.env.local")
    if not env.exists():
        warn(f"no existe {env}. El rol '{role}' no va a arrancar sin él "
             f"(Supabase/Moonshot). Crealo antes de reiniciar el servicio.")


def ensure_pnpm(dry: bool) -> None:
    """Corepack viene con Node por defecto; si pnpm no está habilitado, lo activa (idempotente)
    en vez de obligar a un paso manual en cada VPS nueva."""
    if shutil.which("pnpm"):
        return
    corepack = shutil.which("corepack")
    if not corepack:
        die("no se encontró 'pnpm' ni 'corepack' en el PATH. Instalá Node.js (Corepack viene "
            "incluido desde Node 16.9) antes de desplegar.")
    log("pnpm no está habilitado en esta VPS; corriendo 'corepack enable' (una sola vez)...")
    sh([corepack, "enable"], dry=dry)
    if dry or shutil.which("pnpm"):
        return
    die("'corepack enable' no dejó 'pnpm' en el PATH. Si Node está instalado a nivel de "
        "sistema puede necesitar permisos: corré 'sudo corepack enable' a mano y reintentá.")


def git_pull(branch: str | None, dry: bool) -> None:
    if branch:
        sh([tool("git"), "checkout", branch], cwd=REPO, dry=dry)
    sh([tool("git"), "pull", "--ff-only"], cwd=REPO, dry=dry)


# ── Roles ──────────────────────────────────────────────────────

def deploy_web(args: argparse.Namespace) -> None:
    log("== Desplegando WEB (saas/) ==")
    check_env_file("web")
    ensure_pnpm(args.dry_run)
    saas = REPO / "saas"
    pnpm = tool("pnpm")
    if not args.no_install:
        sh([pnpm, "install", "--frozen-lockfile"], cwd=saas, dry=args.dry_run)
    if not args.no_build:
        sh([pnpm, "run", "build"], cwd=saas, dry=args.dry_run)
    finish_service("web", saas, [pnpm, "run", "start"], args)


def deploy_worker(args: argparse.Namespace) -> None:
    log("== Desplegando WORKER (worker/ + deps de saas/) ==")
    check_env_file("worker")
    ensure_pnpm(args.dry_run)
    saas = REPO / "saas"
    worker = REPO / "worker"
    pnpm = tool("pnpm")
    if not args.no_install:
        # El worker reusa el código y las deps pesadas de saas (se resuelven desde
        # saas/node_modules), así que hay que instalar AMBOS.
        sh([pnpm, "install", "--frozen-lockfile"], cwd=saas, dry=args.dry_run)
        sh([pnpm, "install", "--frozen-lockfile"], cwd=worker, dry=args.dry_run)
    if args.install_browsers:
        # Chromium para Playwright (imagen) y Puppeteer (video/HyperFrames). --with-deps
        # instala libs del sistema y puede pedir sudo.
        #
        # Solo lo usa el agente de Contenido. Con CONTENT_AGENT_ENABLED apagado, el
        # worker ni levanta esos polls (ver worker.ts), así que estos ~540 MB de
        # navegador quedarían instalados para nada: no pases --install-browsers.
        # Los paquetes npm (playwright, gsap) sí quedan en dependencies porque el
        # código los importa aunque no se ejecuten; son ~23 MB y sacarlos rompe el
        # build. El peso real es el navegador, y ese es opt-in.
        sh([pnpm, "exec", "playwright", "install", "--with-deps", "chromium"], cwd=saas, dry=args.dry_run)
        sh([pnpm, "exec", "puppeteer", "browsers", "install", "chrome"], cwd=saas, dry=args.dry_run)
    finish_service("worker", worker, [pnpm, "run", "start"], args)


# ── systemd ────────────────────────────────────────────────────

def finish_service(role: str, workdir: Path, exec_cmd: list[str], args: argparse.Namespace) -> None:
    name = SERVICES[role]
    if args.setup_service:
        write_service(name, workdir, exec_cmd, args)
    if args.no_restart:
        log(f"--no-restart: no reinicio {name}. Reiniciá a mano cuando quieras.")
        return
    if not shutil.which("systemctl"):
        warn(f"no hay systemctl; no puedo reiniciar {name}. "
             f"Arrancá el proceso a mano: (cd {workdir}) {' '.join(exec_cmd)}")
        return
    sudo = ["sudo"] if os.geteuid() != 0 else []
    sh(sudo + [tool("systemctl"), "restart", name], dry=args.dry_run)
    sh(sudo + [tool("systemctl"), "--no-pager", "status", name, "--lines", "0"], dry=args.dry_run)


def write_service(name: str, workdir: Path, exec_cmd: list[str], args: argparse.Namespace) -> None:
    """Escribe/actualiza la unit de systemd y la habilita. Idempotente."""
    user = args.user or os.environ.get("SUDO_USER") or os.environ.get("USER") or "root"
    node_dir = str(Path(tool("node")).parent)  # para que systemd encuentre node/pnpm
    unit = f"""[Unit]
Description=Brota {name.replace('brota-', '')}
After=network.target

[Service]
Type=simple
User={user}
WorkingDirectory={workdir}
Environment=NODE_ENV=production
Environment=PATH={node_dir}:/usr/local/bin:/usr/bin:/bin
ExecStart={' '.join(exec_cmd)}
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
"""
    dest = Path("/etc/systemd/system") / f"{name}.service"
    log(f"Escribiendo unit {dest}")
    if args.dry_run:
        print(unit)
        return
    sudo = ["sudo"] if os.geteuid() != 0 else []
    # Escribir con tee para respetar sudo si hace falta.
    proc = subprocess.run(sudo + ["tee", str(dest)], input=unit, text=True, stdout=subprocess.DEVNULL)
    if proc.returncode != 0:
        die(f"no se pudo escribir {dest} (¿permisos? corré con sudo o como root)")
    sh(sudo + [tool("systemctl"), "daemon-reload"], dry=args.dry_run)
    sh(sudo + [tool("systemctl"), "enable", name], dry=args.dry_run)


# ── Entry point ────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(description="Despliegue de Brota (web / worker) en un VPS.")
    parser.add_argument("role", choices=["web", "worker", "both"], help="qué desplegar")
    parser.add_argument("--branch", default=None, help="rama a checkout+pull (default: la actual)")
    parser.add_argument("--no-pull", action="store_true", help="no hacer git pull")
    parser.add_argument("--no-install", action="store_true", help="saltear pnpm install")
    parser.add_argument("--no-build", action="store_true", help="(web) saltear next build")
    parser.add_argument("--install-browsers", action="store_true", help="(worker) instalar Chromium")
    parser.add_argument("--setup-service", action="store_true", help="(re)instalar la unit de systemd")
    parser.add_argument("--no-restart", action="store_true", help="no reiniciar el servicio")
    parser.add_argument("--user", default=None, help="usuario del servicio systemd")
    parser.add_argument("--dry-run", action="store_true", help="imprimir comandos sin ejecutar")
    args = parser.parse_args()

    if not (REPO / "saas").is_dir():
        die(f"no encuentro saas/ en {REPO}. Corré el script desde el repo clonado.")

    if not args.no_pull:
        git_pull(args.branch, args.dry_run)
    else:
        log("--no-pull: uso el código ya presente.")

    roles = ["web", "worker"] if args.role == "both" else [args.role]
    if args.role == "both":
        warn("desplegando web y worker en el MISMO host: el render de video le va a robar "
             "CPU a las páginas. Ok solo para bajo volumen; a escala, separá en dos VPS.")
    for role in roles:
        (deploy_web if role == "web" else deploy_worker)(args)

    log("Deploy terminado.")


if __name__ == "__main__":
    main()
