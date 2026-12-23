# 06 — Gestor de apps y tokens Paquidermus (sin consola)

Se gestiona íntegramente desde la pestaña **Paquidermus y A2A** del panel, sin necesidad de SSH ni terminal.

## Roles y alcances por defecto

- `reader`: `read:centers`, `read:lnd`, `read:timeline`.
- `contributor`: lectura + `write:reports`, `write:extract`, `a2a:research`.
- `verifier`: lectura + `write:reports`, `verify:sources`, `a2a:research`.
- `admin`: todos los alcances del espacio asignado.

## Seguridad de credenciales

- Formato del token: `pq_aec_live_<base64url>`.
- Se muestra **una sola vez** al crear o rotar.
- El servidor guarda únicamente el hash **SHA-256** (`token_hash`) y valida con comparación en tiempo constante (`timingSafeEqual`).
- Permite **rotar** (invalida el anterior de inmediato) o **revocar** cualquier app desde la tabla.
- Registra fecha de último uso y contador de peticiones para auditar integraciones.

## Qué se conserva al reiniciar

- Las apps, sus permisos, su vencimiento y su estado se guardan en `paquidermus_apps.json`, dentro de `PERSISTENCE_DIR`. Las claves revocadas o reemplazadas siguen sin funcionar.
- El último uso y el contador se guardan como máximo una vez por minuto; al reiniciar puede perderse el último minuto.
- Si no se puede escribir en disco, crear, rotar o revocar responde **503**. El alta o la rotación quedan sin efecto. La revocación corta el acceso de inmediato, pero hay que repetirla para que se mantenga al reiniciar.
- Si restauras una copia de seguridad, revisa la lista de apps: vuelven a estar activas las que se revocaron después de esa copia.
