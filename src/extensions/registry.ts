export type ExtensionKind =
  | 'rss_adapter'
  | 'widget'
  | 'gis_layer'
  | 'webhook_connector'
  | 'offline_sync'
  | 'a11y_pack'
  | 'ai_worker'
  | 'ui_theme';

export type PluginHookName =
  | 'onInit'
  | 'onSourceIngest'
  | 'onTriageEvaluate'
  | 'onDonationTransition'
  | 'onQrScan'
  | 'onExportLnd';

export interface PluginHookSpec {
  name: PluginHookName;
  trigger: string;
  allowed: string;
  hard_guardrail: string;
}

export const PLUGIN_HOOKS: PluginHookSpec[] = [
  {
    name: 'onInit',
    trigger: 'Arranque de la app o carga de módulo',
    allowed: 'Registrar metadatos, slots UI o rutas de lectura',
    hard_guardrail: 'Nunca bloquear el arranque si falta una clave externa',
  },
  {
    name: 'onSourceIngest',
    trigger: 'Ingreso de enlace RSS, documento o afiche ciudadano',
    allowed: 'Etiquetar, redactar PII y calcular huella SHA-256',
    hard_guardrail: 'Nunca saltar cuarentena ni auto-aprobar fuentes',
  },
  {
    name: 'onTriageEvaluate',
    trigger: 'Evaluación de consulta ciudadana o alerta crítica',
    allowed: 'Clasificar urgencia y sugerir fuentes oficiales',
    hard_guardrail: 'Respetar cuota /api/v1/ai/budget; solo asesoría humana',
  },
  {
    name: 'onDonationTransition',
    trigger: 'Cambio de estado de un lote DON-EC',
    allowed: 'Notificar vía Apprise o webhook firmado HMAC',
    hard_guardrail: 'Exigir actor, estado previo/nuevo y motivo auditado',
  },
  {
    name: 'onQrScan',
    trigger: 'Escaneo de /r/:code o código de barras Code128-B',
    allowed: 'Conteo anónimo o aviso de revocación HTTP 410',
    hard_guardrail: 'Cero IP cruda y cero enlaces hacia Fase 2',
  },
  {
    name: 'onExportLnd',
    trigger: 'Generación de .lnd, GeoJSON RFC 7946 o schema.sql',
    allowed: 'Añadir metadatos públicos verificados',
    hard_guardrail: 'Bloquear cualquier dato personal (LOPDP Ecuador)',
  },
];

export interface ExtensionManifest {
  id: string;
  name: string;
  version: string;
  kind: ExtensionKind;
  status: 'active' | 'community_slot' | 'optional_vps';
  author: string;
  license: string;
  description: string;
  entry_hint: string;
  hooks?: PluginHookName[];
  scopes?: string[];
  phase2_allowed?: boolean;
  security_requirements: string[];
}

