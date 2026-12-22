import { useState } from 'react';
import { Check, Copy, Download, ExternalLink, FileText, ShieldCheck, Terminal, Users } from 'lucide-react';

interface CommunityDocsPageProps {
  onOpenApiTab: () => void;
  onJumpToView: (view: 'help' | 'verification' | 'reunification' | 'reports') => void;
  onOpenPrivacy: () => void;
}

type AudienceFilter = 'todos' | 'ciudadania' | 'periodistas' | 'empresas' | 'dev';

const CONTRIBUTION_TRACKS: Array<{
  id: string;
  audience: Exclude<AudienceFilter, 'todos'>;
  role: string;
  title: string;
  summary: string;
  actions: string[];
  ctaLabel: string;
  targetView: 'help' | 'verification' | 'reunification' | 'reports' | 'api';
}> = [
  {
    id: 'ciudadania',
    audience: 'ciudadania',
    role: 'Ciudadanos y voluntarios',
    title: 'Reporta datos reales y ayuda en terreno',
    summary:
      'Ayuda a mantener vivo el directorio verificando horarios, necesidades urgentes y ubicaciones de centros de acopio en tu cantón.',
    actions: [
      'Comparte emergencias únicamente con un enlace HTTPS verificable.',
      'Señala noticias o videos dudosos para que un periodista los contraste.',
      'Comparte el QR de seguimiento al entregar donaciones en un centro.',
    ],
    ctaLabel: 'Ir al directorio de ayuda',
    targetView: 'help',
  },
  {
    id: 'periodistas',
    audience: 'periodistas',
    role: 'Periodistas y verificadores',
    title: 'Protege a la población contra la desinformación',
    summary:
      'Utiliza la mesa editorial para evaluar enlaces de redes sociales, fotos, capturas y documentos PDF con huella digital SHA-256.',
    actions: [
      'Detecta archivos o cadenas recicladas mediante duplicados automáticos.',
      'Publica veredictos claros respaldados con fuentes públicas de contraste.',
      'Valida, monitorea o cierra emergencias reales desde el registro oficial.',
    ],
    ctaLabel: 'Abrir mesa de verificación',
    targetView: 'verification',
  },
  {
    id: 'empresas',
    audience: 'empresas',
    role: 'Empresas y donantes',
    title: 'Canaliza aportes con trazabilidad y monitoreo abierto',
    summary:
      'Prioriza entregas según urgencia real y emergencias validadas, sigue cada caja con QR y consulta el feed abierto RSS + .lnd.',
    actions: [
      'Filtra entidades activas por provincia y tipo de insumo aceptado.',
      'Genera folios DON-EC con etiquetas QR imprimibles para bodega y transporte.',
      'Integra alertas a tus equipos mediante informes .lnd o webhooks firmados.',
    ],
    ctaLabel: 'Crear informe a la medida',
    targetView: 'reports',
  },
  {
    id: 'dev',
    audience: 'dev',
    role: 'Desarrolladores y DevOps',
    title: 'Mejora el código, la seguridad y los conectores',
    summary:
      'El proyecto es auditable y modular (React 19, TypeScript, Tailwind v4, Express, OpenAPI 3.1 y MCP). Necesitamos apoyo en persistencia, PWA y pruebas.',
    actions: [
      'Conecta almacenes de memoria a MariaDB o PostgreSQL manteniendo las mismas interfaces.',
      'Añade soporte sin conexión (PWA), accesibilidad y pruebas automatizadas.',
      'Crea plantillas n8n, bots informativos de solo lectura o capas GIS cantonales.',
    ],
    ctaLabel: 'Explorar API y MCP',
    targetView: 'api',
  },
];

const TOC_ITEMS = [
  { id: 'invitacion', label: '01. Invitación abierta' },
  { id: 'participar', label: '02. Cómo participar' },
  { id: 'uso-ciudadano', label: '03. Guía para ciudadanía' },
  { id: 'arquitectura', label: '04. Arquitectura y arranque' },
  { id: 'endpoints', label: '05. API, feeds y archivos' },
  { id: 'seguridad', label: '06. Seguridad y privacidad' },
  { id: 'contribucion', label: '07. Flujo de contribución' },
  { id: 'licencia', label: '08. Licencia MITNC-1.0' },
];

