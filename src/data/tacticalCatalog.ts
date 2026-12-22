export type TacticalRoleId =
  | 'public'
  | 'reporter'
  | 'coordinator'
  | 'center_admin'
  | 'official_media'
  | 'super_admin'
  | 'partner_api'
  | 'ai_copilot';

export interface RoleActionSpec {
  id: string;
  label: string;
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  endpoint: string;
  precondition: string;
  humanGateRequired: boolean;
  sideEffects: string[];
  targetSection?: 'sitedeck' | 'ai' | 'integrations' | 'playbook' | 'routes';
}

export interface TacticalRoleSpec {
  id: TacticalRoleId;
  title: string;
  clearance: string;
  scopeLock: string;
  summary: string;
  autonomousAllowed: string[];
  hardGuardrails: string[];
  actions: RoleActionSpec[];
}

export interface AgenticWorkflowStep {
  step: number;
  actor: string;
  mode: 'automatic' | 'ai_assist' | 'security_gate' | 'human_gate';
  action: string;
  endpointOrService: string;
  output: string;
}

export interface AgenticWorkflowChain {
  id: string;
  title: string;
  trigger: string;
  primaryRoles: TacticalRoleId[];
  slaTarget: string;
  steps: AgenticWorkflowStep[];
}

export interface IntegrationConnectorSpec {
  id: string;
  name: string;
  category: 'messaging_ai' | 'social_rss' | 'erp_sheets' | 'gis_maps' | 'mcp_protocol' | 'official_alerts';
  direction: 'Ingesta (Entrada)' | 'Salida (Push / Pull)' | 'Bidireccional';
  protocol: string;
  endpoint: string;
  authMode: string;
  securityControls: string[];
  summary: string;
  payloadExample: string;
  extensionHook: string;
}

