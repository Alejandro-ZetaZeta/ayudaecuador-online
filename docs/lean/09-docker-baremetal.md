# 09 — Producción agnóstica con Docker (baremetal o VPS)

Si no usas Easypanel, puedes desplegar la misma pila con los archivos de la raíz:

- `Dockerfile` — imagen multi-etapa Node 22 Alpine, usuario no root `node`, empaqueta `server.ts` a `dist/server.mjs` y verifica `/api/v1/health`.
- `docker-compose.yml` — levanta `backend` (3000), `instatic` (3001) con volumen `/app/storage` y perfil opcional `proxy` con Caddy HTTPS automático.
- `Caddyfile.example` — configuración base de proxy inverso.

## Comprobar la imagen local

- La imagen usa `bun.lock` al instalar dependencias y ejecuta Node en producción. Copia el servidor a `/app/server.mjs`, junto al directorio público `/app/dist`.
- Ejecuta `sh tests/docker-smoke.sh` desde la raíz para construir y probar un contenedor sin publicar puertos. Comprueba la portada, el JavaScript, el manifiesto, la API y los documentos. El contenedor se elimina al terminar.
- Docker y Compose comprueban tanto la portada como la API.
- Para conservar las instantáneas al reemplazar el contenedor, monta un volumen en `PERSISTENCE_DIR` o, si la variable está vacía, en `/app/.data`. El usuario `node` debe tener permiso de escritura. La construcción excluye las instantáneas locales.

## Arranque mínimo

```bash
cp .env.example .env
docker compose up -d --build
```

Con proxy TLS automático:

```bash
docker compose --profile proxy up -d --build
```

## Salud y datos abiertos

- `GET /api/v1/health` (usado por `HEALTHCHECK` de Docker).
- `GET /api/v1/public/centers.lnd` y `/api/v1/public/offline-pack.lnd` (perfil `lnd-1.1`, hashes SHA-256 completos de 64 hex, IDs sin `/`).
- Sin telemetría de terceros ni datos de ejemplo.
