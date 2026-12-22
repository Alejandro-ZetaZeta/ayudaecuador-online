# 09 — Producción agnóstica con Docker (baremetal o VPS)

Si no usas Easypanel, puedes desplegar la misma pila con los archivos de la raíz:

- `Dockerfile` — imagen multi-etapa Node 22 Alpine, usuario no root `node`, empaqueta `server.ts` a `dist/server.mjs` y verifica `/api/v1/health`.
- `docker-compose.yml` — levanta `backend` (3000), `instatic` (3001) con volumen `/app/storage` y perfil opcional `proxy` con Caddy HTTPS automático.
- `Caddyfile.example` — configuración base de proxy inverso.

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
