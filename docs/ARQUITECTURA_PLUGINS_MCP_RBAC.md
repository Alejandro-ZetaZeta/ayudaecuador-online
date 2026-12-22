# Arquitectura Modular, Sistema de Plugins, MCP, RBAC y Python WSGI / AG2

> Proyecto: **ayudaecuador.online** · Licencia: **MITNC-1.0** · Aporte abierto con atribución discreta a `entusideas.com`.
> Este documento define el núcleo extensible para que la comunidad pueda aportar módulos como **plugins tipo WordPress** sin romper la estabilidad operativa, la privacidad LOPDP ni la separación estricta de la Fase 2.

---

## 1. Arquitectura Core por Capas (6 capas resilientes)

| Capa | Responsabilidad | Implementación principal | Degradación si falla la red |
|---|---|---|---|
| **1. Identidad y RBAC** | 8 roles operativos, verificación documental previa, revocación inmediata | `src/data/tacticalCatalog.ts`, `server/governanceStore.ts`, `Authentik` opcional | Sesión/permisos verificados en caché local de solo lectura |
| **2. Datos y Offline-First** | Esquema portable SQLite / MariaDB 10.6, colas locales con `Idempotency-Key`, `.lnd` | `server/aiBudgetGate.ts` (`/api/v1/portable/schema.sql`), Workbox PWA | Opera con datos cacheados y cola diferida local |
| **3. Operativa y Triage** | Reglas deterministas primero, cuota horaria de IA (30% reservado para críticos) | `server/aiBudgetGate.ts`, `portable/cpanel-python/app.py` | Escala a reglas locales y cola humana sin bloquearse |
| **4. Geoespacial** | Mapa principal interactivo, 83 centros (53 MTDH + 21 Asamblea + 9 base), GeoJSON RFC 7946 | `src/data/officialMtdhCenters.ts`, `src/data/officialAsambleaCenters.ts` | Lista tabulada y exportación GeoJSON descargable |
| **5. Comunicación y Antifraude** | Cero teléfonos/WhatsApp públicos, cuarentena de fuentes no verificadas, redacción LOPDP | `server/sourcesStore.ts`, `server/messagingStore.ts`, `server/auditChain.ts` | Enlaces en cuarentena permanecen redactados y bloqueados |
| **6. Última Milla y QR** | Motor interno `/r/:code` + Code128-B + `redir.page` opcional, cierre con evidencia | `server/shortLinksStore.ts`, `src/components/QrDeliveryScanner.tsx` | Verificación local por código o código de barras sin internet |

---

## 2. Sistema de Extensiones y Plugins (modelo modular tipo WordPress)

Para crecer con aportes de la comunidad sin inflar el núcleo, toda extensión declara un manifiesto en `src/extensions/registry.ts` (o se expone vía `GET /api/v1/architecture/plugins.json`).

### 2.1 Tipos de extensión (`ExtensionKind`)
- `rss_adapter` — Adaptadores de boletines oficiales, medios o puentes FreshRSS / RSSHub.
- `gis_layer` — Capas cantonales GeoJSON (vías cerradas, inundaciones, albergues municipales).
- `widget` — Tarjetas o paneles configurables en la vista principal.
- `webhook_connector` — Conectores firmados HMAC hacia Apprise, n8n, Slack, Telegram o ERP.
- `offline_sync` — Adaptadores de sincronización diferida, SQLite/ODBC o importación masiva.
- `a11y_pack` — Diccionarios comunitarios (Kichwa, Shuar, inglés) y temas de alto contraste.
- `ai_worker` — Procesadores opcionales de triage/clasificación externos (ej. AG2 en VPS).
- `ui_theme` — Sistemas visuales/tokens opcionales (ej. tokens MIT de `Loopo`).

### 2.2 Hooks del ciclo de vida (`PLUGIN_HOOKS`)

