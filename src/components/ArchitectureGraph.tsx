import { Button, Facts, List, Row } from './ui/admin';

interface ArchNode {
  id: string;
  layer: 'edge' | 'subnode' | 'main' | 'ecosystem' | 'firewall';
  title: string;
  subtitle: string;
  portOrProto: string;
  envVars: string[];
  summary: string;
  howItWorks: string[];
  phase2Rule: string;
  jumpView?: string;
}

const ARCH_NODES: ArchNode[] = [
  {
    id: 'pwa-edge',
    layer: 'edge',
    title: 'Teléfono, también sin conexión',
    subtitle: 'Cola local idempotente + .lnd',
    portOrProto: 'Service Worker / UCAN',
    envVars: ['VITE_GOOGLE_MAPS_API_KEY', 'APP_URL'],
    summary: 'Cliente ligero de campo para reportar acopios, vías cerradas y voluntarios incluso sin señal celular.',
    howItWorks: [
      'Guarda reportes y fotos comprimidas en localStorage con Idempotency-Key.',
      'Firma identidad, paquetes y permisos offline con tokens compactos Ed25519 (ucan1.).',
      'Al recuperar red, vacía la cola en lotes sin duplicar registros.',
    ],
    phase2Rule: 'Solo almacena permisos firmados; ningún caso sensible Fase 2 se envía a APIs públicas.',
    jumpView: 'intake',
  },
  {
    id: 'radio-edge',
    layer: 'edge',
    title: 'Radio y SMS',
    subtitle: 'Tramas AE1| (~67 bytes)',
    portOrProto: 'Packet-Radio / LoRaWAN',
    envVars: ['RECEIPT_SIGNING_KEY'],
    summary: 'Codificación compacta de partes críticos P1–P5 para zonas sin cobertura móvil ni energía estable.',
    howItWorks: [
      'Empaqueta tipo, provincia, estado y checksum en tramas de ~67 bytes.',
      'Valida nonce/replay y devuelve ACK verificable desde el nodo MAIN.',
    ],
    phase2Rule: 'Prohibido transmitir datos personales por canales de radio abiertos.',
    jumpView: 'federated',
  },
  {
    id: 'cpanel-subnode',
    layer: 'subnode',
    title: 'Servidor provincial (cPanel)',
    subtitle: 'MariaDB 10.6 · Delta HLC',
    portOrProto: 'Lote HTTPS (30 EP / 2 GB)',
    envVars: ['BRIDGE_API_TOKEN'],
    summary: 'Despliegue provincial ligero pensado para hosting compartido sin cron pesados ni concurrencia alta.',
    howItWorks: [
      'Opera con tablas locales (/portable/cpanel-laravel/schema_mariadb.sql).',
      'Sincroniza deltas con reloj lógico híbrido (HLC); rechaza desfases >15 min.',
      'Nunca sobrescribe cierres de custodia ni revocaciones provenientes de MAIN.',
    ],
    phase2Rule: 'Solo replica información operativa Fase 1 autorizada.',
    jumpView: 'federated',
  },
  {
    id: 'python-bridge',
    layer: 'subnode',
    title: 'Puente Python (A2A y AG2)',
    subtitle: 'Normalización y síntesis',
    portOrProto: 'WSGI / HMAC Webhook',
    envVars: ['CPANEL_PYTHON_BRIDGE_URL', 'BRIDGE_API_TOKEN', 'AG2_WORKER_URL', 'AG2_WORKER_HMAC_SECRET'],
    summary: 'Puente semántico opcional para deduplicar reportes y enrutar intenciones entre agentes.',
    howItWorks: [
      'En cPanel usa Python stdlib ligera (WSGI). AG2 opcional vive solo en VPS Easypanel.',
      'Valida firmas HMAC en webhooks entrantes.',
      'Cuarentena estricta: jamás aprueba identidades ni libera carga crítica.',
    ],
    phase2Rule: 'Bloqueado el acceso a Fase 2; solo lectura MCP pública.',
    jumpView: 'paquidermus',
  },
  {
    id: 'main-core',
    layer: 'main',
    title: 'Aplicación principal',
    subtitle: 'app.ayudaecuador.online',
    portOrProto: 'HTTPS :3000 · RBAC 6 roles',
    envVars: ['PORT', 'NODE_ENV', 'APP_URL', 'LOPDP_HMAC_KEY', 'RECEIPT_SIGNING_KEY', 'AUTHENTIK_ISSUER_URL', 'AUTHENTIK_CLIENT_ID', 'AUTHENTIK_CLIENT_SECRET', 'AUTHENTIK_REDIRECT_URI'],
    summary: 'Fuente consolidada de verdad, autoridad criptográfica, ontología adaptativa y estudio de reportes.',
    howItWorks: [
      'Expone API REST, RSS 2.0, JSON Feed, CSV, GeoJSON, OpenAPI y bloques LANDDY .lnd 1.1.',
      'Gestiona máquinas de estado por tipo operativo y alertas de impacto BFS.',
      'Firma capacidades UCAN y mantiene auditoría encadenada inmutable.',
    ],
    phase2Rule: 'Enforce server-side de aislamiento total antes de emitir cualquier feed externo.',
    jumpView: 'overview',
  },
  {
    id: 'gemini-engine',
    layer: 'main',
    title: 'Ayuda de IA (Gemini)',
    subtitle: 'Triaje + Reportes Ontológicos',
    portOrProto: 'Interactions API (store: false)',
    envVars: ['GEMINI_API_KEY', 'AI_MAX_CALLS_PER_MIN', 'AI_MAX_CALLS_PER_HOUR'],
    summary: 'Asistencia estructurada que planifica reportes dinámicos a partir de la ontología y apoya el triaje.',
    howItWorks: [
      'Ejecutado exclusivamente en Node.js con @google/genai y JSON Schema estricto.',
      'Lee esquema y conteos agregados Fase 1 sin PII ni datos personales.',
      'Limitado por cuota/minuto y cuota/hora; nunca auto-aprueba cambios críticos.',
    ],
    phase2Rule: 'Los reportes no incluyen personas ni mascotas. En ese módulo, solo recibe la foto o descripción cuando alguien pide la ayuda de la IA.',
    jumpView: 'reports',
  },
  {
    id: 'instatic',
    layer: 'ecosystem',
    title: 'Página de inicio (Instatic)',
    subtitle: 'ayudaecuador.online',
    portOrProto: 'Docker :3001 (Easypanel)',
    envVars: ['INSTATIC_PUBLIC_URL', 'INSTATIC_PORT', 'INSTATIC_STORAGE_PATH'],
    summary: 'Portada estática ultraligera pensada para ciudadanos con mala señal y alto tráfico en picos.',
    howItWorks: [
      'Consume /api/public/centers, /api/v1/timeline y offline-pack.lnd.',
      'Desacopla el tráfico masivo de lectura del panel de curación.',
    ],
    phase2Rule: 'Solo consume endpoints públicos verificados Fase 1.',
    jumpView: 'stack',
  },
  {
    id: 'emdash',
    layer: 'ecosystem',
    title: 'Manuales (EmDash)',
    subtitle: 'docs.ayudaecuador.online',
    portOrProto: 'Astro / Node :4321 · MCP',
    envVars: ['EMDASH_PUBLIC_URL', 'EMDASH_PORT', 'EMDASH_MCP_ENABLED'],
    summary: 'Documentación completa con ejemplos reales, colecciones tipadas y plugins aislados en sandbox.',
    howItWorks: [
      'Complementa docs/lean/ (contexto corto IA) con manuales extensos para personas.',
      'Incluye servidor MCP nativo para que agentes consulten guías actualizadas.',
    ],
    phase2Rule: 'Solo manuales y esquemas públicos; cero secretos ni casos Fase 2.',
    jumpView: 'stack',
  },
  {
    id: 'paquidermus',
    layer: 'ecosystem',
    title: 'Índice y catálogo (Paquidermus, Atlas)',
    subtitle: 'Índice MCP + Grafo externo',
    portOrProto: 'JSON-RPC MCP + REST',
    envVars: ['PAQUIDERMUS_BASE_URL', 'PAQUIDERMUS_NAMESPACE', 'PAQUIDERMUS_MCP_TOKEN', 'AUTO_ONTOLOGY_MCP_URL', 'ATLAS_API_URL'],
    summary: 'Capa semántica opcional para búsqueda verificable, términos certificados y proyección de grafo.',
    howItWorks: [
      'auto-ontology-mcp restringido a 7 herramientas de solo lectura con validación SSRF.',
      'Atlas recibe proyección ayudaec-atlas-graph/v1 (con respaldo local si no está configurado).',
    ],
    phase2Rule: 'Exclusión estricta de teléfonos, flyers y Fase 2.',
    jumpView: 'ontology',
  },
  {
    id: 'redir-qr',
    layer: 'ecosystem',
    title: 'Códigos QR (redir.page)',
    subtitle: 'Etiquetas y trazabilidad',
    portOrProto: 'HTTPS API / SVG Local',
    envVars: ['REDIR_API_URL', 'REDIR_API_KEY', 'REDIR_BRANDED_DOMAIN', 'REDIR_QR_LOGO_URL'],
    summary: 'Redirecciones dinámicas de marca para centros verificados y lotes de donación.',
    howItWorks: [
      'Si no hay clave o falla red, genera SVG QR local con la librería qrcode.',
      'Permite cambiar la URL destino de un centro reubicado sin reimprimir carteles.',
    ],
    phase2Rule: 'Bloqueado HTTP 403 para cualquier entidad o caso Fase 2.',
    jumpView: 'mesh',
  },
  {
    id: 'phase2-vault',
    layer: 'firewall',
    title: 'Personas y mascotas',
    subtitle: 'Personas y mascotas desaparecidas',
    portOrProto: 'Sin RSS · Sin .lnd · Sin MCP',
    envVars: ['PHASE2_CONTACT_KEY', 'PHASE2_RETENTION_DAYS', 'LOPDP_DPO_EMAIL'],
    summary: 'Módulo protegido por minimización LOPDP del Ecuador y clave criptográfica separada.',
    howItWorks: [
      'Cada caso guarda su fecha de vencimiento (30 días si no se configura, máximo 180).',
      'Toda coincidencia exige verificación humana de identidad y autorización.',
    ],
    phase2Rule: 'Aislamiento absoluto: jamás cruza hacia redir.page, Atlas, Instatic ni EmDash. La ayuda opcional de IA envía la foto o descripción a Google Gemini.',
    jumpView: 'reunification',
  },
];

