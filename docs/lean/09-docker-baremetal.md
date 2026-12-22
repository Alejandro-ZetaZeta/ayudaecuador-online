# 09 — Producción agnóstica con Docker (baremetal o VPS)

Si no usas Easypanel, puedes desplegar la misma pila con los archivos de la raíz:

- `Dockerfile`: imagen multi-etapa Node 22 Alpine, usuario no root `node`, empaqueta `server.ts` a `dist/server.mjs` y verifica `/api/v1/health`. Crea `/var/lib/ayudaecuador/data` para la persistencia local.
- `docker-compose.yml`: levanta `backend` (3000) con volumen `ayudaecuador_data` en `/var/lib/ayudaecuador/data`, `instatic` (3001) con volumen `/app/storage` y perfil opcional `proxy` con Caddy HTTPS automático.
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

## Persistencia y respaldos

La app guarda donaciones, reportes ciudadanos, emergencias, vías, verificaciones, enlaces cortos, fuentes, voluntarios, gobernanza, mensajería y Fase 2 en snapshots JSON dentro de `PERSISTENCE_DIR`. En Docker Compose la ruta es `/var/lib/ayudaecuador/data` y está montada en el volumen `ayudaecuador_data`.

- No uses `docker compose down -v` en producción: borra el volumen y con él los datos.
- Respalda el volumen con regularidad, por ejemplo: `docker run --rm -v ayudaecuador_data:/data -v "$PWD":/backup alpine tar czf /backup/ayudaecuador-data-$(date +%F).tgz -C /data .`
- Define `LOPDP_HMAC_KEY`, `RECEIPT_SIGNING_KEY` y `PHASE2_CONTACT_KEY` estables antes de activar la persistencia en producción. Si faltan, los contactos cifrados y las firmas de recibos no sobreviven a un reinicio.
- El backend está pensado para una sola instancia o réplica mientras use snapshots completos. No compartas `PERSISTENCE_DIR` entre procesos.
