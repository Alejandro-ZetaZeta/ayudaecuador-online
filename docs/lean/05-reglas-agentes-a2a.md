# 05 — Reglas para agentes de investigación y protocolo A2A

Cualquier agente externo en tiempo real debe leer primero la tarjeta del agente y sus reglas:

- Agent Card: `GET /.well-known/agent.json` o `GET /api/v1/a2a/agent-card.json`
- Reglas obligatorias: `GET /api/v1/a2a/rules.json`
- Envío de reportes: `POST /api/v1/a2a/reports`

## Reglas invariantes

1. **No inventar**: nunca fabricar coordenadas, horarios, teléfonos ni cantidades. Si falta en la fuente, enviar `null` y `needs_verification: true`.
2. **Contacto operativo público**: conservar teléfonos/WhatsApp publicados intencionalmente por entidades o centros de acopio.
3. **Sin cuentas bancarias ni cédulas**: omitir cualquier número bancario o documento personal en resúmenes y feeds.
4. **Fase 2 aislada**: prohibido enviar nombres, fotos o teléfonos de desaparecidos o menores al flujo A2A público.
5. **Compuerta humana**: todo envío entra como `status: cuarentena_a2a` con hash SHA-256; un humano aprueba antes de publicar.
6. **Evidencia temporal**: incluir `source_uri` HTTPS y `published_at_utc5` (ISO-8601 `-05:00`).
