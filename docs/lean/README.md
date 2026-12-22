# Documentación LEAN — ayudaecuador.online

Inspirada en el enfoque de [nanote](https://github.com/omarmir/nanote): archivos Markdown pequeños, planos, portables y sin base de datos. Cada archivo cubre un solo tema (~25–55 líneas) para que cualquier persona o IA pueda editarlo sin perder contexto ni contenido.

## Índice

- `01-arquitectura-backend-instatic.md` — Separación entre panel backend y home público en Instatic.
- `02-variables-env.md` — Todas las variables de entorno explicadas (sin secretos).
- `03-stack-licencias.md` — Tabla limpia del stack activo, licencias y enlaces.
- `04-easypanel-instatic.md` — Despliegue de Instatic en Easypanel y feeds que consume.
- `05-reglas-agentes-a2a.md` — Protocolo A2A y reglas para agentes de investigación en tiempo real.
- `06-paquidermus-tokens.md` — Registro de apps, roles y tokens SHA-256 sin consola.
- `07-privacidad-contactos-publicos.md` — Qué contactos son públicos y qué datos se ocultan siempre.
- `08-formato-lnd-timeline.md` — Correcciones LANDDY `.lnd 1.1` y línea de tiempo El Niño 2026.

## Regla de mantenimiento

- Si un archivo supera las 80 líneas, divídelo en dos.
- No pegues secretos, tokens reales ni datos personales.
- Fuente de verdad viva: `/api/v1/meta/stack`, `/api/v1/meta/env` y `/api/v1/a2a/rules.json`.
