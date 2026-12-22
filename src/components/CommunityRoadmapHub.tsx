import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Download, ExternalLink, Layers, Plus, Puzzle, Server, ShieldAlert, ThumbsUp } from 'lucide-react';
import { EXTENSION_CONTRACT_SNIPPET, listExtensions, PLUGIN_HOOKS } from '../extensions/registry';

interface CommunityIdea {
  id: string;
  code: string;
  title: string;
  summary: string;
  category: string;
  status: 'idea_propuesta' | 'en_evaluacion' | 'planificada' | 'en_desarrollo' | 'completada' | 'descartada';
  rationale: string;
  author_label: string;
  votes: number;
  created_at: string;
}

const STACK_TABLE: Array<{
  feature: string;
  stack: string;
  purpose: string;
  why: string;
  avoided: string;
}> = [
  {
    feature: 'Interfaz web y accesibilidad',
    stack: 'React 19 + TypeScript + Tailwind CSS v4',
    purpose: 'Experiencia clara para ciudadanía, PC y móvil con temas Papel / Sepia / Carbón independientes del sistema.',
    why: 'Permite componentes modulares, alto contraste controlado y bajo cansancio visual.',
    avoided: 'No depender del modo oscuro del SO ni mezclar estilos CSS dispersos.',
  },
  {
    feature: 'Operación sin conexión (PWA)',
    stack: 'vite-plugin-pwa (Workbox) + colas localStorage',
    purpose: 'Instalar la app y registrar reportes o escaneos QR en zonas sin señal.',
    why: 'Sincronización diferida con Idempotency-Key evita perder datos o duplicar registros.',
    avoided: 'No exigir apps nativas pesadas ni tiendas cerradas en emergencias.',
  },
  {
    feature: 'Directorio oficial y mapa',
    stack: 'Google Maps Platform + PDF MTDH 2026 + GeoJSON',
    purpose: 'Mostrar primero los 53 puntos públicos del Estado, luego empresas y ONG/ciudadanía.',
    why: 'Complementa al Estado sin quitarle protagonismo y permite rutas vehiculares.',
    avoided: 'No inventar centros falsos ni ocultar la fuente oficial gob.ec.',
  },
  {
    feature: 'Noticias y alertas RSS',
    stack: 'Express + parser XML seguro (13 feeds verificados)',
    purpose: 'Unificar fuentes públicas (SNGR, ECU 911, MTDH, MSP, INAMHI, Defensa, Presidencia) y medios privados.',
    why: 'RSS abierto funciona sin algoritmos opacos y permite puentes opcionales (FreshRSS/RSSHub).',
    avoided: 'No incrustar scrapers frágiles ni exponer claves en el navegador.',
  },
  {
    feature: 'Gobernanza y seguridad',
    stack: 'Cifrado AES-256-GCM + cadena SHA-256 + canal interno',
    purpose: 'Aprobar entidades antes de asignar gestores y evitar estafas por WhatsApp/teléfonos expuestos.',
    why: 'Toda acción queda auditada con marca de tiempo, rol e IP enmascarada.',
    avoided: 'No publicar teléfonos personales ni dejar que la IA apruebe sola.',
  },
  {
    feature: 'Entregas QR e informes .lnd',
    stack: 'QR SVG + redir.page opcional + Paquidermus .lnd',
    purpose: 'Confirmar recepciones físicas con firma/foto SHA-256 y exportar informes abiertos.',
    why: 'Elimina entregas ambiguas y habilita integración con Excel, QGIS, n8n y MCP.',
    avoided: 'No usar hojas de cálculo manuales sin trazabilidad ni formatos propietarios.',
  },
  {
    feature: 'Personas y mascotas (Fase 2)',
    stack: 'Módulo aislado (sin tablas compartidas)',
    purpose: 'Coincidencias visuales/descriptivas con verificación humana obligatoria.',
    why: 'Máxima protección LOPDP para menores, personas vulnerables y mascotas.',
    avoided: 'No compartir datos con feeds públicos, QR externos ni analíticas.',
  },
  {
    feature: 'Despliegue portable (GAD)',
    stack: 'Docker Compose / Node.js 24 + Express',
    purpose: 'Levantar una copia local ligera en municipios o comunidades sin internet estable.',
    why: 'Cero dependencias obligatorias de terceros para operar localmente.',
    avoided: 'No requerir múltiples clústeres complejos para una emergencia cantonal.',
  },
];