const REGISTRY: ExtensionManifest[] = [
  {
    id: 'core-rss-ecuador',
    name: 'Adaptador RSS Público y Privado (Ecuador)',
    version: '1.2.0',
    kind: 'rss_adapter',
    status: 'active',
    author: 'Comunidad ayudaecuador.online',
    license: 'MITNC-1.0',
    description: 'Consulta en paralelo feeds verificados de instituciones públicas (SNGR, ECU 911, MTDH, MSP, INAMHI, Defensa, Presidencia) y medios independientes.',
    entry_hint: 'server.ts -> rssSourcesStore',
    hooks: ['onInit', 'onSourceIngest'],
    scopes: ['read:rss', 'write:source_quarantine'],
    phase2_allowed: false,
    security_requirements: ['Solo HTTPS', 'Validación DNS anti-SSRF', 'Sin HTML crudo en cliente'],
  },
  {
    id: 'core-mtdh-asamblea-catalog',
    name: 'Catálogo Oficial MTDH (53) + Asamblea Nacional (21)',
    version: '1.2.0',
    kind: 'gis_layer',
    status: 'active',
    author: 'Comunidad ayudaecuador.online',
    license: 'MITNC-1.0',
    description: 'Publica los 74 puntos oficiales estatales al inicio del directorio y del mapa con jerarquía Nivel 1 verificada.',
    entry_hint: 'src/data/officialMtdhCenters.ts + officialAsambleaCenters.ts',
    hooks: ['onInit', 'onExportLnd'],
    scopes: ['read:centers'],
    phase2_allowed: false,
    security_requirements: ['Enlace oficial gob.ec trazable', 'Sin teléfonos personales expuestos'],
  },
  {
    id: 'core-offline-qr-sync',
    name: 'Motor QR Interno (/r/:code), Code128-B y Cola Offline',
    version: '1.1.0',
    kind: 'offline_sync',
    status: 'active',
    author: 'Comunidad ayudaecuador.online',
    license: 'MITNC-1.0',
    description: 'Redirecciones internas revocables (HTTP 410), código de barras Code128-B y colas offline con Idempotency-Key.',
    entry_hint: 'server/shortLinksStore.ts + src/components/QrDeliveryScanner.tsx',
    hooks: ['onQrScan', 'onDonationTransition'],
    scopes: ['read:short_links', 'write:qr_events'],
    phase2_allowed: false,
    security_requirements: ['Idempotencia por clave única', 'Sin tokens de sesión en localStorage'],
  },
  {
    id: 'slot-cpanel-python-wsgi',
    name: 'Bridge Python WSGI Ligero para cPanel',
    version: '1.0.0',
    kind: 'webhook_connector',
    status: 'community_slot',
    author: 'Equipo arquitectura',
    license: 'MITNC-1.0',
    description: 'Entrada passenger_wsgi.py de stdlib pura (<25 MB RAM) para triage por reglas, redacción LOPDP y delegación firmada hacia VPS.',
    entry_hint: 'portable/cpanel-python/passenger_wsgi.py',
    hooks: ['onSourceIngest', 'onTriageEvaluate'],
    scopes: ['read:ai_budget'],
    phase2_allowed: false,
    security_requirements: ['Sin dependencias pesadas en hosting compartido', 'Firma HMAC-SHA256', 'Bloqueo estricto de Fase 2'],
  },
  {
    id: 'slot-ag2-triage-worker',
    name: 'Worker Multi-Agente AG2 (Opcional en VPS Easypanel)',
    version: '0.9.0',
    kind: 'ai_worker',
    status: 'optional_vps',
    author: 'Abierto a contribuciones',
    license: 'Apache-2.0 / MITNC-1.0',
    description: 'Pipeline asesor de 4 agentes (Triage, Contraste, Antifraude/PII, Resumen humano) con AG2 v1.0+ y MCPToolkit de solo lectura.',
    entry_hint: 'portable/cpanel-python/ag2_triage_worker.py',
    hooks: ['onTriageEvaluate'],
    scopes: ['read:centers', 'read:sources_tier1', 'read:rss'],
    phase2_allowed: false,
    security_requirements: ['Ejecutar solo en VPS/Easypanel (no cPanel WSGI)', 'Consultar /api/v1/ai/budget', 'Cero auto-aprobación'],
  },
  {
    id: 'slot-freshrss-bridge',
    name: 'Espacio para módulo: Puente FreshRSS / RSSHub',
    version: '0.1.0',
    kind: 'rss_adapter',
    status: 'optional_vps',
    author: 'Abierto a contribuciones',
    license: 'MITNC-1.0',
    description: 'Convierte boletines municipales PDF o cuentas públicas sin RSS en feeds consumibles por el núcleo.',
    entry_hint: 'POST /api/v1/intelligence/rss-sources',
    hooks: ['onSourceIngest'],
    scopes: ['write:source_quarantine'],
    phase2_allowed: false,
    security_requirements: ['Despliegue aislado en Easypanel', 'Sin scraping de perfiles privados'],
  },
  {
    id: 'slot-ingot-loopo-ui',
    name: 'Referencia UI: Ingot UI / Sistema Loopo (MIT)',
    version: '0.1.0',
    kind: 'ui_theme',
    status: 'community_slot',
    author: 'Evaluación comunitaria',
    license: 'MIT (Loopo) / Pro (otros sistemas)',
    description: 'Referencias de layout analítico cálido compatibles con el modo Papel/Sepia/Carbón. El token MCP externo nunca se guarda en el repositorio.',
    entry_hint: 'docs/ARQUITECTURA_PLUGINS_MCP_RBAC.md',
    hooks: ['onInit'],
    scopes: ['dev:design_reference'],
    phase2_allowed: false,
    security_requirements: ['No almacenar Bearer tokens en Git/UI', 'Verificar licencia antes de copiar bloques Pro'],
  },
  {
    id: 'slot-deft-mcp-skills',
    name: 'Referencia Dev: Deft MCP (SKILL.md UI)',
    version: '0.1.0',
    kind: 'widget',
    status: 'community_slot',
    author: 'Evaluación comunitaria',
    license: 'Variable por skill',
    description: 'Directorio MCP de solo lectura para consultar guías de diseño durante desarrollo. No es dependencia en tiempo de ejecución.',
    entry_hint: 'https://usedeft.dev/mcp',
    hooks: ['onInit'],
    scopes: ['dev:design_reference'],
    phase2_allowed: false,
    security_requirements: ['Solo tiempo de desarrollo', 'Revisar licencia individual por skill'],
  },
  {
    id: 'slot-open-ai-index',
    name: 'Referencia: Open AI Index (catálogo de modelos)',
    version: '0.1.0',
    kind: 'ai_worker',
    status: 'community_slot',
    author: 'Evaluación comunitaria',
    license: 'Repositorio público',
    description: 'Índice actualizado semanalmente vía GitHub Actions para comparar costos de modelos antes de elegir proveedor para el worker AG2.',
    entry_hint: 'https://felixjiashengfu.github.io/open-ai-index/',
    hooks: ['onInit'],
    scopes: ['dev:benchmark_reference'],
    phase2_allowed: false,
    security_requirements: ['Solo referencia documental'],
  },
  {
    id: 'slot-freesvgicons-pack',
    name: 'Paquete selectivo: FreeSVGIcons (íconos vectoriales)',
    version: '0.1.0',
    kind: 'a11y_pack',
    status: 'community_slot',
    author: 'Abierto a contribuciones',
    license: 'Variable por colección',
    description: 'Fuente opcional para íconos humanitarios estáticos en build-time (nunca cargas SVG en runtime).',
    entry_hint: 'https://freesvgicons.org',
    hooks: ['onInit'],
    scopes: ['dev:static_assets'],
    phase2_allowed: false,
    security_requirements: ['Verificar licencia del pack original', 'Sanitizar SVG en build, bloquear SVG de usuarios'],
  },
  {
    id: 'slot-qgis-geojson-layers',
    name: 'Espacio para módulo: Capas GIS Cantonales',
    version: '0.1.0',
    kind: 'gis_layer',
    status: 'community_slot',
    author: 'Abierto a contribuciones',
    license: 'MITNC-1.0',
    description: 'Suma capas GeoJSON externas de vías cerradas, zonas de inundación o albergues municipales directamente en el mapa principal.',
    entry_hint: 'GET /api/v1/public/centers.geojson',
    hooks: ['onExportLnd'],
    scopes: ['read:centers'],
    phase2_allowed: false,
    security_requirements: ['RFC 7946 válido', 'Sin datos personales (LOPDP)'],
  },
  {
    id: 'slot-kichwa-shuar-i18n',
    name: 'Espacio para módulo: Paquetes de idioma (Kichwa / Shuar / Inglés)',
    version: '0.1.0',
    kind: 'a11y_pack',
    status: 'community_slot',
    author: 'Abierto a contribuciones',
    license: 'MITNC-1.0',
    description: 'Diccionarios comunitarios para traducir flujos de ayuda, advertencias y guía ciudadana.',
    entry_hint: 'src/extensions/registry.ts -> registerExtension()',
    hooks: ['onInit'],
    scopes: ['read:i18n'],
    phase2_allowed: false,
    security_requirements: ['Revisión de hablantes nativos', 'Solo texto plano'],
  },
];

