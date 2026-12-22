#!/usr/bin/env bash
set -euo pipefail

# Lanzador portable de ayudaecuador.online para gobiernos locales, provincias o comunidades
# Funciona en red local (LAN) o sin salida estable a internet.

PORT="${PORT:-3000}"
DATA_DIR="${DATA_DIR:-./portable-data}"
mkdir -p "$DATA_DIR"

echo "============================================================"
echo "  ayudaecuador.online — Kit Portable de Emergencia (Offline)"
echo "============================================================"

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  echo "[1/2] Docker detectado. Iniciando contenedor local en puerto ${PORT}..."
  docker compose -f portable/docker-compose.portable.yml up -d
  echo "[2/2] Listo. Abre http://localhost:${PORT} (o la IP LAN de este equipo)."
  echo "      Para ver el manifiesto portable: http://localhost:${PORT}/api/v1/portable/manifest.json"
  exit 0
fi

if command -v node >/dev/null 2>&1; then
  echo "[1/3] Node.js detectado: $(node -v)"
  if [ ! -d node_modules ]; then
    echo "[2/3] Instalando dependencias locales..."
    npm ci --omit=dev 2>/dev/null || npm install --no-audit --no-fund
  fi
  if [ ! -d dist ]; then
    echo "[2/3] Compilando interfaz PWA para uso offline..."
    npm run build
  fi
  echo "[3/3] Levantando servidor local en http://0.0.0.0:${PORT}"
  export PORT
  export NODE_ENV="${NODE_ENV:-production}"
  export APP_MODE="portable-offline"
  export PERSISTENCE_DIR="${PERSISTENCE_DIR:-$DATA_DIR}"
  exec npx tsx server.ts
fi

echo "Error: instala Node.js 20+ o Docker para ejecutar el kit portable." >&2
exit 1
