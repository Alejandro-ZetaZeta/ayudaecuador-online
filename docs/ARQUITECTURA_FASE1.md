# Arquitectura y Diseño Técnico — ayudaecuador.online (Fase 1 + IA + Medios por Capas + Paquidermus MCP / `.lnd`)

> **Este documento describe la versión PHP de `cpanel_deploy/`, que no es la que está en línea.** La app en línea usa Node.js y guarda los datos en archivos JSON, sin MariaDB, Redis ni APCu. Lo que corre hoy está en el [README](../README.md) y en la [guía de colaboradores](DOCUMENTACION_COLABORADORES.md#4-arquitectura-del-proyecto-desarrolladores).

## 1. Infraestructura Real del Servidor y Uso Óptimo

El hosting cPanel dispone de **PHP 8.4, Apache 2.4, MariaDB 10.6, APCu, Redis, Memcached y Perl**:

- **Caché Híbrida L1/L2 (APCu + Redis / Memcached):**
  - **L1 (APCu en memoria PHP):** Lecturas ultrarrápidas (<1 ms) para `/api/public/centers`, `/api/v1/public/centers.geojson`, `/api/v1/public/centers.lnd` y `/api/public/locations`.
  - **L2 (Redis compartido entre procesos Apache/Entry Processes):** Invalidación atómica por clave de versión (`centers:cache_version`), *Rate Limiting* distribuido (`INCR` + `EXPIRE`), locks ligeros para evitar duplicados al consultar RSS y cola rápida para `webhook_deliveries`.
  - **Memcached:** Disponible como respaldo alternativo en `Cache.php` para fragmentos públicos.
  - **Cron / PHP CLI:** Tareas programadas (`bin/dispatch_webhooks.php` y `bin/poll_rss_feeds.php`) con lock en Redis para no consumir los 30 Entry Processes.

## 2. Arquitectura y Árbol de Carpetas

```text
/home/<usuario_cpanel>/
├── ayuda_app/                          # PRIVADO: fuera de public_html
│   ├── bin/
│   │   ├── dispatch_webhooks.php       # Cron 1 min: entrega webhooks HMAC-SHA256
│   │   └── poll_rss_feeds.php          # Cron 5 min: ingesta RSS segura (anti-SSRF + LIBXML_NONET)
│   ├── config/
│   │   ├── app.php                     # America/Guayaquil, límites y entorno
│   │   ├── database.php                # PDO MariaDB 10.6 UTF8MB4
│   │   ├── cache.php                   # Configuración APCu + Redis + Memcached
│   │   └── security.php                # Argon2id, cookies, CSP, CSRF, sodium secretbox, anti-SSRF
│   ├── database/
│   │   ├── schema.sql                  # DDL MariaDB 10.6 (15 tablas + triggers inmutables)
│   │   └── seeds_ecuador.sql           # Provincias y cantones de Ecuador
│   ├── src/
│   │   ├── Core/                       # Router, Request, Response, Database, Cache (APCu/Redis/Memcached),
│   │   │                               # SessionHandler, Csrf, RateLimiter, AuditLogger, UrlGuard (anti-SSRF)
│   │   ├── Auth/                       # AuthService, RbacMiddleware (roles + capas media_tier),
│   │   │                               # ApiTokenMiddleware, AuthController
│   │   ├── AI/                         # GeminiClient, EntityTriageService, NeedsExtractorService,
│   │   │                               # CitizenMatcherService, ReportClassifierService, AiController
│   │   ├── Media/                      # OfficialMediaController, CitizenReportController, RssPollerService
│   │   ├── Integrations/               # ApiClientController, WebhookDispatcher, WebhookController,
│   │   │                               # BulkSyncController, OpenApiController,
│   │   │                               # LndExporter (formato .lnd LANDDY), PaquidermusMcpClient (puente HTTP MCP)
│   │   ├── Centers/                    # CenterRepository, PublicCenterController, RegistrationController,
│   │   │                               # CenterAdminController, SuperAdminController
│   │   ├── Needs/                      # NeedRepository, NeedController
│   │   ├── Updates/                    # MediaSanitizer (finfo + GD/Imagick sin EXIF), UpdateController
│   │   └── Views/                      # layouts/, public/, backoffice/
│   ├── storage/
│   │   ├── private_docs/
│   │   └── logs/
│   └── .env
│
└── public_html/
    ├── .htaccess
    ├── index.php
    ├── assets/
    └── uploads/updates/
```

## 3. Control de Medios Oficiales por Capas y Reportes Ciudadanos / RSS

1. **`super_admin`**: Crea usuarios `official_media`, asigna capa (`nacional`, `provincial`, `cantonal`) y jurisdicción (`scope_province_id` / `scope_canton_id`).
2. **Capa `nacional`**: Organismos nacionales (ECU 911, SNGR, Cruz Roja, prensa nacional acreditada). Publican boletines nacionales, feeds RSS oficiales y moderan reportes de todo el país.
3. **Capa `provincial` / `cantonal`**: GADs, radios y medios locales acotados en servidor a su provincia/cantón.
4. **Reportes Ciudadanos + Links RSS (`POST /api/public/citizen-reports`)**: Entran siempre en `pending_review`, pasan por `UrlGuard` anti-SSRF y clasificación IA antes de revisión humana.

## 4. Integración Externa con Paquidermus Index (MCP) y Formato `.lnd` (LANDDY)

- **Arquitectura Desacoplada (Cero impacto en cPanel):** El servidor **Paquidermus Index** ([github.com/vikingux/paquidermus-index](https://github.com/vikingux/paquidermus-index)) corre externamente como servicio **MCP / HTTP** (`memoria-server`) fuera del cPanel, preservando los 2 GB de RAM y 30 Entry Processes del hosting compartido.
- **Exportador Nativo `.lnd` ([github.com/vikingux/lnd-format](https://github.com/vikingux/lnd-format)):**
  - `GET /api/v1/public/centers.lnd` y `GET /api/v1/public/bulletins.lnd`: Serializan centros verificados (`verification_status = 'verified'`), sus necesidades vigentes y boletines oficiales en bloques LANDDY `.lnd` con hash verificable por bloque (`@center <slug> · h:<hash>`), aplicando *Memory Defense* (cero PII de representantes ni documentos privados).
  - Paquidermus Index ingesta estos bloques `.lnd` (vía polling ligero o disparado por webhook `center.verified` / `need.updated`), habilitando búsqueda híbrida RRF de 4 vías (FTS5 BM25 + vectores + grafo + tiempo) y citas verificables (`ok` / `stale` / `missing`) para cualquier agente IA conectado por MCP.
- **Puente Opcional `PaquidermusMcpClient.php`:** Si `PAQUIDERMUS_MCP_URL` está configurado en `.env` (validado contra SSRF + Bearer token), el buscador IA ciudadano y el panel de verificación consultan citas verificables externas, con degradación automática a MariaDB/Gemini si el MCP externo no responde.
