#!/usr/bin/env bash
# Corre en el servidor. Lo envía .github/workflows/ci.yml junto a los archivos que lee.
# Si la versión nueva no arranca sana, vuelve sola a la anterior.
set -euo pipefail
umask 077

paquete=$(cd "$(dirname "$0")" && pwd)
imagen=$(cat "$paquete/imagen")
destino=$(cat "$paquete/destino")
contenedor=ayudaecuador-backend

mkdir -p "$destino"
cd "$destino"

# La credencial de GitHub es temporal y no queda guardada en el servidor.
DOCKER_CONFIG="$paquete/docker" docker login ghcr.io -u "$(cat "$paquete/usuario")" --password-stdin < "$paquete/token" >/dev/null 2>&1
DOCKER_CONFIG="$paquete/docker" docker pull -q "$imagen"

# Versiones viejas guardaban los datos dentro del contenedor: rescatarlos antes de reemplazarlo.
if docker inspect "$contenedor" >/dev/null 2>&1 &&
  ! grep -qx /var/lib/ayudaecuador/data <<< "$(docker inspect -f '{{range .Mounts}}{{println .Destination}}{{end}}' "$contenedor")"; then
  rescate="$destino/datos-antes-del-primer-despliegue"
  for ruta in /app/.data /app/data/uploads; do
    if docker cp "$contenedor:$ruta" "$paquete/rescate" >/dev/null 2>&1; then
      mkdir -p "$rescate"
      cp -a "$paquete/rescate" "$rescate/$(basename "$ruta")-$(date +%Y%m%d%H%M%S)"
      rm -rf "$paquete/rescate"
    fi
  done
  if [ -d "$rescate" ] && [ -n "$(find "$rescate" -type f -print -quit)" ] && [ ! -f "$rescate/.revisado" ]; then
    echo "ALTO: hay datos dentro del contenedor actual. Los copié a $rescate." >&2
    echo "No reemplacé nada. Sigue «Primer despliegue con datos» en docs/CI_CD.md." >&2
    exit 1
  fi
fi

for archivo in .env docker-compose.yml; do
  rm -f "$archivo.anterior"
  if [ -f "$archivo" ]; then cp -p "$archivo" "$archivo.anterior"; fi
done

{ grep -v '^APP_IMAGE=' "$paquete/env" || true; printf 'APP_IMAGE=%s\n' "$imagen"; } > .env.nuevo
mv .env.nuevo .env
cp "$paquete/docker-compose.yml" docker-compose.yml
[ -f Caddyfile.example ] || cp "$paquete/Caddyfile.example" Caddyfile.example

if docker compose up -d --no-build --pull never --wait --wait-timeout 120 backend; then
  echo "Listo: $imagen"
  exit 0
fi

echo "La versión nueva no arrancó." >&2
docker compose ps backend >&2 || true
if [ -f .env.anterior ] && [ -f docker-compose.yml.anterior ]; then
  cp -p .env.anterior .env
  cp -p docker-compose.yml.anterior docker-compose.yml
  if docker compose up -d --no-build --pull never --wait --wait-timeout 120 backend; then
    echo "Volví a la versión anterior." >&2
  else
    echo "URGENTE: la versión anterior tampoco arrancó. Entra al servidor." >&2
  fi
fi
exit 1