export const TACTICAL_ROLES: TacticalRoleSpec[] = [
  {
    id: 'public',
    title: 'Ciudadano / Donante / Postulante',
    clearance: 'Acceso público controlado',
    scopeLock: 'Solo lectura de centros verification_status = verified (cero PII)',
    summary:
      'Consulta mapa verificado, calcula rutas de entrega, busca insumos con IA y envía reportes o postulaciones a cola de revisión.',
    autonomousAllowed: [
      'Consultar centros verificados, GeoJSON, LANDDY .lnd y boletines oficiales',
      'Consultar emparejamiento IA citizen-match limitado exclusivamente al catálogo verificado',
      'Enviar solicitud de derecho ARCO+ bajo LOPDP del Ecuador',
    ],
    hardGuardrails: [
      'Nunca accede a cédulas, RUC, teléfonos privados, IPs ni respaldos en private_docs',
      'Todo reporte o postulación nace en estado pending / pending_review, jamás publicado directo',
    ],
    actions: [
      {
        id: 'pub-centers',
        label: 'Listar centros verificados y déficit activo',
        method: 'GET',
        endpoint: '/api/public/centers',
        precondition: 'Filtro opcional por province, category, urgency u operational_status',
        humanGateRequired: false,
        sideEffects: ['Lectura en caché APCu L1 / Redis L2 (45s)'],
        targetSection: 'sitedeck',
      },
      {
        id: 'pub-match',
        label: 'Emparejar donación con Gemini AI',
        method: 'POST',
        endpoint: '/api/ai/citizen-match',
        precondition: 'Consulta >= 3 caracteres + catálogo de centros verificados',
        humanGateRequired: false,
        sideEffects: ['Registra uso con rate-limit Redis (15 req/min)'],
        targetSection: 'sitedeck',
      },
      {
        id: 'pub-report',
        label: 'Aportar reporte ciudadano o link social/RSS',
        method: 'POST',
        endpoint: '/api/public/citizen-reports',
        precondition: 'lopdp_consent_accepted = true + URL HTTPS pública aprobada por UrlGuard',
        humanGateRequired: true,
        sideEffects: ['Ingresa a pending_review', 'IP resumida con HMAC-SHA256'],
        targetSection: 'sitedeck',
      },
      {
        id: 'pub-apply',
        label: 'Postular nuevo centro de acopio (3 pasos)',
        method: 'POST',
        endpoint: '/api/public/center-requests',
        precondition: 'RUC/Cédula válida Módulo 10/11 + coordenadas dentro de Ecuador + consentimiento LOPDP',
        humanGateRequired: true,
        sideEffects: ['Cifra PII AES-256', 'Guarda evidencia en private_docs', 'Encola para super_admin'],
        targetSection: 'sitedeck',
      },
    ],
  },
  {
    id: 'reporter',
    title: 'Reportero de Campo',
    clearance: 'Nivel 1 Operativo',
    scopeLock: 'Bloqueado estrictamente a user.center_id',
    summary:
      'Registra avances de recepción y despacho de donaciones en terreno con fotografías sanitizadas sin metadatos EXIF.',
    autonomousAllowed: [
      'Publicar avances de entrega/recepción en el muro público de su propio centro',
    ],
    hardGuardrails: [
      'No puede editar otros centros ni modificar cuentas de personal',
      'Toda imagen pasa por MediaSanitizer (finfo real + re-codificación WebP/JPG sin GPS/EXIF)',
    ],
    actions: [
      {
        id: 'rep-update',
        label: 'Publicar avance de entrega o recepción',
        method: 'POST',
        endpoint: '/api/center/updates',
        precondition: 'Sesión activa con center_id verificado + imagen <= 4 MB',
        humanGateRequired: false,
        sideEffects: ['Elimina EXIF', 'Invalida caché pública del centro'],
        targetSection: 'sitedeck',
      },
    ],
  },
  {
    id: 'coordinator',
    title: 'Coordinador Logístico',
    clearance: 'Nivel 2 Operativo',
    scopeLock: 'Bloqueado estrictamente a user.center_id',
    summary:
      'Administra el inventario vivo de necesidades urgentes y traduce mensajes de WhatsApp o radio con IA al mapa.',
    autonomousAllowed: [
      'Ejecutar extractor Gemini desde notas de campo (requiere clic de confirmación antes de persistir)',
      'Crear, actualizar o marcar necesidades como cubiertas dentro de su centro',
    ],
    hardGuardrails: [
      'No puede cambiar titularidad del centro ni emitir tokens API Bearer',
      'No puede publicar boletines oficiales ni aprobar centros nuevos',
    ],
    actions: [
      {
        id: 'coord-extract',
        label: 'Extraer necesidades desde WhatsApp/Radio con Gemini',
        method: 'POST',
        endpoint: '/api/ai/extract-needs',
        precondition: 'Texto de campo entre 8 y 3000 caracteres',
        humanGateRequired: true,
        sideEffects: ['Devuelve JSON estructurado para revisión y aplicación al mapa'],
        targetSection: 'ai',
      },
      {
        id: 'coord-needs',
        label: 'Crear o actualizar déficit en center_needs',
        method: 'POST',
        endpoint: '/api/center/needs',
        precondition: 'Sesión coordinator o center_admin perteneciente al centro',
        humanGateRequired: false,
        sideEffects: ['Invalida APCu/Redis', 'Dispara webhook need.critical_created si urgencia=critica'],
        targetSection: 'sitedeck',
      },
    ],
  },
  {
    id: 'center_admin',
    title: 'Administrador de Centro',
    clearance: 'Nivel 3 Entidad Verificada',
    scopeLock: 'Bloqueado estrictamente a user.center_id',
    summary:
      'Controla disponibilidad operativa en tiempo real (activo, saturado, cerrado_temporal), equipo local, API Keys y webhooks.',
    autonomousAllowed: [
      'Cambiar operational_status y horarios reflejados inmediatamente en Google Maps',
      'Crear cuentas coordinator y reporter para su propio centro',
      'Emitir tokens Bearer hashed SHA-256 y suscribir webhooks HMAC verificados',
    ],
    hardGuardrails: [
      'No puede auto-verificar otros centros ni alterar audit_logs',
      'Los URLs de webhooks son validados contra SSRF antes de guardar o despachar',
    ],
    actions: [
      {
        id: 'ca-status',
        label: 'Actualizar estado operativo y horario del centro',
        method: 'PATCH',
        endpoint: '/api/center/profile',
        precondition: 'operational_status ∈ {activo, saturado, cerrado_temporal}',
        humanGateRequired: false,
        sideEffects: ['Cambia pin del mapa', 'Invalida APCu/Redis', 'Encola webhook center.status_changed'],
        targetSection: 'sitedeck',
      },
      {
        id: 'ca-staff',
        label: 'Registrar equipo coordinator / reporter',
        method: 'POST',
        endpoint: '/api/center/team',
        precondition: 'Contraseña hasheada con Argon2id + alcance center_id',
        humanGateRequired: false,
        sideEffects: ['Registra audit_logs'],
      },
      {
        id: 'ca-webhook',
        label: 'Registrar suscripción Webhook HMAC-SHA256',
        method: 'POST',
        endpoint: '/api/v1/webhooks',
        precondition: 'URL HTTPS pública validada por UrlGuard',
        humanGateRequired: false,
        sideEffects: ['Genera secreto whsec cifrado AES-256', 'Habilita cola webhook_deliveries'],
        targetSection: 'integrations',
      },
    ],
  },
  {
    id: 'official_media',
    title: 'Medio Oficial / GAD por Capas',
    clearance: 'Nivel 4 Territorial',
    scopeLock: 'media_tier (nacional | provincial | cantonal) + scope_province_id / scope_canton_id',
    summary:
      'Emite boletines oficiales, registra feeds RSS confiables y modera reportes ciudadanos estrictamente dentro de su jurisdicción.',
    autonomousAllowed: [
      'Ejecutar clasificador IA de reportes/RSS (sugiere capa destino y chequea anti-SSRF)',
      'Publicar boletines y moderar reportes dentro de su propia capa territorial',
    ],
    hardGuardrails: [
      'Middleware RequireMediaScope impide emitir o moderar fuera de su provincia/cantón asignado',
      'Feeds RSS bloquean XXE (LIBXML_NONET) e IPs privadas',
    ],
    actions: [
      {
        id: 'om-bulletin',
        label: 'Emitir boletín oficial acotado por capa',
        method: 'POST',
        endpoint: '/api/media/bulletins',
        precondition: 'Jurisdicción coincide con token/sesión official_media',
        humanGateRequired: false,
        sideEffects: ['Invalida caché de boletines', 'Exporta a /api/v1/public/bulletins.lnd', 'Encola webhook official_bulletin.published'],
        targetSection: 'sitedeck',
      },
      {
        id: 'om-classify',
        label: 'Clasificar reporte ciudadano o link RSS con IA',
        method: 'POST',
        endpoint: '/api/ai/classify-report',
        precondition: 'URL validada por UrlGuard HTTPS público',
        humanGateRequired: true,
        sideEffects: ['Guarda ai_classification_json', 'Sugiere capa sin publicar automáticamente'],
        targetSection: 'ai',
      },
      {
        id: 'om-review',
        label: 'Moderar reporte ciudadano de su jurisdicción',
        method: 'POST',
        endpoint: '/api/media/reports/{id}/review',
        precondition: 'Decisión humana verified_published | linked_to_center | rejected',
        humanGateRequired: true,
        sideEffects: ['Registra audit_logs', 'Actualiza feed público si verificado'],
        targetSection: 'sitedeck',
      },
    ],
  },
  {
    id: 'super_admin',
    title: 'Super Admin / Auditoría Nacional',
    clearance: 'Nivel 5 Máximo (Gobierno de Confianza)',
    scopeLock: 'Global con bitácora inmutable (audit_logs append-only)',
    summary:
      'Única autoridad para verificar nuevos centros, consultar el SRI MCP, acreditar medios por capas y resolver solicitudes ARCO+ LOPDP.',
    autonomousAllowed: [
      'Solicitar verificación de RUC/Cédula al SRI MCP y triaje integral Gemini',
      'Aprobar/rechazar centros, crear cuentas official_media y sincronizar Paquidermus MCP',
    ],
    hardGuardrails: [
      'Triggers MariaDB prohíben UPDATE y DELETE sobre audit_logs',
      'Documentos privados en private_docs solo se descargan bajo sesión super_admin autenticada',
    ],
    actions: [
      {
        id: 'sa-sri',
        label: 'Verificar RUC/Cédula contra SRI Ecuador MCP',
        method: 'POST',
        endpoint: '/api/public/validate-ecuador-id',
        precondition: 'Validación previa Módulo 10/11 + SRI_MCP_URL validado anti-SSRF',
        humanGateRequired: false,
        sideEffects: ['Registra resultado tributario y provincia de origen'],
        targetSection: 'sitedeck',
      },
      {
        id: 'sa-triage',
        label: 'Ejecutar copiloto Gemini de triaje documental y geográfico',
        method: 'POST',
        endpoint: '/api/ai/triage-entity',
        precondition: 'Nombre + RUC/Cédula + coordenadas + evidencia',
        humanGateRequired: true,
        sideEffects: ['Genera nivel de riesgo y borrador de nota para audit_logs'],
        targetSection: 'ai',
      },
      {
        id: 'sa-approve',
        label: 'Aprobar / Rechazar postulación de centro',
        method: 'POST',
        endpoint: '/api/admin/center-requests/{id}/review',
        precondition: 'Decisión humana explícita con nota de auditoría',
        humanGateRequired: true,
        sideEffects: ['Crea center_admin Argon2id', 'Publica en mapa/GeoJSON/.lnd', 'Dispara webhook center.verified'],
        targetSection: 'sitedeck',
      },
      {
        id: 'sa-arco',
        label: 'Resolver solicitudes ARCO+ (LOPDP Ecuador)',
        method: 'GET',
        endpoint: '/api/admin/lopdp/arco-requests',
        precondition: 'SLA legal máximo 15 días hábiles',
        humanGateRequired: true,
        sideEffects: ['Registra resolución LOPDP y purga/anonimiza datos si aplica'],
        targetSection: 'routes',
      },
    ],
  },
  {
    id: 'partner_api',
    title: 'Sistema Externo (ERP / Sheets / n8n)',
    clearance: 'M2M Scoped Token',
    scopeLock: 'Token opaco aec_live_... (hash SHA-256) limitado a center_id + scopes',
    summary:
      'Conector máquina-a-máquina para sincronizar inventarios masivos desde hojas de cálculo o ERPs y recibir webhooks firmados.',
    autonomousAllowed: [
      'Enviar lotes JSON/CSV de hasta 100 ítems a /api/v1/center/needs/bulk',
      'Leer feeds abiertos JSON, GeoJSON RFC 7946, LANDDY .lnd y Agent Playbook JSON',
    ],
    hardGuardrails: [
      'Token revocable al instante desde center_admin o super_admin',
      'RateLimiter en Redis bloquea abuso; jamás puede aprobar centros ni leer PII',
    ],
    actions: [
      {
        id: 'pa-bulk',
        label: 'Sincronización masiva de inventario (ERP / Google Sheets)',
        method: 'POST',
        endpoint: '/api/v1/center/needs/bulk',
        precondition: 'Header Authorization: Bearer aec_live_... + scope needs:write',
        humanGateRequired: false,
        sideEffects: ['Upsert en center_needs', 'Invalida APCu/Redis', 'Registra audit_logs'],
        targetSection: 'integrations',
      },
      {
        id: 'pa-geojson',
        label: 'Consumir feed GIS RFC 7946 (QGIS / ArcGIS)',
        method: 'GET',
        endpoint: '/api/v1/public/centers.geojson',
        precondition: 'Sin autenticación (solo datos públicos verificados)',
        humanGateRequired: false,
        sideEffects: ['Servido desde caché L1/L2'],
        targetSection: 'integrations',
      },
    ],
  },
  {
    id: 'ai_copilot',
    title: 'Agente IA / Copiloto Gemini + MCP',
    clearance: 'Asistente Estructurado (Sin Mutación Autónoma)',
    scopeLock: 'Ejecución server-side + JSON Schema estricto + citación .lnd verificable',
    summary:
      'Orquesta triaje, extracción de campo, clasificación de redes/RSS y emparejamiento donante-centro sin reemplazar la autoridad humana.',
    autonomousAllowed: [
      'Leer /api/v1/agent-playbook.json, /api/v1/openapi.json y /api/v1/public/centers.lnd',
      'Proponer borradores JSON validados por esquema para decisión humana en 1 clic',
    ],
    hardGuardrails: [
      'PROHIBIDO promover verification_status = verified o published sin confirmación humana',
      'Toda entrada social o ciudadana se trata como datos no confiables (anti prompt-injection)',
    ],
    actions: [
      {
        id: 'ai-playbook',
        label: 'Autodescubrir contrato de roles, acciones y compuertas',
        method: 'GET',
        endpoint: '/api/v1/agent-playbook.json',
        precondition: 'Lectura abierta para agentes MCP y orquestadores',
        humanGateRequired: false,
        sideEffects: ['Entrega reglas RBAC y endpoints vigentes en JSON'],
        targetSection: 'playbook',
      },
      {
        id: 'ai-lnd',
        label: 'Ingestar bloques LANDDY (.lnd) en Paquidermus MCP',
        method: 'GET',
        endpoint: '/api/v1/public/centers.lnd',
        precondition: 'Memory Defense activo (h:12chars por centro sin PII)',
        humanGateRequired: false,
        sideEffects: ['Permite verificación de citas ok / stale en consultas agénticas'],
        targetSection: 'integrations',
      },
    ],
  },
];

