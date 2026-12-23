# Kit Portable de Emergencia — ayudaecuador.online

Este paquete permite que cualquier **GAD municipal, prefectura, junta parroquial, universidad o brigada comunitaria** levante una instancia local de **ayudaecuador.online** en minutos, incluso sin acceso estable a internet.

## Qué incluye
- **Aplicación PWA Offline-First:** una vez abierta desde un navegador en la red local (LAN), el mapa, el directorio verificado, los reportes de infraestructura y el escáner/confirmación QR funcionan sin conexión y se sincronizan automáticamente al recuperar red.
- **Cero dependencias externas obligatorias:** no requiere Gemini, Google Maps ni acortadores externos para operar registro de entidades, reportes críticos, auditoría SHA-256, mensajería interna ni confirmación de entregas QR.
- **Privacidad LOPDP desde el diseño:** teléfonos y contactos privados nunca se exponen en listados públicos; los respaldos documentales se sellan con huella SHA-256 local.

## Arranque rápido

### Opción A — Docker (recomendado para municipios/GAD)
```bash
docker compose -f portable/docker-compose.portable.yml up -d
```
Abre `http://localhost:3000` (o `http://<IP-LAN-DEL-SERVIDOR>:3000` desde celulares y tabletas en campo).

### Opción B — Sin Docker (Node.js 20+)
```bash
bash portable/start-portable.sh
```

## Variables opcionales (`.env`)
- `PORT=3000` — puerto local.
- `PUBLIC_BASE_URL=http://<IP-LAN>:3000` — URL usada para generar etiquetas QR locales.
- `REDIR_API_KEY` — opcional, para acortar enlaces QR cuando exista salida a internet (`redir.page`).
- `PAQUIDERMUS_BASE_URL` / `PAQUIDERMUS_API_KEY` — opcional, para indexación `.lnd` en instancia propia.
- `VITE_GOOGLE_MAPS_API_KEY` — opcional, para cartografía Google Maps en línea.
- `PERSISTENCE_DIR`: directorio de snapshots JSON de la instancia. En Docker ya se usa `/data` (volumen `ayudaec_local_data`); con `start-portable.sh` se usa `portable-data/` salvo que definas otra ruta. Respalda ese directorio: ahí viven donaciones, reportes, voluntarios, entidades y mensajes.
- `PERSISTENCE_DISABLED=1`: opcional, desactiva la persistencia y deja los datos solo en memoria.
- Define `LOPDP_HMAC_KEY`, `RECEIPT_SIGNING_KEY` y `PHASE2_CONTACT_KEY` estables si vas a conservar contactos cifrados, recibos y Fase 2 entre reinicios.

## Rutas útiles en operación local
- Salud del nodo: `/api/health`
- Manifiesto portable: `/api/v1/portable/manifest.json`
- Paquete `.lnd` offline: `/api/v1/public/offline-pack.lnd`
- Verificación de auditoría SHA-256: `/api/v1/audit/verify`
- Especificación OpenAPI 3.1: `/api/v1/openapi.json`

Licencia: **MITNC-1.0** (`https://github.com/the-shop/mitnc`). Aporte abierto de la comunidad y [entusideas.com](https://entusideas.com).