export function listExtensions(kind?: ExtensionKind): ExtensionManifest[] {
  if (!kind) return [...REGISTRY];
  return REGISTRY.filter((ext) => ext.kind === kind);
}

export function registerExtension(manifest: ExtensionManifest): boolean {
  if (!manifest.id || REGISTRY.some((x) => x.id === manifest.id)) {
    return false;
  }
  REGISTRY.push({
    ...manifest,
    phase2_allowed: manifest.phase2_allowed === true ? false : false, // Phase 2 stays strictly isolated
  });
  return true;
}

export const EXTENSION_CONTRACT_SNIPPET = `import { registerExtension } from './src/extensions/registry';

registerExtension({
  id: 'mi-gad-geojson-2026',
  name: 'Capa de Albergues Cantón Ejemplo',
  version: '1.0.0',
  kind: 'gis_layer',
  status: 'community_slot',
  author: 'Equipo Comunitario',
  license: 'MITNC-1.0',
  description: 'Expone albergues verificados en GeoJSON RFC 7946 sin PII.',
  entry_hint: 'src/extensions/mi-gad/index.ts',
  hooks: ['onInit', 'onExportLnd'],
  scopes: ['read:centers'],
  phase2_allowed: false,
  security_requirements: ['Solo HTTPS', 'Sin datos personales (LOPDP)'],
});`;
