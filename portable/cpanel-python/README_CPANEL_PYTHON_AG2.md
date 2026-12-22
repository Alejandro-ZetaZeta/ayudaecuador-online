# Guía rápida: cPanel Python WSGI + Worker AG2 opcional (Easypanel)

## Veredicto de arquitectura

- **En cPanel compartido (2 GB RAM / 30 Entry Processes)**: usa únicamente `passenger_wsgi.py` + `app.py` (stdlib pura). Sirve como puente ligero para triage por reglas, redacción LOPDP (oculta teléfonos, cuentas bancarias y cédulas/RUC) y reenvío firmado de casos críticos.
- **NO instales AG2 (`ag2` / `autogen`) dentro de cPanel WSGI**: los bucles multi-agente y llamadas LLM síncronas consumen mucha memoria y pueden agotar los 30 procesos concurrentes de Apache/Passenger durante un pico de emergencia.
- **En VPS con Easypanel**: despliega `ag2_triage_worker.py` como contenedor aislado (`uvicorn ag2_triage_worker:app --port 8080`) con herramientas MCP **de solo lectura**, respetando la cuota `/api/v1/ai/budget` y manteniendo **Fase 2 (Personas y mascotas)** totalmente aislada.

## Cómo llenar el formulario de cPanel ("Setup Python App")

| Campo de cPanel | Valor recomendado |
|---|---|
| **Python version** | `3.11` o superior (necesario para compatibilidad futura con AG2 v1.0+) |
| **Application root** | `ayuda_python_bridge` (sube aquí `passenger_wsgi.py`, `app.py`, `requirements-cpanel.txt`) |
| **Application URL** | `py.ayudaecuador.online` (o subruta `/py`) |
| **Application startup file** | `passenger_wsgi.py` |
| **Application Entry point** | `application` |
| **Environment variables** | `AYUDA_CORE_API_URL`, `BRIDGE_API_TOKEN`, y opcionalmente `AG2_WORKER_URL` + `AG2_WORKER_HMAC_SECRET` |

## Pruebas rápidas

```bash
curl https://py.ayudaecuador.online/health
curl -X POST https://py.ayudaecuador.online/rules/triage \
  -H "Content-Type: application/json" \
  -d '{"text":"Urgente: niños con fiebre y vía cerrada en San Agustín, llamar 0991234567"}'
```

## Límites de seguridad obligatorios

1. Ningún agente AG2 ni endpoint Python aprueba centros, valida emergencias ni publica veredictos sin revisión humana.
2. Nunca almacenes tokens de MCP externos (como `ingot-ui`) ni claves de LLM en código fuente o repositorios Git.
3. Fase 2 (`Personas y mascotas`) queda bloqueada en `/rules/triage` y `/ag2/enqueue`.
