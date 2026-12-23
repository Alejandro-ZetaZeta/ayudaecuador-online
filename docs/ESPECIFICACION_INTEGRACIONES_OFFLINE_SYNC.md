# Especificación de Integraciones, Offline Sync, Provisión de Datos y Apps Ciudadanas — ayudaecuador.online

> **Aporte abierto de [entusideas.com](https://entusideas.com)** · **Licencia:** [MIT + NO CLAUDE License (MITNC-1.0)](https://github.com/the-shop/mitnc) · **Zona horaria:** `America/Guayaquil` · **Cumplimiento:** LOPDP Ecuador (`lopdp-ec-2026.1`)

Esta especificación técnica define los contratos recomendados para que **voluntarios, equipos móviles, medios de comunicación, ONGs, universidades y entidades públicas** construyan:

1. **Suscripciones y lectores RSS 2.0** (sin cuentas ni API keys).
2. **Apps clientes Offline-First con sincronización diferida** para zonas con señal intermitente (2G/3G/rural).
3. **Sistemas de provisión e ingesta de datos**: **MCP**, **API REST (OpenAPI 3.1)**, **ODBC / BI de solo lectura** e **Importación por archivos (CSV, XLSX, GeoJSON, LANDDY `.lnd`, CAP-XML)**.
4. **Apps de reporte ciudadano con evidencia multimedia y control de roles**.
5. **Notificaciones multicanal con Apprise API** y **gestión de identidad/roles con Authentik (OIDC/SSO)**.

---

## 1. Feeds RSS 2.0 bidireccionales (abiertos, sin PII)

### 1.1 Feeds de salida listos para suscripción

Cualquier lector RSS (Feedly, FreshRSS, Miniflux, NetNewsWire, Thunderbird), automatización (n8n, Make, Zapier), bot de Telegram o canal de Slack puede suscribirse directamente:

| Feed | URL | Contenido | Público |
| :--- | :--- | :--- | :--- |
| **Flujo unificado** | `GET /api/v1/feeds/all.rss` | Emergencias validadas + verificaciones periodísticas + urgencias críticas | Sí (sin PII) |
| **Emergencias validadas** | `GET /api/v1/feeds/emergencies.rss` | Solo emergencias en estado `activa_verificada` o `en_monitoreo` con fuente HTTPS | Sí (sin PII) |
| **Verificaciones y desmentidos** | `GET /api/v1/feeds/factcheck.rss` | Veredictos publicados por periodistas (`verificado_real`, `parcialmente_cierto`, `fuera_de_contexto`, `falso_manipulado`) | Sí (sin PII) |
| **Necesidades críticas** | `GET /api/v1/feeds/needs.rss` | Centros activos con déficit en urgencia `critica` o `alta` | Sí (sin PII) |

El encabezado HTML de la aplicación incluye etiquetas `<link rel="alternate" type="application/rss+xml">` para autodescubrimiento automático.

### 1.2 Ingesta segura de nuevas fuentes RSS

- `GET /api/v1/intelligence/rss-sources` — lista las fuentes RSS monitoreadas y el resultado de su último sondeo.
- `POST /api/v1/intelligence/rss-sources` — permite a roles editoriales (`official_media`, `super_admin`) agregar nuevas fuentes HTTPS oficiales (GADs cantonales/provinciales, SNGR, Cruz Roja, IG-EPN, medios verificados).
- `DELETE /api/v1/intelligence/rss-sources/:id` — elimina una fuente personalizada (requiere rol editorial).

**Reglas de seguridad RSS**:
- HTTPS obligatorio + verificación DNS anti-SSRF antes de cada descarga (bloqueo de IPs privadas, loopback y metadata cloud).
- Límite de tiempo (`4.5s`) y redirecciones manuales (`redirect: 'manual'`).
- Sanitización estricta de XML y validación HTTPS en cada `<link>` saliente.
- El módulo **Personas y mascotas (Fase 2)** **nunca** se publica ni se ingesta en feeds RSS.

---

## 2. Arquitectura para apps clientes Offline-First / Sync

Diseñada para teléfonos Android/iOS de gama baja, PWA en campo, brigadas rurales y radios comunitarias con cortes de conectividad.

### 2.1 Modelo local en el cliente
- **Web / PWA**: `IndexedDB` (vía Dexie o `idb`) + Service Worker con caché de solo lectura para shell estático y último directorio verificado (`/api/public/centers`, `/api/v1/emergencies?only_active=true`).
- **Móvil nativo (Flutter / Kotlin / Swift / React Native)**: `SQLite` cifrado en dispositivo (SQLCipher) con dos tablas separadas:
  - `cached_reference`: centros, categorías, emergencias validadas y verificaciones (`read_only`).
  - `outbox_queue`: operaciones creadas sin señal esperando sincronización.

### 2.2 Estructura de cada elemento en `outbox_queue`

```json
{
  "idempotency_key": "0195f1b2-8c44-7c90-9f1a-6a8f12c34b01",
  "operation_type": "factcheck_report | emergency_submission | donation_status_update | field_note",
  "actor_role": "public | reporter | coordinator | official_media",
  "payload": {
    "headline": "Reporte de vía bloqueada en sector rural",
    "claim_summary": "Se observa deslizamiento parcial en el km 12.",
    "media_kind": "imagen",
    "province": "Chimborazo"
  },
  "attachment_sha256": "e3b0c44298fc1c149afbf4c8996fb924...",
  "attachment_local_ref": "file://evidence/2026-12-21_01.webp",
  "client_created_at": "2026-12-21T19:05:12-05:00",
  "sync_state": "queued | uploading | synced | needs_review | failed_retryable | rejected",
  "attempts": 0,
  "next_retry_at": null
}
```

### 2.3 Protocolo de sincronización recomendado
1. **Identificador idempotente (UUIDv7)**: cada cliente genera una clave única (`Idempotency-Key`) antes de guardar en cola. Si se reintenta por caída de red, el servidor no duplica el registro.
2. **Lectura incremental (Delta Sync)**:
   - Usar `GET /api/v1/sync/manifest.json` para descubrir endpoints activos, feeds RSS y configuración pública de integración.
   - Descargar solo registros con `updated_at > cursor_since` (almacenando el último `updated_at` recibido junto con `ETag`).
3. **Subida por prioridad (Bandwidth-Aware)**:
   - Prioridad 1: metadatos de texto y hash `SHA-256` (`< 2 KB`).
   - Prioridad 2: imágenes recomprimidas en WebP/JPEG (`max 1280px`, `<= 400 KB`, **sin metadatos EXIF/GPS exacto**).
   - Prioridad 3: documentos PDF/TXT (`<= 3 MB`).
4. **Resolución de conflictos**:
   - **Estados editoriales y de verificación** (`activa_verificada`, `falso_manipulado`, `cerrada`): **siempre gana el servidor** (*server-wins*). Un cliente offline jamás sobrescribe un veredicto ya publicado.
   - **Evidencias y notas de campo**: modelo *append-only* (se anexan como nuevas entradas con marca de tiempo y rol para auditoría).
   - **Estados logísticos de donaciones (`DON-EC-...`)**: progresión monotónica (`comprometido → en_transito → recibido → entregado`) validada en servidor.
5. **Reintentos**: *backoff* exponencial (`5s, 15s, 45s, 2m, 10m`) con *jitter* aleatorio y pausa automática cuando `navigator.onLine === false`.

---

## 3. Sistemas de provisión e ingesta de datos (MCP, API, ODBC, File Import)

### 3.1 MCP (Model Context Protocol — Streamable HTTP)
- **Descubrimiento**: `GET /api/v1/agent-playbook.json` y `GET /api/v1/openapi.json`.
- **Conector de búsqueda híbrida (Fase 1)**: `PAQUIDERMUS_BASE_URL/mcp/ayudaecuador` (solo bloques LANDDY `.lnd 1.1` sin PII).
- **Regla obligatoria**: los agentes IA vía MCP **pueden** consultar, resumir, clasificar y proponer borradores, pero **nunca** aprobar centros, validar emergencias, publicar veredictos periodísticos ni resolver reclamos de Fase 2.

### 3.2 API REST (OpenAPI 3.1)
- Todos los endpoints devuelven JSON UTF-8 con fechas ISO-8601 (`America/Guayaquil` o `Z`).
- Rutas públicas: `/api/public/centers`, `/api/v1/public/centers.geojson`, `/api/v1/public/centers.lnd`, `/api/v1/emergencies?only_active=true`, `/api/v1/factcheck`, `/api/v1/intelligence/feeds`, `/api/v1/feeds/*.rss`.
- Rutas de escritura con control de rol y `rate limiting` por IP/token.

### 3.3 ODBC / BI / SQL de solo lectura (Power BI, Excel, Metabase, LibreOffice Base, QGIS)

**Regla de seguridad crítica**: **nunca** expongas puertos de base de datos (`3306` MariaDB / `5432` PostgreSQL) directamente a internet público.

Arquitectura recomendada para organizaciones que requieren conexión ODBC:
1. **Canal privado**: túnel **WireGuard** o **SSH port-forward** hacia una réplica de solo lectura (`read_only=1`).
2. **Usuario exclusivo `bi_reader`**: permisos `SELECT` únicamente sobre **vistas públicas saneadas** (sin cédulas, RUC, correos, teléfonos personales ni tablas de Fase 2):
   - `vw_bi_centers_active`: código, nombre, provincia, cantón, estado operativo, coordenadas aproximadas, fecha de verificación.
   - `vw_bi_needs_summary`: centro, categoría, urgencia, cantidad faltante, actualizado.
   - `vw_bi_emergencies_validated`: código `EMG-EC-...`, categoría, alerta, provincias, entidad emisora, URL fuente HTTPS, fecha.
   - `vw_bi_factchecks_public`: folio `VER-NOT-...`, tipo medio, plataforma, veredicto, SHA-256, fecha publicación.
   - `vw_bi_donations_tracking`: folio `DON-EC-...`, tipo actor, categoría, estado logístico, provincia destino (sin datos personales del donante).
3. **Alternativa sin ODBC directo (recomendada para voluntarios)**:
   - Programar exportación diaria en `.csv`, `.geojson`, `.lnd` o archivo `ayudaec_readonly.sqlite` descargable por HTTPS para abrir directamente en Excel, Power BI, QGIS o DuckDB.

### 3.4 Importación por archivos (File Import: CSV, XLSX, GeoJSON, `.lnd`, CAP-XML)

Todo sistema de importación masiva debe aplicar validación previa (**dry-run** antes de persistir):

| Formato | Uso ideal | Reglas de validación |
| :--- | :--- | :--- |
| **CSV / XLSX** | Inventarios de bodegas, listas de centros, hojas de Google Sheets | Codificación UTF-8, columnas obligatorias explícitas, límite `5.000` filas por lote, resumen de errores por fila antes de confirmar. |
| **GeoJSON (RFC 7946)** | Capas cantonales, zonas de albergue, rutas habilitadas | CRS `WGS84 (EPSG:4326)`, solo `Point`/`LineString`/`Polygon`, sin propiedades PII. |
| **LANDDY (`.lnd 1.1`)** | Intercambio entre nodos de `ayudaecuador`, bibliotecas cívicas y Paquidermus | Verificación de perfil `lnd-1.1` y hash de integridad por bloque (`h:12chars`). |
| **CAP-XML 1.2** | Alertas institucionales estandarizadas | Parseo seguro sin entidades externas (`LIBXML_NONET`), fuente oficial HTTPS y mapeo a `pendiente_validacion` si no está preaprobada. |

Ejemplo de plantilla **CSV** para importación de necesidades (`needs_import.csv`):

```csv
center_slug,category,item_label,urgency,needed_qty,unit,source_note
c-guayas-norte,agua,Agua embotellada 5L,critica,120,galones,Actualización bodega 08:00
c-manabi-sur,medicina,Sales de rehidratación oral,alta,300,sobres,Solicitud brigada médica
```

---

## 4. Apps de reporte ciudadano con evidencia y matriz de roles

### 4.1 Flujo de evidencia segura
1. **Captura en dispositivo**: texto descriptivo + tipo (`url`, `imagen`, `documento`, `texto`) + provincia/cantón (evitar coordenadas exactas de domicilios privados).
2. **Saneamiento previo en cliente**:
   - Re-codificar imágenes en `<canvas>` a JPG/WebP para eliminar **metadatos EXIF** (cámara, fecha exacta, GPS residencial).
   - Solo permitir `image/jpeg`, `image/png`, `image/webp`, `application/pdf` y `text/plain` (máx. `3 MB`). Rechazar `SVG` y `HTML`.
3. **Huella de integridad**: calcular `SHA-256` del binario (o de `url_normalizada|afirmacion`) para detectar duplicados o campañas coordinadas de contenido reciclado.
4. **Ciclo de vida**: `offline_queued` → `en_revision` / `pendiente_validacion` → decisión humana (`verificado_real`, `parcialmente_cierto`, `fuera_de_contexto`, `falso_manipulado` / `activa_verificada`, `rechazada`).

### 4.2 Matriz de roles y mapeo desde Authentik (SSO/OIDC)

| Rol interno | Grupo sugerido en Authentik | Permisos clave | MFA recomendado |
| :--- | :--- | :--- | :--- |
| `public` | *(sin sesión / ciudadano)* | Leer directorio, feeds RSS, emergencias validadas, verificaciones; donar con QR; enviar reportes `en_revision`. | No |
| `reporter` | `ayudaec-reporters` | Registrar notas y recepción de lotes QR en campo; todo cambio sensible queda auditado. | Recomendado |
| `coordinator` | `ayudaec-coordinators` | Aprobar centros, actualizar estado y necesidades de cualquiera, asignar gestores y publicar avisos. | Sí |
| `center_admin` | `ayudaec-center-admins` | Estado, necesidades y donaciones de los centros que coordinación le asignó. | Sí |
| `official_media` | `ayudaec-editors` | Validar o cerrar emergencias con fuente HTTPS, agregar fuentes RSS y publicar veredictos en **Verificación**. | **Obligatorio** |
| `super_admin` | `ayudaec-super-admins` | Gobernanza global, aprobación final de centros, gestión de integraciones, Authentik y Apprise. | **Obligatorio** |

---

## 5. Integración con Apprise API (notificaciones multicanal)

Apprise API permite enviar alertas operativas hacia Telegram, Discord, Slack, correo SMTP, Matrix, SMS, ntfy o webhooks desde **un solo endpoint interno**.

> **Pendiente:** la app todavía no envía nada a Apprise. Esta sección es el diseño acordado.

- **Variables de entorno en servidor** (nunca en cliente):
  - `APPRISE_API_URL` (ej. `https://notify.ayudaecuador.online`)
  - `APPRISE_CONFIG_KEY` (clave de perfil/configuración en Apprise, opcional si se usan URLs sin estado)
  - `APPRISE_NOTIFY_TOKEN` (token Bearer / Basic Auth de gateway)
- **Eventos permitidos para enviar a Apprise**:
  - Nueva emergencia `activa_verificada` (incluye enlace al feed RSS `/api/v1/feeds/emergencies.rss`).
  - Desmentido urgente `falso_manipulado` publicado por periodista.
  - Necesidad `critica` abierta en un centro verificado.
  - Cambio de estado logístico de un lote `DON-EC-...` (sin PII).
- **Prohibición estricta**: **nunca** enviar nombres, teléfonos, fotografías ni datos de **Personas y mascotas (Fase 2)** por Apprise.

---

## 6. Integración con Authentik (gestión de personas, OIDC y roles)

La persona pulsa **Entrar con mi cuenta**, escribe su usuario y contraseña en Authentik y vuelve al panel. La app nunca ve ni guarda la contraseña.

### Activarlo

1. En Authentik, crea una aplicación con proveedor **OAuth2/OpenID**:
   - Slug: `ayudaecuador`.
   - Tipo de cliente: confidencial.
   - Redirect URI (estricta): `https://app.ayudaecuador.online/api/auth/callback`.
   - Signing Key: elige un certificado. Sin él, Authentik firma con HS256 y la app rechaza la entrada.
   - Scopes: `openid` y `profile`. El token o `userinfo` debe traer `groups`.
2. Crea los grupos de la [tabla 4.2](#42-matriz-de-roles-y-mapeo-desde-authentik-ssooidc) y agrega a cada persona al suyo. Si está en varios, vale el de más permisos.
3. Pon en el servidor, nunca en el repositorio:
   - `AUTHENTIK_ISSUER_URL` (ej. `https://auth.ayudaecuador.online/application/o/ayudaecuador/`)
   - `AUTHENTIK_CLIENT_ID`
   - `AUTHENTIK_CLIENT_SECRET`
   - `AUTHENTIK_REDIRECT_URI` (la misma del paso 1)
   - `SESSION_SECRET`, fijo: sin él, cada reinicio cierra todas las sesiones.
4. Reinicia la app.

### Cómo funciona

- **Flujo**: Authorization Code con **PKCE (`S256`)**, `state` y `nonce`.
- **Mínimo privilegio**: una cuenta sin grupo no entra al panel. La app le dice que pida acceso a administración.
- **Quitar el acceso**: la sesión dura 4 horas y el rol se lee al entrar. Si quitas a alguien de un grupo, puede seguir hasta que venza su sesión. Para cortar todas de inmediato, cambia `SESSION_SECRET` y reinicia.
- **Registro de cambios**: guarda el nombre de quien entró con su cuenta.
- **Respaldo**: las credenciales de `CURATOR_TOKENS` siguen sirviendo para programas o si Authentik falla. No dicen quién las usó.
- **Acceso ciudadano sin fricción**: consultar el directorio, leer RSS, donar y reportar rumores nunca obliga a crear cuenta en Authentik.

---

## 7. Checklist rápido para nuevos integradores

- [ ] Usar siempre **HTTPS** y nunca guardar claves en repositorios ni en JavaScript de cliente.
- [ ] Respetar `Idempotency-Key` en envíos desde clientes offline.
- [ ] Validar tipos MIME (`JPG/PNG/WebP/PDF/TXT`, máx. `3 MB`) y limpiar EXIF antes de subir fotos.
- [ ] Mantener el aislamiento total de **Fase 2 (Personas y mascotas)** respecto a RSS, ODBC, `redir.page`, `paquidermus` y Apprise.
- [ ] Conservar la atribución a **[entusideas.com](https://entusideas.com)** y la licencia **[MITNC-1.0](https://github.com/the-shop/mitnc)** en clientes derivados.