| Hook | Cuándo se dispara | Qué puede hacer un plugin | Prohibición dura |
|---|---|---|---|
| `onInit` | Arranque de app / registro del módulo | Registrar metadatos, rutas de lectura o vistas | No bloquear el arranque si falta una clave externa |
| `onSourceIngest` | Al recibir un enlace, RSS o afiche ciudadano | Etiquetar, redactar PII, calcular hash SHA-256 | Nunca saltar estado de cuarentena ni aprobar solo |
| `onTriageEvaluate` | Al evaluar una consulta o reporte urgente | Clasificar severidad, sugerir fuentes oficiales | Respetar cuota `/api/v1/ai/budget`; solo asesorar |
| `onDonationTransition` | Cambio de estado de un lote `DON-EC` | Emitir alerta Apprise/webhook firmado HMAC | No modificar estados sin actor + motivo auditado |
| `onQrScan` | Escaneo de `/r/:code` o Code128-B | Contabilizar telemetría anónima o mostrar alertas `410` | No guardar IP cruda ni rastrear Fase 2 |
| `onExportLnd` | Generación de feed `.lnd` / GeoJSON / SQL | Añadir columnas públicas verificadas sin PII | Bloquear cualquier dato personal (LOPDP) |

### 2.3 Contrato mínimo de un plugin comunitario

```ts
import { registerExtension } from './src/extensions/registry';

registerExtension({
  id: 'mi-plugin-gad-ejemplo',
  name: 'Adaptador de Albergues Cantón Ejemplo',
  version: '1.0.0',
  kind: 'gis_layer',
  status: 'community_slot',
  author: 'Equipo Comunitario',
  license: 'MITNC-1.0',
  description: 'Expone albergues verificados en GeoJSON RFC 7946 sin PII.',
  entry_hint: 'src/extensions/mi-plugin-gad/index.ts',
  hooks: ['onInit', 'onExportLnd'],
  scopes: ['read:centers', 'read:sources_tier1'],
  phase2_allowed: false,
  security_requirements: ['Solo HTTPS', 'Validación DNS anti-SSRF', 'Sin datos personales (LOPDP)'],
});
```

---

## 3. Matriz RBAC Completa (8 roles reales del núcleo)

| Rol (`TacticalRoleId`) | Nivel de acceso | Permite lectura pública | Reporta / envía a cuarentena | Verifica fuentes / emergencias / fact-check | Gestiona centros / donaciones | Acceso a PII cifrada | Aislamiento Fase 2 |
|---|---|---|---|---|---|---|---|
| `public` | Ciudadano / Donante | Sí (0 PII) | Sí (`pending_review`) | No | Solo consulta QR propio | No | Solo lectura saneada |
| `reporter` | Voluntario / Reportero | Sí | Sí (evidencia SHA-256) | No | No | No | Solo reporte saneado |
| `center_admin` | Gestor de Centro verificado | Sí | Sí | No | Sí (solo su centro) | Mínima operativa | No |
| `coordinator` | Coordinador territorial | Sí | Sí | Revisión operativa y fuentes | Sí (asignación) | Según rol | No |
| `official_media` | Periodista / Medio verificado | Sí | Sí | Sí (veredictos y emergencias) | No | No | Moderación con gate humano |
| `super_admin` | Super Administrador | Sí | Sí | Sí + revocación inmediata | Sí + aprobación entidades | Con auditoría HMAC | Moderación con gate humano |
| `partner_api` | Sistema / ERP / ODBC / Webhook | Sí (rate-limit) | Ingesta firmada | No | Solo webhooks asignados | No | **Bloqueado** |
| `ai_copilot` | Copiloto / Worker AG2 / MCP | Solo lectura Tier 1+ | Solo borradores | **Nunca** (human gate) | **Nunca** | **Nunca** | **Bloqueado** |

> **Regla invariable**: Ningún plugin, MCP externo ni agente AG2 puede escalar privilegios, publicar un veredicto periodístico, aprobar un centro de acopio ni acceder a `/api/v2/reunification/*`.

---

## 4. Integración Python WSGI en cPanel vs. AG2 Multi-Agente en VPS (Easypanel)

### 4.1 Diagnóstico honesto de infraestructura
- **cPanel compartido** (`2 GB RAM`, `30 Entry Processes`, Passenger WSGI síncrono): excelente para ejecutar un **bridge Python ligero de stdlib pura** (`portable/cpanel-python/passenger_wsgi.py` + `app.py`, <25 MB RAM). **No** se recomienda instalar `ag2`/`autogen` ni correr bucles LLM síncronos dentro de cPanel WSGI porque pueden agotar procesos concurrentes y causar errores `503/508`.
- **VPS con Easypanel**: entorno ideal para el worker opcional **AG2** (`portable/cpanel-python/ag2_triage_worker.py`), ejecutado en contenedor separado con HTTPS + firma HMAC, **MCPToolkit de solo lectura** y verificación previa contra `/api/v1/ai/budget`.
- **Compatibilidad AG2**:
  - **AG2 v1.0+** (`pip install "ag2[openai]"`, requiere **Python ≥ 3.11**): framework moderno orientado a protocolos con soporte nativo para MCP (`MCPToolkit`).
  - **AG2 Classic** (`pip install "autogen[openai]"` desde `ag2ai/ag2-classic`): fallback si un colaborador aporta código legado con `ConversableAgent` y `GroupChat`.

