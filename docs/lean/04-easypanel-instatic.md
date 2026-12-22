# 04 — Despliegue de Instatic en Easypanel

El archivo listo para copiar está en `/portable/easypanel-instatic/compose.yml`.

## Imagen y recursos

- Imagen: `ghcr.io/corebunch/instatic:latest`
- Puerto interno: `3001`
- Volumen persistente: `/app/storage`
- Healthcheck HTTP incluido sobre `http://127.0.0.1:3001/`

## Nota operativa importante

Este entorno de desarrollo no tiene acceso a tu servidor privado de Easypanel ni puede iniciar sesión en él. Copia `compose.yml` en un servicio **Compose** de Easypanel, asigna el dominio raíz y apunta los enlaces de consulta hacia la API pública de este backend.

## Endpoints que alimentan el home

- `/api/public/centers` (centros verificados + contacto operativo público)
- `/api/v1/timeline` (eventos cronológicos UTC-5)
- `/api/v1/emergencies?only_active=true` (alertas oficiales)
- `/api/v1/infrastructure` (vías cerradas y puentes afectados)
- `/api/v1/public/offline-pack.lnd` (paquete verificable SHA-256)