export const AGENTIC_WORKFLOWS: AgenticWorkflowChain[] = [
  {
    id: 'wf-verify-center',
    title: 'Alta y Verificación de Nuevo Centro de Acopio',
    trigger: 'Postulación enviada en 3 pasos desde el portal público',
    primaryRoles: ['public', 'ai_copilot', 'super_admin', 'partner_api'],
    slaTarget: 'Triaje IA < 3s · Decisión humana trazable',
    steps: [
      {
        step: 1,
        actor: 'public',
        mode: 'security_gate',
        action: 'Valida Módulo 10/11, coordenadas en Ecuador y consentimiento LOPDP; cifra PII y guarda documento en private_docs.',
        endpointOrService: 'POST /api/public/center-requests',
        output: 'Solicitud en status = pending',
      },
      {
        step: 2,
        actor: 'super_admin',
        mode: 'automatic',
        action: 'Consulta formato RUC/Cédula y servidor externo SRI MCP (protegido anti-SSRF con DNS lookup).',
        endpointOrService: 'POST /api/public/validate-ecuador-id',
        output: 'Estado tributario + provincia origen',
      },
      {
        step: 3,
        actor: 'ai_copilot',
        mode: 'ai_assist',
        action: 'Gemini audita coherencia provincia/coordenadas y suficiencia de respaldo generando risk_level y borrador de acta.',
        endpointOrService: 'POST /api/ai/triage-entity',
        output: 'Borrador audit_note_draft + checklist_flags',
      },
      {
        step: 4,
        actor: 'super_admin',
        mode: 'human_gate',
        action: 'Auditor humano aprueba o rechaza con 1 clic; nunca se aprueba automáticamente.',
        endpointOrService: 'POST /api/admin/center-requests/{id}/review',
        output: 'Centro verified + cuenta center_admin + webhook center.verified',
      },
    ],
  },
  {
    id: 'wf-social-rss',
    title: 'Ingesta de Redes Sociales / RSS y Boletín por Capas',
    trigger: 'Ciudadano pega enlace social/RSS o cron poll-rss detecta ítem nuevo',
    primaryRoles: ['public', 'ai_copilot', 'official_media'],
    slaTarget: 'Clasificación IA < 2s · Moderación acotada por media_tier',
    steps: [
      {
        step: 1,
        actor: 'public',
        mode: 'security_gate',
        action: 'UrlGuard exige HTTPS puerto 443 y bloquea IPs privadas/cloud; parser XML aplica LIBXML_NONET.',
        endpointOrService: 'POST /api/public/citizen-reports',
        output: 'Reporte en cola pending_review',
      },
      {
        step: 2,
        actor: 'ai_copilot',
        mode: 'ai_assist',
        action: 'Gemini clasifica urgencia, tema y recomienda capa destino (nacional, provincial o cantonal).',
        endpointOrService: 'POST /api/ai/classify-report',
        output: 'recommended_media_tier + moderation_checklist',
      },
      {
        step: 3,
        actor: 'official_media',
        mode: 'human_gate',
        action: 'Operador acreditado dentro de su scope_province_id/canton_id verifica fuente y publica o vincula al centro.',
        endpointOrService: 'POST /api/media/reports/{id}/review',
        output: 'verified_published / linked_to_center + caché invalidada',
      },
    ],
  },
  {
    id: 'wf-field-erp-sync',
    title: 'Actualización Táctica de Inventario (WhatsApp / Radio / ERP)',
    trigger: 'Nota de voz/texto en campo o sincronización programada desde Google Sheets / ERP',
    primaryRoles: ['coordinator', 'ai_copilot', 'partner_api', 'center_admin'],
    slaTarget: 'Propagación a Google Maps, GeoJSON y .lnd < 45s',
    steps: [
      {
        step: 1,
        actor: 'coordinator',
        mode: 'ai_assist',
        action: 'Convierte nota informal de WhatsApp/radio en tabla JSON con categorías, urgencias y estado sugerido.',
        endpointOrService: 'POST /api/ai/extract-needs',
        output: 'needs[] + suggested_operational_status',
      },
      {
        step: 2,
        actor: 'partner_api',
        mode: 'security_gate',
        action: 'Alternativamente, ERP/Sheets envía lote con Bearer SHA-256 limitado al center_id del token.',
        endpointOrService: 'POST /api/v1/center/needs/bulk',
        output: 'Upsert atómico de inventario',
      },
      {
        step: 3,
        actor: 'center_admin',
        mode: 'automatic',
        action: 'Caché APCu/Redis se invalida, pin de Google Maps cambia de prioridad, se recalcula hash .lnd y salen webhooks HMAC.',
        endpointOrService: 'POST /api/integrations/test-hmac',
        output: 'Notificación X-AyudaEC-Signature + cita .lnd actualizada',
      },
    ],
  },
];