const API_GROUPS: Array<{
  title: string;
  routes: Array<{ method: string; path: string; note: string }>;
}> = [
  {
    title: 'Contratos, RSS 2.0 y documentación viva',
    routes: [
      { method: 'GET', path: '/api/v1/openapi.json', note: 'Especificación OpenAPI 3.1 autodescubrible' },
      { method: 'GET', path: '/api/v1/sync/manifest.json', note: 'Manifiesto offline-sync, RSS, ODBC, Apprise y Authentik' },
      { method: 'GET', path: '/api/v1/agent-playbook.json', note: 'Roles, compuertas humanas y conectores MCP' },
      { method: 'GET', path: '/api/v1/feeds/all.rss', note: 'Feed RSS 2.0 unificado sin PII' },
      { method: 'GET', path: '/api/v1/feeds/emergencies.rss', note: 'Feed RSS 2.0 de emergencias validadas' },
      { method: 'GET', path: '/api/v1/feeds/factcheck.rss', note: 'Feed RSS 2.0 de verificaciones periodísticas' },
      { method: 'GET', path: '/api/v1/feeds/needs.rss', note: 'Feed RSS 2.0 de necesidades críticas' },
      { method: 'GET', path: '/docs/DOCUMENTACION_COLABORADORES.md', note: 'Guía extensa para comunidad y desarrolladores' },
      { method: 'GET', path: '/docs/ESPECIFICACION_INTEGRACIONES_OFFLINE_SYNC.md', note: 'Especificación offline-sync, MCP/API/ODBC/File Import, roles, Apprise y Authentik' },
      { method: 'GET', path: '/docs/ARQUITECTURA_PLUGINS_MCP_RBAC.md', note: 'Arquitectura modular tipo WordPress, hooks, RBAC, MCP, Python WSGI y AG2' },
      { method: 'GET', path: '/api/v1/architecture/plugins.json', note: 'Manifiesto vivo de hooks, roles RBAC y ecosistema externo' },
      { method: 'GET', path: '/api/v1/portable/cpanel-wsgi.json', note: 'Mapeo exacto cPanel Python App + worker opcional AG2 en VPS' },
      { method: 'GET', path: '/LICENSE', note: 'Texto íntegro de la licencia MITNC-1.0' },
    ],
  },
  {
    title: 'Directorio abierto y donaciones con QR',
    routes: [
      { method: 'GET', path: '/api/public/centers', note: 'Entidades verificadas sin datos personales (PII)' },
      { method: 'GET', path: '/api/v1/public/centers.geojson', note: 'Capa GeoJSON RFC 7946 para QGIS / mapas' },
      { method: 'GET', path: '/api/v1/public/centers.lnd', note: 'Feed verificable LANDDY .lnd 1.1' },
      { method: 'POST', path: '/api/v1/donations/match', note: 'Priorizador por urgencia y emergencias validadas' },
      { method: 'POST', path: '/api/v1/donations', note: 'Generación de folio DON-EC y seguimiento' },
      { method: 'GET', path: '/api/v1/donations/:folio/qr', note: 'Código QR SVG imprimible del lote' },
    ],
  },
  {
    title: 'Emergencias validadas y verificación periodística',
    routes: [
      { method: 'GET', path: '/api/v1/emergencies', note: 'Emergencias registradas y validadas con fuente HTTPS' },
      { method: 'POST', path: '/api/v1/emergencies', note: 'Alta de emergencia (queda pendiente para revisión editorial)' },
      { method: 'PATCH', path: '/api/v1/emergencies/:id/status', note: 'Validación/cierre exclusivo para roles editoriales' },
      { method: 'GET', path: '/api/v1/factcheck', note: 'Consulta pública de verificaciones y veredictos' },
      { method: 'POST', path: '/api/v1/factcheck', note: 'Reporte de enlace, foto, PDF o texto con SHA-256' },
      { method: 'PATCH', path: '/api/v1/factcheck/:id/review', note: 'Publicación humana de veredicto periodístico' },
      { method: 'GET', path: '/api/v1/intelligence/feeds', note: 'RSS oficial en vivo + emergencias + verificaciones' },
    ],
  },
  {
    title: 'Fase 2 aislada (Personas y mascotas)',
    routes: [
      { method: 'GET', path: '/api/v2/reunification/cases', note: 'Casos saneados sin teléfonos ni direcciones exactas' },
      { method: 'POST', path: '/api/v2/reunification/cases', note: 'Alta aislada (sin redir.page ni paquidermus)' },
      { method: 'POST', path: '/api/v2/reunification/cases/:id/claims', note: 'Solicitud de entrega sujeta a verificación humana' },
    ],
  },
];

