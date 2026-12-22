# 08 — Formato LANDDY .lnd 1.1 y línea de tiempo

## Correcciones aplicadas al exportar `.lnd 1.1`

- Hashes `SHA-256` completos de **64 caracteres hex** (ya no truncados a 12 caracteres, corrigiendo `LND-INT-001`).
- Identificadores de bloque `@block` sin barra diagonal `/` (ej. `@block centro-quito-cumanda`, `@block elnino-a-04`, `@block emergencia-emg-ec-2026-inamhi94`, `@block resumen-voluntariado`).
- Inclusión de `contacto_publico`, `last_confirmed_at` y `verificar: si/no` en cada bloque aplicable.

## Corte El Niño 2026 importado

- **53 registros totales** del corte `2026-12-22 09:30 UTC-5`.
- **50 registros públicos** en `/api/v1/timeline` y `/api/v1/public/offline-pack.lnd` (19 acopios/albergues, 11 necesidades, 6 organizaciones, 14 alertas/vías).
- **3 casos protegidos de Fase 2** mantenidos fuera de los feeds públicos.
- Alertas activas sembradas en `/api/v1/emergencies?only_active=true` y cierres viales en `/api/v1/infrastructure`.
