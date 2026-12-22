# Manual de despliegue: EmDash CMS para documentación completa

`ayudaecuador.online` mantiene **dos niveles de documentación** para no perder contexto en IA ni sacrificar detalle humano:

1. **LEAN (`docs/lean/`, estilo Nanote):** archivos cortos (<100 líneas) ideales para agentes A2A y contexto rápido.
2. **Completa (EmDash CMS / `docs/full/`):** guías extensas con ejemplos `curl`, JSON, flujos por rol, capturas y esquemas de ontología.

## ¿Por qué EmDash?
- Basado en **Astro + TypeScript** (rápido, estático/híbrido y liviano).
- **Plugins en sandbox:** ningún complemento accede a `.env`, archivos o colecciones sin permisos explícitos.
- **Servidor MCP nativo:** agentes y editores pueden consultar manuales y esquemas actualizados de forma segura.

## Nota de infraestructura (importante)
EmDash está optimizado para **Cloudflare Workers / Dynamic Workers** y también soporta ejecución Node.js/`workerd`. Si prefieres despliegue 100% sin fricción en Easypanel:
- **Opción A (Cloudflare):** despliega `emdash-cms/emdash` directamente en Cloudflare Workers apuntando `docs.ayudaecuador.online` y dejando que consuma los endpoints públicos de `app.ayudaecuador.online`.
- **Opción B (Easypanel / VPS Docker):** importa `/portable/easypanel-emdash/compose.yml` como servicio Docker Compose, monta el volumen `emdash_data` y apunta el dominio al puerto `4321`.

## Variables ENV usadas
- `EMDASH_PUBLIC_URL`: URL pública de los manuales (`https://docs.ayudaecuador.online`).
- `EMDASH_PORT`: puerto interno del servicio (`4321`).
- `EMDASH_MCP_ENABLED`: habilita el endpoint MCP de solo lectura para agentes (`true`/`false`).
- `APP_URL`: URL del backend Fase 1 para enlazar especificaciones OpenAPI y `.lnd`.

## Regla de privacidad
Nunca publiques claves secretas ni casos de personas/mascotas desaparecidas (**Fase 2**) en colecciones de EmDash.