const SECURITY_INVARIANTS = [
  {
    title: 'Aprobación humana obligatoria',
    detail:
      'La IA nunca aprueba centros, valida emergencias, publica veredictos periodísticos ni entrega personas o mascotas sin confirmación humana.',
  },
  {
    title: 'Fuentes HTTPS con protección anti-SSRF',
    detail:
      'Cada URL externa se valida con resolución DNS antes de consultarse, bloqueando enlaces HTTP inseguros y direcciones privadas.',
  },
  {
    title: 'Archivos permitidos y detección SHA-256',
    detail:
      'Solo se aceptan JPG, PNG, WebP, PDF y TXT (máximo 3 MB). Se bloquean SVG y HTML, se limpian metadatos EXIF en navegador y se detectan duplicados.',
  },
  {
    title: 'Privacidad LOPDP Ecuador desde el diseño',
    detail:
      'Ningún feed público, GeoJSON o .lnd expone cédulas, RUC, correos, teléfonos personales ni direcciones IP en texto plano.',
  },
  {
    title: 'Aislamiento estricto de Personas y mascotas',
    detail:
      'Los reportes de Fase 2 nunca pasan por acortadores de terceros, analíticas externas, índices .lnd ni tablas de donaciones.',
  },
  {
    title: 'Secretos exclusivamente en servidor',
    detail:
      'Las claves de IA, mapas de servidor, redir.page o Paquidermus jamás se incrustan en el cliente web ni en el código fuente público.',
  },
];

const QUICKSTART_CMD = `npm install
cp .env.example .env
npm run dev
# Verificar tipos y compilar
npm run lint && npm run build`;

const REPO_TREE = `/
├── LICENSE                          # MIT + NO CLAUDE License (MITNC-1.0)
├── server.ts                        # Express, OpenAPI, MCP y guardias de seguridad
├── server/
│   ├── donationsStore.ts            # Priorizador y folios QR DON-EC
│   └── editorialStore.ts            # Emergencias validadas y fact-checking SHA-256
├── src/components/
│   ├── SiteDeckPreview.tsx          # Mapa y directorio ciudadano
│   ├── DonorPortalSection.tsx       # Donaciones y QR imprimibles
│   ├── TacticalNewsPanel.tsx        # RSS oficial + emergencias + verificaciones
│   ├── FactCheckDesk.tsx            # Mesa editorial anti-desinformación
│   ├── ReunificationPhase2Deck.tsx  # Personas y mascotas (aislado)
│   ├── LndReportBuilder.tsx         # Informes a la medida (.lnd / JSON)
│   ├── ApiMcpHub.tsx                # Explorador API, webhooks HMAC y MCP
│   └── CommunityDocsPage.tsx        # Esta página abierta de comunidad y guía
└── docs/
    ├── DOCUMENTACION_COLABORADORES.md
    ├── ARQUITECTURA_FASE1.md
    ├── FASE2_BUSQUEDA_PERSONAS_MASCOTAS.md
    ├── INTEGRACIONES_Y_CONECTORES.md
    └── ROLES_ACCIONES_AGENTICAS.md`;

