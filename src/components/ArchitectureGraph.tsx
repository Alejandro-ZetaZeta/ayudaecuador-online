import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Cpu,
  ExternalLink,
  GitBranch,
  Globe,
  KeyRound,
  Lock,
  Network,
  QrCode,
  Radio,
  Server,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { DetailModal, InfoTooltip } from './ui/CompositePrimitives';

interface ArchNode {
  id: string;
  layer: 'edge' | 'subnode' | 'main' | 'ecosystem' | 'firewall';
  title: string;
  subtitle: string;
  portOrProto: string;
  icon: typeof Server;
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
    title: 'Móvil PWA + Offline',
    subtitle: 'Cola local idempotente + .lnd',
    portOrProto: 'Service Worker / UCAN',
    icon: Smartphone,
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
    title: 'Radio / LoRa / SMS',
    subtitle: 'Tramas AE1| (~67 bytes)',
    portOrProto: 'Packet-Radio / LoRaWAN',
    icon: Radio,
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
    title: 'Subnodo cPanel (PHP 8.4)',
    subtitle: 'MariaDB 10.6 · Delta HLC',
    portOrProto: 'Lote HTTPS (30 EP / 2 GB)',
    icon: Server,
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
    title: 'Bridge Python A2A / AG2',
    subtitle: 'Normalización y síntesis',
    portOrProto: 'WSGI / HMAC Webhook',
    icon: Cpu,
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
    title: 'Nodo MAIN (Express + React)',
    subtitle: 'app.ayudaecuador.online',
    portOrProto: 'HTTPS :3000 · RBAC 6 roles',
    icon: Network,
    envVars: ['PORT', 'NODE_ENV', 'APP_URL', 'LOPDP_HMAC_KEY', 'RECEIPT_SIGNING_KEY', 'AUTHENTIK_ISSUER_URL'],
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
    title: 'Gemini AI (Server-Side)',
    subtitle: 'Triaje + Reportes Ontológicos',
    portOrProto: 'Interactions API (store: false)',
    icon: GitBranch,
    envVars: ['GEMINI_API_KEY', 'AI_MAX_CALLS_PER_MIN', 'AI_MAX_CALLS_PER_HOUR'],
    summary: 'Asistencia estructurada que planifica reportes dinámicos a partir de la ontología y apoya el triaje.',
    howItWorks: [
      'Ejecutado exclusivamente en Node.js con @google/genai y JSON Schema estricto.',
      'Lee esquema y conteos agregados Fase 1 sin PII ni datos personales.',
      'Limitado por cuota/minuto y cuota/hora; nunca auto-aprueba cambios críticos.',
    ],
    phase2Rule: 'Nunca recibe registros de personas ni mascotas desaparecidas.',
    jumpView: 'reports',
  },
  {
    id: 'instatic',
    layer: 'ecosystem',
    title: 'Instatic (Home Público)',
    subtitle: 'ayudaecuador.online',
    portOrProto: 'Docker :3001 (Easypanel)',
    icon: Globe,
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
    title: 'EmDash CMS (Docs + MCP)',
    subtitle: 'docs.ayudaecuador.online',
    portOrProto: 'Astro / Node :4321 · MCP',
    icon: BookOpen,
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
    title: 'Paquidermus / Ontología / Atlas',
    subtitle: 'Índice MCP + Grafo externo',
    portOrProto: 'JSON-RPC MCP + REST',
    icon: KeyRound,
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
    title: 'redir.page / QR Local',
    subtitle: 'Etiquetas y trazabilidad',
    portOrProto: 'HTTPS API / SVG Local',
    icon: QrCode,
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
    title: 'Bóveda Fase 2 (Aislada)',
    subtitle: 'Personas y mascotas desaparecidas',
    portOrProto: 'Sin RSS · Sin .lnd · Sin MCP',
    icon: Lock,
    envVars: ['PHASE2_CONTACT_KEY', 'PHASE2_RETENTION_DAYS', 'LOPDP_DPO_EMAIL'],
    summary: 'Módulo protegido por minimización LOPDP del Ecuador y clave criptográfica separada.',
    howItWorks: [
      'Retención automática configurable (por defecto 30 días, tope 180).',
      'Toda coincidencia exige verificación humana de identidad y autorización.',
    ],
    phase2Rule: 'Aislamiento absoluto: jamás cruza hacia redir.page, Atlas, Instatic, EmDash ni IA pública.',
    jumpView: 'reunification',
  },
];

