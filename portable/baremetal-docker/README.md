# Despliegue en baremetal con Docker (sin Easypanel)

Cualquier servidor Linux con Docker Engine y Compose puede levantar exactamente la misma arquitectura que en Easypanel:

## Pasos

1. Copia `.env.example` a `.env` y genera las claves propias:
   ```bash
   cp .env.example .env
   openssl rand -hex 32 # úsalo en LOPDP_HMAC_KEY y RECEIPT_SIGNING_KEY
   ```
2. Levanta backend + Instatic:
   ```bash
   docker compose up -d --build
   ```
3. (Opcional) Si quieres HTTPS automático con Caddy en tu propio dominio, edita `Caddyfile.example` con tus dominios y ejecuta:
   ```bash
   docker compose --profile proxy up -d --build
   ```
4. Verifica salud:
   ```bash
   curl http://127.0.0.1:3000/api/v1/health
   ```

## Notas

- Sin telemetría de terceros.
- Sin servicios pagos obligatorios.
- OCR local opcional: puedes agregar un contenedor abierto de Tesseract si necesitas leer flyers automáticamente en el servidor.
