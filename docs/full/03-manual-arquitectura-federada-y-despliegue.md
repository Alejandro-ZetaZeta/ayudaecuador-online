---
title: Arquitectura federada COE/OCHA y despliegue (Easypanel / Docker / cPanel)
collection: docs
updated_at: 2026-12-22
phase2_safe: true
---

# Arquitectura federada y despliegue completo

`ayudaecuador.online` está diseñado bajo condiciones reales de emergencia: señal intermitente, dispositivos de gama baja, hosting compartido cPanel con límites estrictos (PHP 8.4, MariaDB 10.6, 2 GB RAM, 30 Entry Processes) y necesidad de trazabilidad auditable sin perder privacidad.

## Topología de 4 capas

1. **Edge Extremo (Móvil PWA, Offline, Radio/LoRa `AE1|`):**
   - Cola local idempotente en el navegador/móvil.
   - Tokens delegables `ucan1.` firmados con Ed25519 (inspirados en `storacha/ucanto`).
   - Tramas compactas SMS/LoRa `AE1|...` (~67 bytes) con ACK y protección contra replay.
2. **Subnodos Auxiliares Semi-Offline (cPanel PHP 8.4 / MariaDB 10.6 + Python WSGI):**
   - Esquema y controlador listo en `/portable/cpanel-laravel/`.
   - Sincronización delta por lotes con reloj lógico híbrido (HLC) y rechazo de desfase >15 min.
   - Nunca sobrescriben silenciosamente un cierre de custodia ni una revocación.
3. **Nodo MAIN (`app.ayudaecuador.online` — Express + React + Ontología + IA):**
   - Autoridad de verificación, RBAC (6 roles), revocación CRL y auditoría inmutable.
   - Registro dinámico de ontología y grafo de dependencias.
   - Proxy seguro server-side hacia Gemini, `auto-ontology-mcp`, `Atlas` y `redir.page`.
4. **Capa Pública, Semántica y Documentación:**
   - **Instatic (`:3001`):** home estático ultrarrápido que consume API abierta Fase 1.
   - **EmDash CMS (`:4321`):** manuales completos con ejemplos y servidor MCP nativo.
   - **Paquidermus Index:** índice semántico externo para agentes A2A y clientes autorizados.

## Firewall Fase 2 (aislamiento estricto)

Las personas y mascotas desaparecidas (**Fase 2**) **jamás** fluyen hacia:
- RSS / JSON Feed / GeoJSON / CSV públicos
- Paquetes `.lnd` públicos
- `redir.page` (bloqueado HTTP 403)
- `auto-ontology-mcp` ni `Atlas`
- `Instatic` ni `EmDash CMS`
- `GEMINI_API_KEY` prompts de reportes públicos

## Despliegue rápido en VPS / Baremetal (solo Docker)

```bash
cp .env.example .env
# Rellena LOPDP_HMAC_KEY y RECEIPT_SIGNING_KEY (openssl rand -hex 32)
docker compose up -d --build
# Con HTTPS automático vía Caddy:
docker compose --profile proxy up -d --build
```
