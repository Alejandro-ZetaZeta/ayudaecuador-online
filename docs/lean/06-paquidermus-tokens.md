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