const LAYERS: { id: ArchNode['layer']; title: string; hint: string }[] = [
  { id: 'edge', title: 'En el campo', hint: 'Lo que usa la gente donde hay poca o ninguna señal.' },
  { id: 'subnode', title: 'En las provincias', hint: 'Servidores pequeños que se ponen al día con el principal.' },
  { id: 'main', title: 'Servidor principal', hint: 'Guarda la versión que vale y publica la API.' },
  { id: 'ecosystem', title: 'Lo que sale al público', hint: 'Solo datos sin información personal.' },
  { id: 'firewall', title: 'Personas y mascotas, aparte', hint: 'No sale a noticias, archivos .lnd, Atlas, QR ni otros sitios.' },
];

export function ArchitectureGraph({
  compact = false,
  onNavigateView,
}: {
  compact?: boolean;
  onNavigateView?: (view: string) => void;
}) {

  const Title = compact ? 'h4' : 'h2';
  return (
    <div className="adm-page">
      {LAYERS.map((layer) => (
        <section key={layer.id} className="adm-section" aria-label={layer.title}>
          <div>
            <Title className={compact ? 'pub-h3' : 'pub-h2'}>{layer.title}</Title>
            {!compact && <p className="adm-section__hint">{layer.hint}</p>}
          </div>
          <List label={layer.title}>
            {ARCH_NODES.filter((n) => n.layer === layer.id).map((node) => (
              <Row key={node.id} title={node.title} meta={compact ? undefined : node.summary}>
                {compact && <p>{node.summary}</p>}
                <ul className="list-disc pl-5 space-y-1">{node.howItWorks.map((line) => <li key={line}>{line}</li>)}</ul>
                <Facts
                  items={[
                    ['Privacidad', node.phase2Rule],
                    ['Conexión', node.portOrProto],
                    ['Variables', <code key="v" style={{ overflowWrap: 'anywhere' }}>{node.envVars.join(', ')}</code>],
                  ]}
                />
                {onNavigateView && node.jumpView && node.jumpView !== 'stack' && (
                  <div><Button variant="quiet" compact onClick={() => onNavigateView(node.jumpView!)}>Abrir esta sección</Button></div>
                )}
              </Row>
            ))}
          </List>
        </section>
      ))}
    </div>
  );
}