export default function CommunityDocsPage({
  onOpenApiTab,
  onJumpToView,
  onOpenPrivacy,
}: CommunityDocsPageProps) {
  const [audience, setAudience] = useState<AudienceFilter>('todos');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [licensePreview, setLicensePreview] = useState<string | null>(null);
  const [licenseLoading, setLicenseLoading] = useState(false);

  const filteredTracks =
    audience === 'todos'
      ? CONTRIBUTION_TRACKS
      : CONTRIBUTION_TRACKS.filter((track) => track.audience === audience);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setCopiedId(null);
    }
  };

  const handleToggleLicense = async () => {
    if (licensePreview !== null) {
      setLicensePreview(null);
      return;
    }
    setLicenseLoading(true);
    try {
      const res = await fetch('/LICENSE');
      if (!res.ok) throw new Error('No se pudo cargar el archivo LICENSE.');
      const text = await res.text();
      setLicensePreview(text);
    } catch {
      setLicensePreview('Consulta el texto completo en https://github.com/the-shop/mitnc');
    } finally {
      setLicenseLoading(false);
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-10">
      {/* Inviting Hero */}
      <section className="border-b border-slate-200 pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-medium text-emerald-700">
            Código abierto cívico · Licencia MITNC-1.0
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight">
            Construye con nosotros ayuda verificada y abierta para Ecuador
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
            ayudaecuador.online es un proyecto colaborativo creado para complementar al ECU 911 con datos transparentes, trazabilidad de donaciones y lucha contra la desinformación. Invitamos a desarrolladores, periodistas, organizaciones, empresas y ciudadanos a auditarlo, mejorarlo y sumarse.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href="/docs/DOCUMENTACION_COLABORADORES.md"
              download="DOCUMENTACION_COLABORADORES.md"
              className="nb-btn nb-btn-primary px-4 py-2.5 text-xs inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Descargar guía completa (.md)
            </a>
            <a
              href="https://github.com/the-shop/mitnc"
              target="_blank"
              rel="noreferrer"
              className="nb-btn px-4 py-2.5 text-xs inline-flex items-center gap-2 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              Licencia MITNC-1.0
            </a>
            <button
              type="button"
              onClick={onOpenApiTab}
              className="text-xs font-medium text-slate-700 hover:text-slate-900 underline underline-offset-4 px-2 py-2 cursor-pointer whitespace-nowrap"
            >
              Explorar API y MCP
            </button>
          </div>
        </div>

        <div className="flex items-center gap-8 shrink-0">
          <div>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">100%</p>
            <p className="text-xs text-slate-500">Auditable</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">6</p>
            <p className="text-xs text-slate-500">Roles claros</p>
          </div>
          <div>
            <p className="text-2xl font-bold text-slate-900 tabular-nums">MITNC</p>
            <p className="text-xs text-slate-500">Versión 1.0</p>
          </div>
        </div>
      </section>

      {/* Main 2-column reading layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sticky Table of Contents */}
        <aside className="lg:col-span-3 lg:sticky lg:top-24 space-y-6">
          <div className="border border-slate-200 bg-white rounded-xl p-4 space-y-3">
            <p className="text-xs font-semibold text-slate-900">Contenido de esta guía</p>
            <nav aria-label="Índice de documentación" className="flex flex-col gap-1">
              {TOC_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className="text-left text-xs text-slate-600 hover:text-slate-900 py-1 px-2 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="border border-slate-200 bg-white rounded-xl p-4 space-y-2.5 text-xs text-slate-600">
            <p className="font-semibold text-slate-900">Documentos en el repositorio</p>
            <a
              href="/docs/DOCUMENTACION_COLABORADORES.md"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 hover:text-emerald-800 underline underline-offset-2"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>DOCUMENTACION_COLABORADORES.md</span>
            </a>
            <a
              href="/docs/ESPECIFICACION_INTEGRACIONES_OFFLINE_SYNC.md"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 hover:text-emerald-800 underline underline-offset-2"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>ESPECIFICACION_INTEGRACIONES_OFFLINE_SYNC.md</span>
            </a>
            <a
              href="/docs/ARQUITECTURA_PLUGINS_MCP_RBAC.md"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 hover:text-emerald-800 underline underline-offset-2"
            >
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>ARQUITECTURA_PLUGINS_MCP_RBAC.md</span>
            </a>
            <a
              href="/api/v1/sync/manifest.json"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 hover:text-emerald-800 underline underline-offset-2"
            >
              <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>sync/manifest.json</span>
            </a>
            <a
              href="/LICENSE"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 hover:text-emerald-800 underline underline-offset-2"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>LICENSE (MITNC-1.0)</span>
            </a>
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 hover:text-emerald-800 underline underline-offset-2"
            >
              <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>openapi.json (OpenAPI 3.1)</span>
            </a>
            <a
              href="/api/v1/portable/manifest.json"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 hover:text-emerald-800 underline underline-offset-2"
            >
              <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>portable/manifest.json (Kit GAD)</span>
            </a>
            <p className="pt-2 border-t border-slate-100 text-slate-500">
              Kit portable para emergencias sin internet: <code className="font-mono">portable/docker-compose.portable.yml</code> y <code className="font-mono">portable/start-portable.sh</code>.
            </p>
            <p className="pt-2 border-t border-slate-100 text-slate-500">
              Contacto cívico y seguridad:{' '}
              <a
                href="mailto:info@ayudaecuador.online"
                className="text-slate-800 underline underline-offset-2"
              >
                info@ayudaecuador.online
              </a>
            </p>
          </div>
        </aside>

        {/* Extensive documentation body */}
        <article className="lg:col-span-9 space-y-12 min-w-0">
          {/* 01. Invitación abierta */}
          <section id="invitacion" className="scroll-mt-24 space-y-4">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              01. Por qué abrimos este proyecto
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-3xl">
              En emergencias climáticas, volcánicas, sísmicas o humanitarias, el ruido en redes sociales y la duplicación de pedidos dificultan que la ayuda llegue donde más se necesita. Esta iniciativa nace como una infraestructura cívica abierta que cualquier comunidad, municipio, universidad, medio de comunicación o equipo de ingeniería puede estudiar y adaptar.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              <div className="border-t border-slate-200 pt-4 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">Sin emergencias inventadas</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Toda emergencia debe registrarse y validarse con al menos una fuente HTTPS pública. No se reciclan decretos antiguos ni ejemplos ficticios.
                </p>
              </div>
              <div className="border-t border-slate-200 pt-4 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">Control humano siempre</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Las herramientas de IA ayudan a ordenar notas, detectar señales o comparar fotos, pero nunca publican ni aprueban entregas por su cuenta.
                </p>
              </div>
              <div className="border-t border-slate-200 pt-4 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900">Privacidad protegida</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Alineado a la LOPDP Ecuador: datos públicos minimizados y aislamiento absoluto del módulo de búsqueda de personas y mascotas.
                </p>
              </div>
            </div>
          </section>

          {/* 02. Cómo participar */}
          <section id="participar" className="scroll-mt-24 space-y-5 border-t border-slate-200 pt-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  02. Cómo puedes participar
                </h2>
                <p className="text-sm text-slate-600">
                  No necesitas saber programar para ayudar. Filtra según tu perfil:
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'ciudadania', label: 'Ciudadanía' },
                    { id: 'periodistas', label: 'Periodistas' },
                    { id: 'empresas', label: 'Empresas' },
                    { id: 'dev', label: 'Dev' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAudience(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      audience === tab.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredTracks.map((track) => (
                <div
                  key={track.id}
                  className="border border-slate-200 bg-white rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <p className="text-xs font-medium text-emerald-700">{track.role}</p>
                    <h3 className="text-base font-bold text-slate-900">{track.title}</h3>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {track.summary}
                    </p>
                    <ul className="space-y-1.5 pt-1 text-xs text-slate-700 list-disc pl-4">
                      {track.actions.map((action) => (
                        <li key={action}>{action}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        track.targetView === 'api'
                          ? onOpenApiTab()
                          : onJumpToView(track.targetView)
                      }
                      className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-4 cursor-pointer"
                    >
                      {track.ctaLabel}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 03. Guía para ciudadanía y periodistas */}
          <section id="uso-ciudadano" className="scroll-mt-24 space-y-5 border-t border-slate-200 pt-10">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              03. Guía práctica para ciudadanos, empresas y periodistas
            </h2>
            <div className="divide-y divide-slate-200 border border-slate-200 bg-white rounded-xl">
              {[
                {
                  title: 'Ayuda y directorio verificado',
                  text: 'Filtra centros activos por provincia e insumo aceptado. Antes de movilizar donaciones pesadas, confirma horarios y urgencias en la ficha de la entidad. En riesgo vital inmediato llama siempre al ECU 911.',
                },
                {
                  title: 'Donaciones con priorizador y QR de seguimiento',
                  text: 'Registra tu aporte indicando si donas como persona, empresa u organización. El sistema prioriza automáticamente según la urgencia local y las emergencias validadas, generando un folio DON-EC y un QR imprimible para pegar en cada caja.',
                },
                {
                  title: 'Verificación anti-desinformación (periodistas)',
                  text: 'Cualquier persona puede enviar un enlace de redes sociales, foto (JPG, PNG, WebP), PDF o texto sospechoso. El servidor genera una huella digital SHA-256 para alertar si el archivo ya circuló antes. Solo periodistas verificados u operadores autorizados publican veredictos finales.',
                },
                {
                  title: 'Registro y validación de emergencias',
                  text: 'Para incorporar una emergencia al monitor y al constructor de informes, es obligatorio incluir una fuente HTTPS pública. El envío ciudadano queda en espera de validación editorial antes de afectar prioridades.',
                },
                {
                  title: 'Personas y mascotas (privacidad reforzada)',
                  text: 'Usa descripciones o fotografías para encontrar coincidencias por ropa, señas, pelaje o collar. Nunca se muestran teléfonos ni direcciones exactas; toda entrega exige verificación humana de identidad.',
                },
                {
                  title: 'Informes a la medida (.lnd y JSON)',
                  text: 'Selecciona solo los campos que necesitas (entidades activas, necesidades críticas, emergencias validadas o feed verificable) y exporta en formato legible, JSON o LANDDY .lnd 1.1.',
                },
              ].map((item) => (
                <div key={item.title} className="p-5 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-8">
                  <h3 className="text-sm font-semibold text-slate-900 sm:w-64 shrink-0">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed flex-1">
                    {item.text}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 04. Arquitectura y arranque local */}
          <section id="arquitectura" className="scroll-mt-24 space-y-5 border-t border-slate-200 pt-10">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              04. Arquitectura técnica y arranque local
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
              La aplicación activa funciona con React 19, TypeScript, Vite 8, Tailwind CSS v4 y un servidor Node.js con Express que expone la API REST, los feeds públicos, los contratos OpenAPI/MCP y los guardias de seguridad. El repositorio conserva además contratos de referencia en PHP 8.4/Laravel y esquemas SQL en <code className="font-mono text-slate-900">/cpanel_deploy</code> y <code className="font-mono text-slate-900">/database</code>.
            </p>

            <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50">
                <span className="text-xs font-semibold text-slate-900">
                  Arranque rápido en local (Node.js 20+)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('quickstart', QUICKSTART_CMD)}
                  className="nb-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedId === 'quickstart' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copiar comandos
                    </>
                  )}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono text-slate-800 overflow-x-auto leading-relaxed bg-white">
                {QUICKSTART_CMD}
              </pre>
            </div>

            <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                <span className="text-xs font-semibold text-slate-900">
                  Estructura principal del repositorio
                </span>
              </div>
              <pre className="p-4 text-xs font-mono text-slate-700 overflow-x-auto leading-relaxed bg-white">
                {REPO_TREE}
              </pre>
            </div>

            <div className="overflow-x-auto border border-slate-200 bg-white rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Variable de entorno</th>
                    <th className="py-2.5 px-4 font-semibold">Ámbito</th>
                    <th className="py-2.5 px-4 font-semibold">Función</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-600">
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-slate-900">GEMINI_API_KEY</td>
                    <td className="py-2.5 px-4">Servidor</td>
                    <td className="py-2.5 px-4">Opcional. Asistencia editorial, extracción de notas y análisis visual en Fase 2.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-slate-900">REDIR_API_KEY</td>
                    <td className="py-2.5 px-4">Servidor</td>
                    <td className="py-2.5 px-4">Opcional. QR dinámicos y enlaces cortos de centros y lotes (solo Fase 1).</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-slate-900">PAQUIDERMUS_BASE_URL</td>
                    <td className="py-2.5 px-4">Servidor</td>
                    <td className="py-2.5 px-4">Opcional. Instancia propia de indexación LANDDY .lnd (solo Fase 1).</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-slate-900">PAQUIDERMUS_API_KEY</td>
                    <td className="py-2.5 px-4">Servidor</td>
                    <td className="py-2.5 px-4">Opcional. Clave de autenticación hacia Paquidermus Index.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-slate-900">LOPDP_DPO_EMAIL</td>
                    <td className="py-2.5 px-4">Servidor</td>
                    <td className="py-2.5 px-4">Correo público para atención de solicitudes de derechos ARCO+.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-mono text-slate-900">VITE_GOOGLE_MAPS_API_KEY</td>
                    <td className="py-2.5 px-4">Cliente restringida</td>
                    <td className="py-2.5 px-4">Opcional. Habilita Google Maps; si falta, la app usa OpenStreetMap.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* 05. Referencia resumida de API */}
          <section id="endpoints" className="scroll-mt-24 space-y-5 border-t border-slate-200 pt-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  05. API, feeds abiertos y contratos MCP
                </h2>
                <p className="text-sm text-slate-600">
                  Principales rutas disponibles en este servidor. Para probar webhooks y herramientas MCP abre la pestaña API y MCP.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenApiTab}
                className="nb-btn px-4 py-2 text-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                Abrir consola API y MCP
              </button>
            </div>

            <div className="space-y-5">
              {API_GROUPS.map((group) => (
                <div key={group.title} className="border border-slate-200 bg-white rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-900">
                    {group.title}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {group.routes.map((route) => (
                      <div
                        key={`${route.method}-${route.path}`}
                        className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-xs"
                      >
                        <span className="font-mono font-semibold text-emerald-800 w-14 shrink-0">
                          {route.method}
                        </span>
                        <code className="font-mono text-slate-900 sm:w-80 shrink-0 break-all">
                          {route.path}
                        </code>
                        <span className="text-slate-600 flex-1">{route.note}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 06. Seguridad y privacidad */}
          <section id="seguridad" className="scroll-mt-24 space-y-5 border-t border-slate-200 pt-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  06. Reglas de seguridad e invariantes obligatorios
                </h2>
                <p className="text-sm text-slate-600">
                  Todo aporte técnico debe preservar estas seis garantías sin excepciones.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-4 cursor-pointer whitespace-nowrap"
              >
                Ver política LOPDP y derechos ARCO+
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {SECURITY_INVARIANTS.map((inv) => (
                <div key={inv.title} className="border border-slate-200 bg-white rounded-xl p-5 space-y-1.5">
                  <h3 className="text-sm font-semibold text-slate-900">{inv.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{inv.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 07. Flujo de contribución */}
          <section id="contribucion" className="scroll-mt-24 space-y-5 border-t border-slate-200 pt-10">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              07. Flujo para colaboradores y código de conducta
            </h2>
            <div className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
              <ol className="space-y-3 text-sm text-slate-700 list-decimal pl-5 leading-relaxed">
                <li>
                  Crea una rama enfocada en un solo cambio (<code className="font-mono text-slate-900">feat/...</code>, <code className="font-mono text-slate-900">fix/...</code>, <code className="font-mono text-slate-900">docs/...</code> o <code className="font-mono text-slate-900">a11y/...</code>).
                </li>
                <li>
                  Mantén el diseño cívico calmado, accesible y en español claro. Nunca uses datos personales reales ni fotos de menores o víctimas en pruebas.
                </li>
                <li>
                  Ejecuta <code className="font-mono text-slate-900">npm run lint</code> y <code className="font-mono text-slate-900">npm run build</code> antes de enviar tu solicitud de cambios.
                </li>
                <li>
                  Describe en términos sencillos qué problema resuelve tu cambio, cómo probarlo y confirma que conservas la licencia <strong>MITNC-1.0</strong> y los créditos del proyecto.
                </li>
              </ol>
              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
                  <Users className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  Prioridades abiertas:
                </span>
                <span>Persistencia MariaDB/PostgreSQL</span>
                <span aria-hidden="true">·</span>
                <span>Modo sin conexión (PWA)</span>
                <span aria-hidden="true">·</span>
                <span>Pruebas E2E</span>
                <span aria-hidden="true">·</span>
                <span>Traducciones comunitarias</span>
              </div>
            </div>
          </section>

          {/* 08. Licencia MITNC-1.0 y créditos */}
          <section id="licencia" className="scroll-mt-24 space-y-5 border-t border-slate-200 pt-10">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              08. Licencia MITNC-1.0 y aporte de entusideas.com
            </h2>
            <div className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
              <div className="space-y-2">
                <p className="text-sm text-slate-700 leading-relaxed">
                  <strong>ayudaecuador.online</strong> es un aporte abierto de{' '}
                  <a
                    href="https://entusideas.com"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-slate-900 underline underline-offset-2 hover:text-emerald-800"
                  >
                    entusideas.com
                  </a>{' '}
                  publicado bajo la licencia{' '}
                  <a
                    href="https://github.com/the-shop/mitnc"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-slate-900 underline underline-offset-2 hover:text-emerald-800"
                  >
                    MIT + NO CLAUDE License (MITNC-1.0)
                  </a>{' '}
                  (<code className="font-mono text-xs text-slate-900">LicenseRef-MITNC-1.0</code>).
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Resumen informativo (no sustituye el texto legal): permite usar, estudiar, modificar, redistribuir y desplegar el proyecto de forma gratuita a personas, universidades, comunidades, ONGs, gobiernos y empresas no excluidas, conservando los avisos de copyright y la Sección 2. La Sección 2 excluye expresamente a Anthropic, PBC, sus afiliadas y sus sistemas automatizados (incluido Claude) de acceder, raspar, entrenar o reutilizar la obra, y añade una reserva expresa de derechos frente a minería de texto y datos (TDM). El software se entrega sin garantía (&ldquo;AS IS&rdquo;).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleToggleLicense}
                  className="nb-btn px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
                >
                  {licenseLoading
                    ? 'Cargando texto...'
                    : licensePreview !== null
                      ? 'Ocultar texto completo'
                      : 'Leer texto completo de LICENSE'}
                </button>
                <a
                  href="/LICENSE"
                  download="LICENSE"
                  className="nb-btn px-4 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Descargar LICENSE
                </a>
                <a
                  href="https://github.com/the-shop/mitnc"
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-emerald-800 hover:text-emerald-950 underline underline-offset-4 whitespace-nowrap"
                >
                  Fuente oficial en GitHub
                </a>
              </div>

              {licensePreview !== null && (
                <pre className="mt-4 p-4 border border-slate-200 bg-slate-50 rounded-lg text-[11px] font-mono text-slate-700 overflow-x-auto max-h-96 overflow-y-auto leading-relaxed whitespace-pre-wrap">
                  {licensePreview}
                </pre>
              )}
            </div>
          </section>
        </article>
      </div>
    </div>
  );
}