export const INTEGRATION_CONNECTORS: IntegrationConnectorSpec[] = [
  {
    id: 'conn-whatsapp-radio',
    name: 'WhatsApp / Radio -> Extractor Gemini',
    category: 'messaging_ai',
    direction: 'Ingesta (Entrada)',
    protocol: 'HTTP JSON + Gemini Interactions API',
    endpoint: '/api/ai/extract-needs',
    authMode: 'Sesión coordinator / center_admin (CSRF)',
    securityControls: [
      'Longitud acotada 8..3000 chars',
      'JSON Schema estricto (6 categorías, 4 urgencias)',
      'RateLimit 15 req/min por IP',
    ],
    summary:
      'Permite a un operador de bodega pegar un parte rápido de WhatsApp o transcripción de radio VHF y obtener necesidades listas para publicar en el mapa.',
    payloadExample: `{
  "rawText": "Coliseo Portoviejo: quedan 8 botellones de agua 20L, urge insulina rápida y 2 camionetas 4x4."
}`,
    extensionHook: 'AyudaApp\\Services\\AI\\NeedsExtractorService',
  },
  {
    id: 'conn-social-rss',
    name: 'Redes Sociales & Feeds RSS Oficiales',
    category: 'social_rss',
    direction: 'Ingesta (Entrada)',
    protocol: 'HTTPS + RSS/Atom XML (LIBXML_NONET)',
    endpoint: '/api/public/citizen-reports',
    authMode: 'Público con consentimiento LOPDP + cola pending_review',
    securityControls: [
      'UrlGuard bloquea localhost, 169.254.0.0/16 y rangos privados',
      'LIBXML_NONET anti-XXE en Cron poll_rss_feeds',
      'Moderación obligatoria por official_media según capa',
    ],
    summary:
      'Captura enlaces de X, Facebook, TikTok, Instagram, Telegram, YouTube y RSS institucionales (SNGR, GADs) sin exponer el servidor a SSRF.',
    payloadExample: `{
  "title": "Faltan kits de agua segura en Calderón",
  "province": "Manabí",
  "source_url": "https://www.gestionderiesgos.gob.ec/feed/",
  "lopdp_consent_accepted": true
}`,
    extensionHook: 'AyudaApp\\Services\\Security\\UrlGuard + PollRssFeedsCommand',
  },
  {
    id: 'conn-sheets-erp',
    name: 'Google Sheets / Excel / ERP Bulk Sync',
    category: 'erp_sheets',
    direction: 'Ingesta (Entrada)',
    protocol: 'REST JSON + Bearer Token opaco',
    endpoint: '/api/v1/center/needs/bulk',
    authMode: 'Authorization: Bearer aec_live_<token> (SHA-256 + scope needs:write)',
    securityControls: [
      'Token vinculado a un único center_id',
      'Validación estricta de enum categoría/urgencia',
      'AuditLogger registra cada lote recibido',
    ],
    summary:
      'Conecta hojas de cálculo de bodegas municipales o ERPs humanitarios para sincronizar hasta 100 insumos en una sola llamada.',
    payloadExample: `{
  "mode": "upsert",
  "items": [
    { "category": "agua", "item_name": "Bidón 20L", "urgency": "critica", "quantity_needed": "120 unidades" }
  ]
}`,
    extensionHook: 'AyudaApp\\Http\\Controllers\\Api\\Integrations\\BulkSyncController',
  },
  {
    id: 'conn-webhooks-n8n',
    name: 'Webhooks HMAC-SHA256 (n8n / Slack / Zapier)',
    category: 'erp_sheets',
    direction: 'Salida (Push / Pull)',
    protocol: 'HTTP POST firmado + cola webhook_deliveries',
    endpoint: '/api/integrations/test-hmac',
    authMode: 'Cabecera X-AyudaEC-Signature: t=<ts>,v1=<hmac_sha256>',
    securityControls: [
      'Ventana temporal anti-replay (t=timestamp)',
      'Comparación timing-safe recomendada en receptor',
      'Desacoplado en cron cPanel con lock Redis',
    ],
    summary:
      'Dispara alertas instantáneas a canales de Telegram, Slack, bots WhatsApp o flujos n8n cuando surge una necesidad crítica o se verifica un centro.',
    payloadExample: `{
  "event": "need.critical_created",
  "center_slug": "coliseo-portoviejo-norte",
  "item": { "category": "agua", "item_name": "Agua embotellada 5L", "urgency": "critica" }
}`,
    extensionHook: 'AyudaApp\\Services\\Integrations\\WebhookDispatcher',
  },
  {
    id: 'conn-sri-mcp',
    name: 'SRI Ecuador MCP (Validación Tributaria)',
    category: 'mcp_protocol',
    direction: 'Bidireccional',
    protocol: 'HTTP JSON + DNS anti-SSRF + Módulo 10/11',
    endpoint: '/api/public/validate-ecuador-id',
    authMode: 'SRI_MCP_TOKEN Bearer en backend (opcional, degrada a Módulo local)',
    securityControls: [
      'Verificación previa algoritmo ecuatoriano (provincias 01-24 y 30)',
      'validateSafeExternalUrlWithDns() antes de llamar SRI_MCP_URL',
      'redirect: manual para impedir rebote SSRF',
    ],
    summary:
      'Comprueba estructura matemática de cédula/RUC en milisegundos y consulta al servidor MCP externo del SRI para confirmar razón social y estado activo.',
    payloadExample: `{
  "identifier": "1391845201001"
}`,
    extensionHook: 'AyudaApp\\Http\\Controllers\\Api\\SuperAdminController::verifySri',
  },
  {
    id: 'conn-paquidermus-lnd',
    name: 'Paquidermus Index MCP & LANDDY (.lnd)',
    category: 'mcp_protocol',
    direction: 'Bidireccional',
    protocol: 'LANDDY .lnd v1.0 (text/plain) + MCP HTTP',
    endpoint: '/api/v1/public/centers.lnd',
    authMode: 'Feed público Memory Defense (cero PII) + PAQUIDERMUS_MCP_TOKEN push',
    securityControls: [
      'Solo centros verification_status = verified',
      'Hash SHA-256 corto por bloque (h:12chars)',
      'Corre fuera de cPanel para cuidar RAM y Entry Processes',
    ],
    summary:
      'Entrega bloques citables y verificables para búsqueda híbrida RRF y agentes MCP sin sobrecargar MariaDB en picos de emergencia.',
    payloadExample: `@center coliseo-portoviejo-norte · h:8a4c1f09b2d1
  name: Coliseo Parroquial Portoviejo Norte
  operational_status: activo
  province: Manabí`,
    extensionHook: 'AyudaApp\\Services\\Integrations\\LndExporter + PaquidermusMcpClient',
  },
  {
    id: 'conn-geojson-gis',
    name: 'GeoJSON RFC 7946 (QGIS / ArcGIS / COE)',
    category: 'gis_maps',
    direction: 'Salida (Push / Pull)',
    protocol: 'application/geo+json (RFC 7946)',
    endpoint: '/api/v1/public/centers.geojson',
    authMode: 'Público · Caché APCu L1 + Redis L2',
    securityControls: [
      'Solo coordenadas verificadas dentro de bounding box Ecuador',
      'Excluye por completo documentos e identificadores personales',
    ],
    summary:
      'Conecta directamente salas de situación del COE Cantonal/Provincial, QGIS o ArcGIS Online con la capa geoespacial viva de puntos de acopio.',
    payloadExample: `{
  "type": "FeatureCollection",
  "name": "ayudaecuador_verified_centers",
  "features": [ ... ]
}`,
    extensionHook: 'AyudaApp\\Http\\Controllers\\Api\\Integrations\\OpenApiController::geoJsonCenters',
  },
  {
    id: 'conn-cap-official',
    name: 'Extensión Alertas CAP-XML (SNGR / IGEPN / INAMHI)',
    category: 'official_alerts',
    direction: 'Ingesta (Entrada)',
    protocol: 'OASIS CAP v1.2 XML -> Boletín / Reporte',
    endpoint: '/api/v1/agent-playbook.json',
    authMode: 'Cron CLI con lock Redis + cuenta official_media nacional',
    securityControls: [
      'Dominio institucional en lista permitida + UrlGuard',
      'LIBXML_NONET y límite 512 KB por boletín XML',
      'Aterriza en oficial_bulletins o pending_review según firma',
    ],
    summary:
      'Patrón de extensión documentado para ingerir alertas sísmicas, hidrológicas o de gestión de riesgos en estándar internacional CAP v1.2.',
    payloadExample: `<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <scope>Public</scope>
  <info><category>Met</category><severity>Severe</severity></info>
</alert>`,
    extensionHook: 'Ver /docs/INTEGRACIONES_Y_CONECTORES.md §3',
  },
  {
    id: 'conn-redir-page',
    name: 'redir.page — QR Dinámico y Analíticas',
    category: 'erp_sheets',
    direction: 'Salida (Push / Pull)',
    protocol: 'REST JSON (POST /api/qr/add · GET /api/qr/{id} · PUT /api/qr/{id}/update)',
    endpoint: '/api/integrations/redir/center-qr/{slug}',
    authMode: 'Bearer REDIR_API_KEY o OAuth Authorization Code (token cifrado 1 año)',
    securityControls: [
      'Credenciales jamás expuestas en navegador/JS',
      'OAuth protegido con state CSRF + hash_equals y solo super_admin',
      'UrlGuard HTTPS + CURLOPT_FOLLOWLOCATION=false (anti-SSRF)',
      'Resiliente: timeout 5s, no bloquea aprobación de centros',
      'Prohibido su uso en Fase 2 (módulo aislado de personas y mascotas)',
    ],
    summary:
      'Crea códigos QR dinámicos (redir.page/qr/...) con colores RGB y logo opcional, permite actualizar la URL destino sin reimprimir carteles y consulta escaneos, clics únicos, países, navegadores y referrers con caché 5–15 min.',
    payloadExample: `{
  "type": "link",
  "data": "https://ayudaecuador.online/centro/coliseo-portoviejo-norte",
  "background": "rgb(255,255,255)",
  "foreground": "rgb(15,23,42)",
  "name": "Centro Verificado: Coliseo Portoviejo Norte"
}`,
    extensionHook: 'AyudaApp\\Services\\Integrations\\RedirPageClient',
  },
];