export function ArchitectureGraph({
  compact = false,
  onNavigateView,
}: {
  compact?: boolean;
  onNavigateView?: (view: string) => void;
}) {
  const [selected, setSelected] = useState<ArchNode | null>(null);

  const edgeNodes = ARCH_NODES.filter((n) => n.layer === 'edge');
  const subnodes = ARCH_NODES.filter((n) => n.layer === 'subnode');
  const mainNodes = ARCH_NODES.filter((n) => n.layer === 'main');
  const ecoNodes = ARCH_NODES.filter((n) => n.layer === 'ecosystem');
  const vaultNode = ARCH_NODES.find((n) => n.layer === 'firewall')!;

  const renderNodeCard = (node: ArchNode, accentTone?: 'main' | 'firewall') => {
    const Icon = node.icon;
    const cls =
      accentTone === 'main'
        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50 hover:bg-[var(--accent-soft)]'
        : accentTone === 'firewall'
          ? 'border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/15'
          : 'border-[var(--border-hairline)] bg-[var(--surface-panel)] hover:border-[var(--accent)]/60 hover:bg-[var(--surface-subtle)]';

    return (
      <button
        key={node.id}
        type="button"
        onClick={() => setSelected(node)}
        className={`w-full text-left rounded-xl border p-3 transition-colors cursor-pointer space-y-1.5 ${cls}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Icon className="w-4 h-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[var(--ink-primary)] truncate">
              {node.title}
            </span>
          </div>
          <span className="text-[10px] font-mono text-[var(--ink-muted)] whitespace-nowrap">
            {node.envVars.length} ENV
          </span>
        </div>
        <p className="text-[11px] text-[var(--ink-secondary)] leading-snug">{node.subtitle}</p>
        {!compact && (
          <p className="text-[10px] font-mono text-[var(--ink-muted)]">{node.portOrProto}</p>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h3 className="text-base font-semibold text-[var(--ink-primary)]">
              Mapa visual de arquitectura federada (4 capas)
            </h3>
            <InfoTooltip
              title="Diagrama interactivo"
              text="Haz clic en cualquier bloque para ver qué variables de entorno usa, cómo funciona en emergencias reales y saltar directamente a su panel."
            />
          </div>
          <span className="text-xs text-[var(--ink-muted)]">
            Clic en cada nodo para inspeccionar manual y ENV
          </span>
        </div>
      )}

      {/* Layered flow diagram */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-4 sm:p-5 space-y-3">
        {/* Layer 1 */}
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Capa 1 · Edge extremo (señal degradada / offline)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {edgeNodes.map((n) => renderNodeCard(n))}
          </div>
        </div>

        {/* Connector arrow SVG */}
        <div className="flex justify-center py-0.5 text-[var(--ink-muted)]" aria-hidden="true">
          <svg width="240" height="22" viewBox="0 0 240 22" className="max-w-full">
            <path d="M60 0 V11 H120 V19 M180 0 V11 H120" fill="none" stroke="currentColor" strokeWidth="1.25" strokeDasharray="4 3" />
            <path d="M115 14 L120 20 L125 14" fill="none" stroke="currentColor" strokeWidth="1.25" />
          </svg>
        </div>

        {/* Layer 2 */}
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Capa 2 · Subnodos provinciales y bridges (cPanel / VPS)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {subnodes.map((n) => renderNodeCard(n))}
          </div>
        </div>

        <div className="flex justify-center py-0.5 text-[var(--accent)]" aria-hidden="true">
          <svg width="240" height="22" viewBox="0 0 240 22" className="max-w-full">
            <path d="M60 0 V11 H120 V19 M180 0 V11 H120" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M115 14 L120 20 L125 14" fill="none" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </div>

        {/* Layer 3 — MAIN */}
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
            Capa 3 · Nodo MAIN (autoridad, ontología y API pública)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {mainNodes.map((n) => renderNodeCard(n, 'main'))}
          </div>
        </div>

        {/* Split arrows: Fase 1 public vs Firewall Fase 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 items-start">
          <div className="lg:col-span-8 space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Capa 4 · Salida pública Fase 1 (sin datos personales)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ecoNodes.map((n) => renderNodeCard(n))}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-300 inline-flex items-center gap-1">
              <ShieldAlert className="w-3 h-3" aria-hidden="true" />
              Firewall Fase 2 (aislado)
            </p>
            {renderNodeCard(vaultNode, 'firewall')}
            {!compact && (
              <p className="text-[11px] text-[var(--ink-muted)] leading-snug pt-0.5">
                Bloqueo programático impide que personas o mascotas desaparecidas salgan a RSS, .lnd, Atlas, redir.page, Instatic o EmDash.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Node Detail Modal */}
      <DetailModal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || ''}
        subtitle={selected ? `${selected.subtitle} · ${selected.portOrProto}` : ''}
        footer={
          selected && (
            <>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="min-h-[38px] px-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
              >
                Cerrar
              </button>
              {selected.jumpView && onNavigateView && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selected.jumpView!;
                    setSelected(null);
                    onNavigateView(target);
                  }}
                  className="min-h-[38px] px-4 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  Ir a este módulo <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )
        }
      >
        {selected && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{selected.summary}</p>

            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Cómo opera en la red
              </h4>
              <ul className="space-y-1.5 text-xs text-[var(--ink-primary)] list-disc pl-5">
                {selected.howItWorks.map((line, i) => (
                  <li key={i} className="leading-relaxed">{line}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3 space-y-1.5">
              <h4 className="text-xs font-semibold text-[var(--ink-primary)]">
                Regla de privacidad / Fase 2
              </h4>
              <p className="text-xs text-[var(--ink-secondary)]">{selected.phase2Rule}</p>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Variables de entorno vinculadas
              </h4>
              <div className="flex flex-wrap gap-2">
                {selected.envVars.map((v) => (
                  <code
                    key={v}
                    className="px-2 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[11px] font-mono text-[var(--ink-primary)]"
                  >
                    {v}
                  </code>
                ))}
              </div>
              {onNavigateView && (
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    onNavigateView('stack');
                  }}
                  className="text-xs text-[var(--accent)] hover:underline inline-flex items-center gap-1 pt-1 cursor-pointer"
                >
                  Ver manual completo de estas variables <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        )}
      </DetailModal>
    </div>
  );
}