const STATUS_LABELS: Record<CommunityIdea['status'], string> = {
  idea_propuesta: 'Idea propuesta',
  en_evaluacion: 'En evaluación',
  planificada: 'Planificada',
  en_desarrollo: 'En desarrollo',
  completada: 'Completada',
  descartada: 'Descartada (ver por qué)',
};

export default function CommunityRoadmapHub() {
  const [section, setSection] = useState<'stack' | 'roadmap' | 'extensions' | 'architecture'>('stack');
  const [ideas, setIdeas] = useState<CommunityIdea[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [copiedContract, setCopiedContract] = useState(false);

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState('rss_fuentes');
  const [author, setAuthor] = useState('');
  const [notice, setNotice] = useState('');

  const extensions = listExtensions();

  const loadIdeas = useCallback(async () => {
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await fetch(`/api/v1/community/ideas${qs}`);
      if (!res.ok) return;
      const d = (await res.json()) as { ideas?: CommunityIdea[] };
      setIdeas(d.ideas || []);
    } catch {
      // Offline gracefully
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadIdeas();
  }, [loadIdeas]);

  const handleSubmitIdea = async (e: FormEvent) => {
    e.preventDefault();
    setNotice('');
    const res = await fetch('/api/v1/community/ideas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, summary, category, author_label: author }),
    });
    const d = (await res.json()) as { idea?: CommunityIdea; error?: string };
    if (!res.ok) {
      setNotice(d.error || 'No se pudo enviar la propuesta.');
      return;
    }
    setTitle('');
    setSummary('');
    setNotice(`Propuesta ${d.idea?.code} publicada en el roadmap abierto.`);
    void loadIdeas();
  };

  const handleVote = async (id: string) => {
    const res = await fetch(`/api/v1/community/ideas/${encodeURIComponent(id)}/vote`, {
      method: 'POST',
    });
    if (res.ok) void loadIdeas();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div className="space-y-1 max-w-2xl">
          <p className="text-xs font-medium text-[var(--accent-ink)]">
            Transparencia técnica y aportes abiertos · MITNC-1.0
          </p>
          <h2 className="text-2xl font-bold text-[var(--ink-primary)]">
            Stack, decisiones descartadas, extensiones y roadmap público
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            Consulta por qué se tomó cada decisión técnica para evitar reciclar ideas ya descartadas y suma propuestas o módulos nuevos.
          </p>
        </div>

        <div role="tablist" className="seg-bar flex flex-wrap gap-1 w-fit shrink-0">
          {([
            { id: 'stack', label: 'Stack y por qué', icon: Layers },
            { id: 'roadmap', label: 'Roadmap e ideas', icon: Plus },
            { id: 'extensions', label: 'Extensiones', icon: Puzzle },
            { id: 'architecture', label: 'Plugins y Python/AG2', icon: Server },
          ] as const).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={section === t.id}
                onClick={() => setSection(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  section === t.id ? 'seg-btn-active' : 'seg-btn-idle'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {section === 'stack' && (
        <div className="surface-panel overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[780px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] font-semibold">
                <th className="py-3 px-4">Módulo / Feature</th>
                <th className="py-3 px-4">Stack actual</th>
                <th className="py-3 px-4">Propósito general</th>
                <th className="py-3 px-4">Por qué se hizo así</th>
                <th className="py-3 px-4">Qué se evitó</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {STACK_TABLE.map((row) => (
                <tr key={row.feature} className="align-top">
                  <td className="py-3.5 px-4 font-semibold text-[var(--ink-primary)] whitespace-nowrap">{row.feature}</td>
                  <td className="py-3.5 px-4 font-mono text-[11px] text-[var(--accent-ink)]">{row.stack}</td>
                  <td className="py-3.5 px-4 text-[var(--ink-secondary)] leading-relaxed">{row.purpose}</td>
                  <td className="py-3.5 px-4 text-[var(--ink-primary)] leading-relaxed">{row.why}</td>
                  <td className="py-3.5 px-4 text-[var(--ink-muted)] leading-relaxed">{row.avoided}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {section === 'roadmap' && (
        <div className="space-y-6">
          <form onSubmit={handleSubmitIdea} className="surface-panel p-5 space-y-4">
            <h3 className="text-base font-semibold text-[var(--ink-primary)]">
              Proponer una idea, mejora o fuente nueva
            </h3>
            {notice && <p role="status" className="surface-tinted px-3.5 py-2 text-xs">{notice}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 block space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                <span>Título breve *</span>
                <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej. Feed RSS de bomberos provinciales" className="nb-input w-full px-3 py-2 text-xs font-normal" />
              </label>
              <label className="block space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                <span>Categoría</span>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="nb-input w-full px-3 py-2 text-xs font-normal">
                  <option value="rss_fuentes">RSS y fuentes</option>
                  <option value="mapa_gis">Mapa y GIS</option>
                  <option value="offline_pwa">Offline / PWA</option>
                  <option value="donaciones_qr">Donaciones y QR</option>
                  <option value="accesibilidad">Accesibilidad e idiomas</option>
                  <option value="integraciones_api">Integraciones y API</option>
                  <option value="seguridad_lopdp">Seguridad y privacidad</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 block space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                <span>Descripción y problema que resuelve *</span>
                <textarea required rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Explica brevemente qué necesidad real atiende..." className="nb-input w-full px-3 py-2 text-xs font-normal" />
              </label>
              <label className="block space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                <span>Tu nombre / colectivo (opcional)</span>
                <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Ciudadano, GAD, universidad..." className="nb-input w-full px-3 py-2 text-xs font-normal" />
              </label>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="nb-btn nb-btn-primary px-4 py-2 text-xs cursor-pointer">
                Publicar en roadmap abierto
              </button>
            </div>
          </form>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--ink-muted)] font-medium">Filtrar estado:</span>
            {(['', 'completada', 'en_desarrollo', 'planificada', 'idea_propuesta', 'descartada'] as const).map((st) => (
              <button
                key={st || 'all'}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  statusFilter === st ? 'chip-soft-active' : 'chip-soft'
                }`}
              >
                {st ? STATUS_LABELS[st] : 'Todas'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ideas.map((idea) => (
              <article key={idea.id} className="surface-panel p-5 space-y-2.5 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-[var(--ink-muted)]">{idea.code} · {idea.category}</span>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        idea.status === 'descartada'
                          ? 'bg-red-100 dark:bg-red-950/40 text-red-800 dark:text-red-300'
                          : 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                      }`}
                    >
                      {STATUS_LABELS[idea.status]}
                    </span>
                  </div>
                  <h4 className="text-sm font-semibold text-[var(--ink-primary)]">{idea.title}</h4>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{idea.summary}</p>
                  <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                    <strong>Motivo / decisión:</strong> {idea.rationale}
                  </p>
                </div>

                <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs">
                  <span className="text-[var(--ink-muted)]">{idea.author_label}</span>
                  {idea.status !== 'descartada' && (
                    <button
                      type="button"
                      onClick={() => void handleVote(idea.id)}
                      className="nb-btn nb-btn-soft px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer tabular-nums"
                    >
                      <ThumbsUp className="w-3 h-3" aria-hidden="true" />
                      Apoyar ({idea.votes})
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {section === 'extensions' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {extensions.map((ext) => (
              <article key={ext.id} className="surface-panel p-5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono text-[var(--ink-muted)]">{ext.kind} · v{ext.version}</span>
                  <span className={ext.status === 'active' ? 'font-semibold text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'}>
                    {ext.status === 'active' ? 'Activo' : 'Abierto a aportes'}
                  </span>
                </div>
                <h4 className="text-sm font-semibold text-[var(--ink-primary)]">{ext.name}</h4>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{ext.description}</p>
                <p className="text-[11px] font-mono text-[var(--ink-muted)]">Entrada: {ext.entry_hint}</p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Requisitos: {ext.security_requirements.join(' · ')}
                </p>
              </article>
            ))}
          </div>

          <div className="surface-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink-primary)]">
                Contrato para registrar un módulo comunitario (`src/extensions/registry.ts`)
              </span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(EXTENSION_CONTRACT_SNIPPET);
                  setCopiedContract(true);
                  window.setTimeout(() => setCopiedContract(false), 1800);
                }}
                className="nb-btn px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedContract ? <Check className="w-3 h-3" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                {copiedContract ? 'Copiado' : 'Copiar'}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-[var(--ink-secondary)] overflow-x-auto leading-relaxed">
              {EXTENSION_CONTRACT_SNIPPET}
            </pre>
          </div>
        </div>
      )}

      {section === 'architecture' && (
        <div className="space-y-5">
          <div className="surface-panel p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                  Arquitectura de plugins tipo WordPress (6 hooks + RBAC + aislamiento Fase 2)
                </h4>
                <p className="text-xs text-[var(--ink-secondary)] mt-1">
                  Cada extensión comunitaria se conecta a hooks con reglas de seguridad claras y nunca obtiene permiso sobre Personas y mascotas ni aprobaciones humanas.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href="/docs/ARQUITECTURA_PLUGINS_MCP_RBAC.md"
                  target="_blank"
                  rel="noreferrer"
                  className="nb-btn px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  Guía completa (.md)
                </a>
                <a
                  href="/api/v1/architecture/plugins.json"
                  target="_blank"
                  rel="noreferrer"
                  className="nb-btn nb-btn-soft px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  plugins.json
                </a>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] text-[var(--ink-secondary)]">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Hook</th>
                    <th className="py-2 px-3 font-semibold">Cuándo se ejecuta</th>
                    <th className="py-2 px-3 font-semibold">Uso permitido</th>
                    <th className="py-2 px-3 font-semibold">Límite obligatorio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-[var(--ink-secondary)]">
                  {PLUGIN_HOOKS.map((h) => (
                    <tr key={h.name}>
                      <td className="py-2 px-3 font-mono font-semibold text-[var(--ink-primary)] whitespace-nowrap">{h.name}</td>
                      <td className="py-2 px-3">{h.trigger}</td>
                      <td className="py-2 px-3">{h.allowed}</td>
                      <td className="py-2 px-3">{h.hard_guardrail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="surface-panel p-5 space-y-3">
              <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                Configuración cPanel → Setup Python App (WSGI ligero)
              </h4>
              <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                En hosting compartido (2 GB RAM, 30 Entry Processes) corre únicamente <code className="font-mono">passenger_wsgi.py</code> + <code className="font-mono">app.py</code> (stdlib pura). El worker multi-agente <strong>AG2</strong> va aislado en el VPS de Easypanel.
              </p>
              <dl className="divide-y divide-[var(--border-hairline)] text-xs">
                {[
                  ['Python version', '3.11 o superior'],
                  ['Application root', 'ayuda_python_bridge'],
                  ['Application URL', 'py.ayudaecuador.online (o /py)'],
                  ['Application startup file', 'passenger_wsgi.py'],
                  ['Application Entry point', 'application'],
                ].map(([label, val]) => (
                  <div key={label} className="py-2 flex items-center justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">{label}</dt>
                    <dd className="font-mono font-semibold text-[var(--ink-primary)] text-right">{val}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap gap-2 pt-1">
                {[
                  { label: 'passenger_wsgi.py', href: '/portable/cpanel-python/passenger_wsgi.py', dl: 'passenger_wsgi.py' },
                  { label: 'app.py', href: '/portable/cpanel-python/app.py', dl: 'app.py' },
                  { label: 'ag2_triage_worker.py', href: '/portable/cpanel-python/ag2_triage_worker.py', dl: 'ag2_triage_worker.py' },
                  { label: 'README WSGI/AG2', href: '/portable/cpanel-python/README_CPANEL_PYTHON_AG2.md', dl: 'README_CPANEL_PYTHON_AG2.md' },
                ].map((f) => (
                  <a
                    key={f.label}
                    href={f.href}
                    download={f.dl}
                    className="nb-btn px-2.5 py-1 text-[11px] inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" aria-hidden="true" />
                    {f.label}
                  </a>
                ))}
              </div>
            </div>

            <div className="surface-panel p-5 space-y-3">
              <div className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-[var(--accent-ink)] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                    Evaluación de MCP y recursos externos
                  </h4>
                  <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                    Ningún token privado (como Bearer de MCP externos) se guarda en código, Git ni navegador.
                  </p>
                </div>
              </div>
              <div className="divide-y divide-[var(--border-hairline)] text-xs">
                {[
                  ['AG2 (ag2ai/ag2)', 'Opcional en VPS Easypanel', 'AG2 v1.0+ con MCPToolkit de solo lectura; cero auto-aprobación.'],
                  ['Ingot UI / Loopo', 'Loopo MIT / otros Pro', 'Referencia de diseño cálido; token MCP solo en .env local (50 calls/día).'],
                  ['Deft MCP', 'Solo desarrollo', 'Guías SKILL.md de UI; no requerido en producción.'],
                  ['Open AI Index', 'Referencia', 'Comparador semanal de modelos para optimizar costos.'],
                  ['FreeSVGIcons', 'Uso selectivo build-time', 'Revisar licencia por pack; nunca permitir SVG subidos por usuarios.'],
                  ['fiscalbase/sealbound', 'Adaptado (recibos HMAC)', 'Sellos SHA-256 + HMAC encadenados en bitácora de voluntarios para evitar robo de autoría.'],
                  ['webxtract.taekim.dev', 'Adaptado en TS puro', 'Extractor HTML/texto sin navegador ni Puppeteer (/api/v1/extract/clean) con redacción PII.'],
                  ['MapLarge/flat-file-feeds', 'Adoptado', 'Endpoints planos CSV RFC 4180 seguros (/api/v1/public/centers.csv y activities.csv).'],
                  ['VerifiedJoseph/vigilant', 'Adoptado (compatible)', 'JSON Feed 1.1 (/alerts.json) + manifiesto SHA-256 (/feeds-manifest.json) para ntfy/Gotify.'],
                  ['alibaba/zvec', 'Adaptado (in-process)', 'Índice de búsqueda en memoria sin demonio C++ externo, apto para cPanel y Cloud Run.'],
                  ['gogoymh/auto-ontology-mcp', 'Adaptado (ontología)', 'Expansión semántica humanitaria Ecuador en /api/v1/search/semantic (sin exponer BD).'],
                  ['RSS-Bridge / aggregator', 'Conector externo opcional', 'Útil en VPS propio para fuentes sin RSS nativo; nunca dentro del hosting compartido.'],
                  ['duozokker/bridge-anything', 'Patrón para GAD externos', 'Guía opcional para conectar ERPs heredados municipales vía REST/MCP de solo lectura.'],
                  ['krishpranav/socialosint', 'Descartado (LOPDP)', 'Búsqueda de correos/filtraciones sociales choca con ética humanitaria y LOPDP Ecuador.'],
                  ['liamjogal/atlas', 'Descartado', 'Terreno 3D OpenGL innecesario para directorios rápidos offline en móvil.'],
                ].map(([name, status, note]) => (
                  <div key={name} className="py-2 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink-primary)]">{name}</span>
                      <span className="text-[11px] text-[var(--ink-muted)]">{status}</span>
                    </div>
                    <p className="text-[var(--ink-secondary)]">{note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