### 4.2 Mapeo exacto del formulario Python en cPanel

| Campo en cPanel | Valor |
|---|---|
| `Python version` | `3.11` o superior |
| `Application root` | `ayuda_python_bridge` |
| `Application URL` | `py.ayudaecuador.online` (o `/py`) |
| `Application startup file` | `passenger_wsgi.py` |
| `Application Entry point` | `application` |
| `Environment variables` | `AYUDA_CORE_API_URL`, `BRIDGE_API_TOKEN`, opcionalmente `AG2_WORKER_URL`, `AG2_WORKER_HMAC_SECRET` |

---

## 5. Ecosistema MCP y Recursos Externos Evaluados

| Recurso | Propósito | Licencia / Costo | Decisión técnica para `ayudaecuador.online` |
|---|---|---|---|
| **Core MCP (`ayudaecuador.online`)** | `/api/v1/agent-playbook.json`, `/api/v1/openapi.json`, `/api/v1/sync/manifest.json` | MITNC-1.0 | **Activo**. Fuente primaria de herramientas MCP de solo lectura. |
| **AG2 (`ag2ai/ag2`)** | Orquestación multi-agente de triage opcional con `MCPToolkit` | Open source (Apache 2.0) | **Opcional en VPS Easypanel**. Solo asesoría en casos críticos; cero auto-aprobaciones. |
| **Ingot UI MCP (`mcp.ingotui.com`)** | Templates de dashboard y sistema **Loopo** (warm analytics, light/dark) | **Loopo es MIT**; otros sistemas son Pro | **Referencia / Opcional**. No consumir llamadas MCP innecesarias (cuota diaria de 50). Guardar cualquier token **solo en `.env` local**, nunca en Git/código. |
| **Deft MCP (`usedeft.dev/mcp`)** | Directorio MCP de guías `SKILL.md` de diseño/UI para agentes | Variable por autor de cada skill | **Opcional en tiempo de desarrollo**. No es dependencia en producción. |
| **Open AI Index (`felixjiashengfu.github.io/open-ai-index`)** | Catálogo semanal actualizado vía GitHub Actions de plataformas/modelos IA | Repositorio abierto (verificar fuente) | **Referencia documental**. Útil para elegir modelos económicos de triage. |
| **FreeSVGIcons (`freesvgicons.org`)** | Agregador masivo de íconos vectoriales SVG | Variable por paquete/autor | **Uso selectivo**. Verificar licencia por pack y **nunca** aceptar SVG subidos por usuarios en runtime (riesgo XSS). |
| **Easypanel Templates** | `FreshRSS/RSSHub`, `Apprise API`, `Authentik`, `Paquidermus Index`, worker `AG2` | Open source (self-hosted) | **Recomendado en VPS**. Permite crecer modularmente sin cargar cPanel compartido. |

---

## 6. Reglas de Higiene de Secretos y Seguridad

1. **Cero tokens en código o repositorios**: cualquier Bearer token (incluidos MCP de terceros como `ingot-ui`, claves de IA o `redir.page`) va exclusivamente en variables de entorno de servidor (`.env` fuera de Git). Si un token se pegó en un chat público o ticket, **rótalo** desde el panel del proveedor.
2. **Validación anti-SSRF**: toda URL externa (RSS, webhooks, workers AG2) debe ser HTTPS pública y pasar resolución DNS.
3. **Protección LOPDP Ecuador**: redacción automática de teléfonos, cuentas bancarias y cédulas/RUC en fuentes en cuarentena antes de publicar o reenviar a cualquier worker externo.
4. **Auditoría inmutable**: cada cambio de estado registra actor, rol, marca de tiempo, motivo e IP enmascarada con cadena SHA-256.
5. **Aislamiento de Fase 2**: `Personas y mascotas` nunca se expone a AG2, MCP externos, RSS, `redir.page` ni Paquidermus.
