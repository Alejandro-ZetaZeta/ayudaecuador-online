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

# DOCKER_CONFIG cambia abajo y haría perder el contexto elegido (por ejemplo, Docker sin root).
if [ -z "${DOCKER_HOST:-}" ]; then
  DOCKER_HOST=$(docker context inspect -f '{{.Endpoints.docker.Host}}')
  export DOCKER_HOST
fi

# La credencial de GitHub es temporal y no queda guardada en el servidor.
DOCKER_CONFIG="$paquete/docker" docker login ghcr.io -u "$(cat "$paquete/usuario")" --password-stdin < "$paquete/token" >/dev/null 2>&1
DOCKER_CONFIG="$paquete/docker" docker pull -q "$imagen"

# Versiones viejas guardaban los datos dentro del contenedor: rescatarlos antes de reemplazarlo.
# Deja una copia en $paquete/rescate por si hay que devolverlos en la vuelta atrás.
ruta_de() { # VARIABLE ruta-por-defecto: dónde guarda el contenedor actual
  local ruta
  ruta=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$contenedor" | sed -n "s/^$1=//p" | tail -n 1)
  ruta=${ruta:-$2}
  case "$ruta" in /*) echo "$ruta";; *) echo "/app/$ruta";; esac
}
migrando=
declare -A ruta_en
if docker inspect "$contenedor" >/dev/null 2>&1 &&
  ! grep -qx /var/lib/ayudaecuador/data <<< "$(docker inspect -f '{{range .Mounts}}{{println .Destination}}{{end}}' "$contenedor")"; then
  migrando=1
  ruta_en[data]=$(ruta_de PERSISTENCE_DIR /app/.data)
  ruta_en[uploads]=$(ruta_de UPLOADS_DIR /app/data/uploads)
  rescate="$destino/datos-antes-del-primer-despliegue"
  mkdir -p "$paquete/rescate"
  for tipo in data uploads; do
    ruta=${ruta_en[$tipo]}
    if ! docker cp "$contenedor:$ruta" "$paquete/rescate/$tipo" >"$paquete/error" 2>&1; then
      # Que la carpeta no exista es normal; cualquier otro fallo podría perder datos.
      grep -qi 'could not find the file\|no such' "$paquete/error" && continue
      echo "ALTO: no pude copiar $ruta. No reemplacé nada." >&2
      exit 1
    fi
    if [ -n "$(find "$paquete/rescate/$tipo" -type f -print -quit)" ]; then
      mkdir -p "$rescate"
      cp -a "$paquete/rescate/$tipo" "$rescate/$tipo-$(date +%Y%m%d%H%M%S)"
    fi
  done
  if [ -n "$(find "$paquete/rescate" -type f -print -quit)" ] && [ ! -f "$rescate/.revisado" ]; then
    echo "ALTO: hay datos dentro del contenedor actual. Los copié a $rescate." >&2
    echo "No reemplacé nada. Sigue «Primer despliegue con datos» en docs/CI_CD.md." >&2
    exit 1
  fi
  rm -f "$rescate/.revisado" # vale para un solo intento
fi

# La versión anterior vuelve con su contenedor vacío: devolverle lo que tenía dentro.
devolver_datos() {
  [ -n "$migrando" ] || return 0
  local tipo ruta
  for tipo in data uploads; do
    [ -n "$(find "$paquete/rescate/$tipo" -type f -print -quit 2>/dev/null)" ] || continue
    ruta=${ruta_en[$tipo]}
    docker exec -u 0 "$contenedor" mkdir -p "$ruta" &&
      docker cp "$paquete/rescate/$tipo/." "$contenedor:$ruta" >/dev/null &&
      docker exec -u 0 "$contenedor" chown -R node:node "$ruta" || return 1
  done
  docker restart "$contenedor" >/dev/null
  docker compose up -d --no-build --pull never --wait --wait-timeout 120 backend
}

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
    if devolver_datos; then
      echo "Volví a la versión anterior." >&2
    else
      echo "URGENTE: volví a la versión anterior, pero sin sus datos. Están en $rescate." >&2
    fi
  else
    echo "URGENTE: la versión anterior tampoco arrancó. Entra al servidor." >&2
  fi
fi
exit 1
