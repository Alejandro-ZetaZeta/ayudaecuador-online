import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Network,
  Search,
  Server,
  SlidersHorizontal,
} from 'lucide-react';
import { ArchitectureGraph } from './ArchitectureGraph';
import { ActionMenu, DetailModal, InfoTooltip } from './ui/CompositePrimitives';

interface StackRow {
  layer: string;
  name: string;
  version: string;
  license: string;
  url: string;
  purpose: string;
}

interface EnvRow {
  name: string;
  group: string;
  service: string;
  required: 'Obligatoria' | 'Recomendada' | 'Opcional';
  scope: 'Servidor' | 'Cliente (VITE_)';
  phase2Policy: 'Bloqueado (solo Fase 1)' | 'Solo Fase 2 aislada' | 'Transversal';
  defaultValue: string;
  example: string;
  description: string;
  manual: string;
  testHint: string;
}

interface DocMeta {
  filename: string;
  title: string;
  bytes: number;
  lines: number;
}

type SubTab = 'stack' | 'env' | 'architecture' | 'easypanel' | 'lean' | 'full';

const INSTATIC_COMPOSE_SNIPPET = `services:
  instatic:
    image: ghcr.io/corebunch/instatic:latest
    restart: unless-stopped
    ports:
      - "\${INSTATIC_PORT:-3001}:3001"
    environment:
      PORT: "3001"
      NODE_ENV: "production"
      PUBLIC_SITE_URL: "\${INSTATIC_PUBLIC_URL:-https://ayudaecuador.online}"
      DATA_API_BASE_URL: "\${APP_URL:-https://app.ayudaecuador.online}"
    volumes:
      - instatic_storage:/app/storage
volumes:
  instatic_storage:`;

const EMDASH_COMPOSE_SNIPPET = `# EmDash CMS (emdash-cms/emdash) en Easypanel / Docker Compose
# Nota: diseñado sobre Astro + TypeScript y optimizado para Cloudflare
# Dynamic Workers (o runtime Node/workerd en contenedor).
services:
  emdash-docs:
    build:
      context: https://github.com/emdash-cms/emdash.git#main
    restart: unless-stopped
    ports:
      - "\${EMDASH_PORT:-4321}:4321"
    environment:
      NODE_ENV: "production"
      HOST: "0.0.0.0"
      PORT: "4321"
      SITE_URL: "\${EMDASH_PUBLIC_URL:-https://docs.ayudaecuador.online}"
      EMDASH_MCP_ENABLED: "\${EMDASH_MCP_ENABLED:-true}"
      PUBLIC_API_BASE_URL: "\${APP_URL:-https://app.ayudaecuador.online}"
    volumes:
      - emdash_data:/app/data
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://127.0.0.1:4321/ >/dev/null 2>&1 || exit 1"]
      interval: 30s
      timeout: 5s
      retries: 3
volumes:
  emdash_data:`;

interface StackLicensesEnvHubProps {
  onNavigateView?: (view: string) => void;
}

export function StackLicensesEnvHub({ onNavigateView }: StackLicensesEnvHubProps) {
  const [tab, setTab] = useState<SubTab>('stack');
  const [stack, setStack] = useState<StackRow[]>([]);
  const [envVars, setEnvVars] = useState<EnvRow[]>([]);
  const [envSearch, setEnvSearch] = useState('');
  const [envGroupFilter, setEnvGroupFilter] = useState('ALL');
  const [envPhaseFilter, setEnvPhaseFilter] = useState('ALL');
  const [selectedEnv, setSelectedEnv] = useState<EnvRow | null>(null);

  const [leanDocs, setLeanDocs] = useState<DocMeta[]>([]);
  const [activeLeanName, setActiveLeanName] = useState('');
  const [activeLeanText, setActiveLeanText] = useState('');

  const [fullDocs, setFullDocs] = useState<DocMeta[]>([]);
  const [activeFullName, setActiveFullName] = useState('');
  const [activeFullText, setActiveFullText] = useState('');

  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      fetch('/api/v1/meta/stack').then((r) => (r.ok ? r.json() : { stack: [] })),
      fetch('/api/v1/meta/env').then((r) => (r.ok ? r.json() : { variables: [] })),
      fetch('/api/v1/docs/lean').then((r) => (r.ok ? r.json() : { docs: [] })),
      fetch('/api/v1/docs/full').then((r) => (r.ok ? r.json() : { docs: [] })),
    ]).then(([s, e, l, f]) => {
      setStack(s.stack || []);
      setEnvVars(e.variables || []);
      const lList: DocMeta[] = l.docs || [];
      setLeanDocs(lList);
      if (lList.length > 0 && !activeLeanName) {
        setActiveLeanName(lList[0].filename);
      }
      const fList: DocMeta[] = f.docs || [];
      setFullDocs(fList);
      if (fList.length > 0 && !activeFullName) {
        setActiveFullName(fList[0].filename);
      }
    });
  }, []);

  useEffect(() => {
    if (!activeLeanName) return;
    fetch(`/api/v1/docs/lean/${encodeURIComponent(activeLeanName)}`)
      .then((r) => (r.ok ? r.text() : 'No se pudo cargar el documento LEAN.'))
      .then((txt) => setActiveLeanText(txt));
  }, [activeLeanName]);

  useEffect(() => {
    if (!activeFullName) return;
    fetch(`/api/v1/docs/full/${encodeURIComponent(activeFullName)}`)
      .then((r) => (r.ok ? r.text() : 'No se pudo cargar el manual completo.'))
      .then((txt) => setActiveFullText(txt));
  }, [activeFullName]);

  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      /* ignore clipboard denial */
    }
  }

  const envGroups = useMemo(
    () => Array.from(new Set(envVars.map((v) => v.group))),
    [envVars]
  );

  const filteredEnv = useMemo(() => {
    const q = envSearch.trim().toLowerCase();
    return envVars.filter((v) => {
      if (envGroupFilter !== 'ALL' && v.group !== envGroupFilter) return false;
      if (envPhaseFilter !== 'ALL' && v.phase2Policy !== envPhaseFilter) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.service.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.manual.toLowerCase().includes(q) ||
        v.group.toLowerCase().includes(q)
      );
    });
  }, [envVars, envGroupFilter, envPhaseFilter, envSearch]);

  const groupedFilteredEnv = useMemo(() => {
    return filteredEnv.reduce<Record<string, EnvRow[]>>((acc, item) => {
      if (!acc[item.group]) acc[item.group] = [];
      acc[item.group].push(item);
      return acc;
    }, {});
  }, [filteredEnv]);

  const copyAllEnvTemplate = () => {
    const lines = envVars.map(
      (v) => `# [${v.group}] ${v.service} — ${v.required} (${v.phase2Policy})\n${v.name}=${v.example}`
    );
    copy('all-env', lines.join('\n\n'));
  };

  return (
    <section className="space-y-6">
      <div className="border-b border-[var(--border-hairline)] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-1.5">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
              Stack, variables ENV, Arquitectura y Docs
            </h2>
            <InfoTooltip
              title="Dos niveles de documentación"
              text="Docs LEAN (docs/lean/) mantiene notas cortas para editar sin perder contexto con IA. Docs completas (docs/full/) reúne manuales extensos con ejemplos reales listos para EmDash CMS en Easypanel."
            />
          </div>
          <p className="text-sm text-[var(--ink-secondary)]">
            Catálogo limpio y agnóstico ({stack.length} componentes, {envVars.length} variables ENV reales con manual paso a paso, diagrama interactivo y blueprints Docker/Easypanel).
          </p>
        </div>

        <ActionMenu
          label="Exportaciones rápidas"
          trigger={<span>Exportar</span>}
          items={[
            {
              id: 'csv-stack',
              label: 'Descargar stack (.csv)',
              description: 'Tabla de licencias y capas',
              icon: <Download className="w-3.5 h-3.5" />,
              onSelect: () => {
                window.location.href = '/api/v1/meta/stack?format=csv';
              },
            },
            {
              id: 'md-stack',
              label: 'Ver stack en Markdown',
              description: 'Formato portable para repositorios',
              icon: <ExternalLink className="w-3.5 h-3.5" />,
              onSelect: () => {
                window.location.href = '/api/v1/meta/stack?format=md';
              },
            },
            {
              id: 'copy-env',
              label: 'Copiar plantilla .env completa',
              description: `${envVars.length} variables reales sin secretos`,
              icon: <Copy className="w-3.5 h-3.5" />,
              onSelect: copyAllEnvTemplate,
            },
          ]}
        />
      </div>

      {/* Primary tab strip */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-hairline)] pb-3">
        {(
          [
            { id: 'stack', label: 'Stack y licencias', icon: Layers },
            { id: 'env', label: envVars.length > 0 ? `Variables ENV (${envVars.length})` : 'Variables ENV', icon: SlidersHorizontal },
            { id: 'architecture', label: 'Arquitectura', icon: Network },
            { id: 'easypanel', label: 'Docker / Easypanel', icon: Server },
            { id: 'lean', label: 'Docs LEAN (.md)', icon: BookOpen },
            { id: 'full', label: 'Docs completas / EmDash', icon: FileText },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[42px] px-3.5 rounded-lg border text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-panel)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB: STACK */}
      {tab === 'stack' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
              {stack.length} componentes activos y auditables · Sin librerías descartadas ni PII.
            </p>
            <div className="flex gap-2">
              <a
                href="/api/v1/meta/stack?format=csv"
                className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs font-medium text-[var(--ink-primary)] inline-flex items-center gap-1.5 hover:bg-[var(--surface-subtle)]"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </a>
              <a
                href="/api/v1/meta/stack?format=md"
                target="_blank"
                rel="noreferrer"
                className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs font-medium text-[var(--ink-primary)] inline-flex items-center gap-1.5 hover:bg-[var(--surface-subtle)]"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Markdown
              </a>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--ink-secondary)]">
                  <th className="py-2.5 px-3">Capa</th>
                  <th className="py-2.5 px-3">Herramienta</th>
                  <th className="py-2.5 px-3">Versión</th>
                  <th className="py-2.5 px-3">Licencia</th>
                  <th className="py-2.5 px-3">Propósito</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {stack.map((row) => (
                  <tr key={`${row.layer}-${row.name}`} className="hover:bg-[var(--surface-subtle)]/50">
                    <td className="py-2.5 px-3 text-xs text-[var(--ink-muted)] whitespace-nowrap">{row.layer}</td>
                    <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                      >
                        {row.name}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-[var(--ink-secondary)] tabular-nums whitespace-nowrap">
                      {row.version}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono text-[var(--ink-primary)] whitespace-nowrap">
                      {row.license}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-[var(--ink-secondary)] min-w-[220px]">
                      {row.purpose}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: ENV (all 42 real variables + manuals) */}
      {tab === 'env' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                  Catálogo completo de variables ENV ({filteredEnv.length} / {envVars.length})
                </h3>
                <InfoTooltip
                  title="Sin exposición de secretos"
                  text="Esta pantalla nunca lee ni muestra los valores reales del servidor. Solo documenta nombres, valores por defecto, ejemplos seguros y el manual paso a paso de cada servicio."
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={copyAllEnvTemplate}
                  className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs font-medium text-[var(--ink-primary)] inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--surface-subtle)]"
                >
                  {copied === 'all-env' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'all-env' ? 'Plantilla copiada' : 'Copiar plantilla .env'}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('full')}
                  className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs font-medium text-[var(--accent)] cursor-pointer hover:bg-[var(--surface-subtle)]"
                >
                  Abrir manual extenso
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
              <label className="md:col-span-6 relative block">
                <span className="sr-only">Buscar variable de entorno</span>
                <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={envSearch}
                  onChange={(e) => setEnvSearch(e.target.value)}
                  placeholder="Buscar por nombre, servicio o descripción (ej. GEMINI, REDIR, ATLAS)..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs text-[var(--ink-primary)]"
                />
              </label>

              <label className="md:col-span-3 block">
                <span className="sr-only">Filtrar por grupo</span>
                <select
                  value={envGroupFilter}
                  onChange={(e) => setEnvGroupFilter(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs text-[var(--ink-primary)]"
                >
                  <option value="ALL">Todos los grupos ({envGroups.length})</option>
                  {envGroups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>

              <label className="md:col-span-3 block">
                <span className="sr-only">Filtrar por política Fase 2</span>
                <select
                  value={envPhaseFilter}
                  onChange={(e) => setEnvPhaseFilter(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs text-[var(--ink-primary)]"
                >
                  <option value="ALL">Todas las políticas Fase 2</option>
                  <option value="Bloqueado (solo Fase 1)">Bloqueado (solo Fase 1)</option>
                  <option value="Solo Fase 2 aislada">Solo Fase 2 aislada</option>
                  <option value="Transversal">Transversal</option>
                </select>
              </label>
            </div>
          </div>

          {Object.keys(groupedFilteredEnv).length === 0 ? (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-6 text-center text-sm text-[var(--ink-secondary)]">
              No hay variables que coincidan con los filtros actuales.
            </div>
          ) : (
            Object.entries(groupedFilteredEnv).map(([group, rows]) => (
              <div key={group} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--ink-primary)]">{group}</h3>
                  <span className="text-xs text-[var(--ink-muted)] tabular-nums">
                    {rows.length} {rows.length === 1 ? 'variable' : 'variables'}
                  </span>
                </div>
                <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)]">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--ink-secondary)]">
                        <th className="py-2 px-3">Variable / Servicio</th>
                        <th className="py-2 px-3">Ámbito</th>
                        <th className="py-2 px-3">Estado</th>
                        <th className="py-2 px-3">
                          <span className="inline-flex items-center gap-1">
                            Por defecto
                            <InfoTooltip text="Valor usado por el código si omites la variable en .env." />
                          </span>
                        </th>
                        <th className="py-2 px-3">Política Fase 2</th>
                        <th className="py-2 px-3 text-right">Manual</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {rows.map((v) => {
                        const policyTone =
                          v.phase2Policy === 'Solo Fase 2 aislada'
                            ? 'text-rose-700 dark:text-rose-300 font-medium'
                            : v.phase2Policy === 'Bloqueado (solo Fase 1)'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-[var(--ink-muted)]';
                        return (
                          <tr key={v.name} className="hover:bg-[var(--surface-subtle)]/40 align-top">
                            <td className="py-2.5 px-3 min-w-[230px]">
                              <div className="font-mono text-xs font-semibold text-[var(--ink-primary)] break-all">
                                {v.name}
                              </div>
                              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                                {v.service}
                              </div>
                              <div className="text-[11px] text-[var(--ink-secondary)] mt-1 leading-snug">
                                {v.description}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-xs text-[var(--ink-secondary)] whitespace-nowrap">
                              {v.scope}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-[var(--ink-secondary)] whitespace-nowrap">
                              {v.required}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                              {v.defaultValue}
                            </td>
                            <td className={`py-2.5 px-3 text-xs whitespace-nowrap ${policyTone}`}>
                              {v.phase2Policy}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedEnv(v)}
                                className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs font-medium text-[var(--accent)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                              >
                                Ver manual
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: ARCHITECTURE */}
      {tab === 'architecture' && (
        <div className="space-y-4">
          <ArchitectureGraph onNavigateView={onNavigateView} />
        </div>
      )}

      {/* TAB: DOCKER / EASYPANEL */}
      {tab === 'easypanel' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-5 space-y-3">
            <h3 className="text-base font-semibold text-[var(--ink-primary)]">
              Opción A — Servidor baremetal / VPS con solo Docker Compose
            </h3>
            <p className="text-sm text-[var(--ink-secondary)]">
              La raíz incluye <code className="font-mono text-xs">Dockerfile</code>, <code className="font-mono text-xs">docker-compose.yml</code> y <code className="font-mono text-xs">Caddyfile.example</code> para levantar lo mismo que en Easypanel (backend :3000, Instatic :3001 y proxy HTTPS opcional).
            </p>
            <pre className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-xs font-mono overflow-x-auto text-[var(--ink-primary)]">
{`cp .env.example .env
docker compose up -d --build
# Con HTTPS automático (Caddy):
docker compose --profile proxy up -d --build
curl http://127.0.0.1:3000/api/v1/health`}
            </pre>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-5 space-y-3 flex flex-col">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-[var(--ink-primary)]">
                  Opción B — Home público en Easypanel (Instatic :3001)
                </h3>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Archivo en <code className="font-mono">/portable/easypanel-instatic/compose.yml</code>. Monta <code className="font-mono">/app/storage</code> y apunta tu dominio raíz al puerto <code className="font-mono">3001</code>.
                </p>
              </div>
              <pre className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-xs font-mono overflow-x-auto text-[var(--ink-primary)]">
                {INSTATIC_COMPOSE_SNIPPET}
              </pre>
              <div>
                <button
                  type="button"
                  onClick={() => copy('instatic-compose', INSTATIC_COMPOSE_SNIPPET)}
                  className="min-h-[40px] px-3.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copied === 'instatic-compose' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'instatic-compose' ? 'Compose copiado' : 'Copiar Instatic compose.yml'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-5 space-y-3 flex flex-col">
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-[var(--ink-primary)]">
                  Opción C — Docs completas + MCP (EmDash CMS :4321)
                </h3>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Blueprint en <code className="font-mono">/portable/easypanel-emdash/compose.yml</code>. Diseñado sobre Astro + TypeScript (optimizado para Cloudflare Dynamic Workers o Node/workerd en contenedor). Verifica el Dockerfile oficial de <a href="https://github.com/emdash-cms/emdash" target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">emdash-cms/emdash</a> antes de producción.
                </p>
              </div>
              <pre className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3.5 text-xs font-mono overflow-x-auto text-[var(--ink-primary)]">
                {EMDASH_COMPOSE_SNIPPET}
              </pre>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copy('emdash-compose', EMDASH_COMPOSE_SNIPPET)}
                  className="min-h-[40px] px-3.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copied === 'emdash-compose' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied === 'emdash-compose' ? 'Compose copiado' : 'Copiar EmDash compose.yml'}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('full')}
                  className="min-h-[40px] px-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs font-medium text-[var(--ink-primary)] cursor-pointer hover:bg-[var(--surface-subtle)]"
                >
                  Ver manuales EmDash
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 space-y-2 text-xs text-[var(--ink-secondary)]">
            <p className="font-semibold text-[var(--ink-primary)]">
              Feeds públicos Fase 1 que consumen Instatic y EmDash (nunca Fase 2):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 font-mono">
              <a href="/api/public/centers" target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">/api/public/centers</a>
              <a href="/api/v1/intake" target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">/api/v1/intake</a>
              <a href="/api/v1/timeline" target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">/api/v1/timeline</a>
              <a href="/api/v1/ontology/reports/summary" target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">/api/v1/ontology/reports/summary</a>
              <a href="/api/v1/emergencies?only_active=true" target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">/api/v1/emergencies?only_active=true</a>
              <a href="/api/v1/public/offline-pack.lnd" target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">/api/v1/public/offline-pack.lnd</a>
            </div>
          </div>
        </div>
      )}

      {/* TAB: LEAN DOCS */}
      {tab === 'lean' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3 space-y-1.5 h-fit">
            <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              docs/lean/ (estilo nanote)
            </p>
            {leanDocs.map((doc) => {
              const active = doc.filename === activeLeanName;
              return (
                <button
                  key={doc.filename}
                  type="button"
                  onClick={() => setActiveLeanName(doc.filename)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <div className="truncate">{doc.title}</div>
                  <div className="text-[10px] font-mono text-[var(--ink-muted)] tabular-nums">
                    {doc.filename} · {doc.lines} líneas
                  </div>
                </button>
              );
            })}
          </div>
          <div className="lg:col-span-8 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
              <span className="text-xs font-mono text-[var(--ink-muted)]">{activeLeanName}</span>
              <button
                type="button"
                onClick={() => copy('lean-doc', activeLeanText)}
                className="text-xs font-medium text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
              >
                {copied === 'lean-doc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'lean-doc' ? 'Copiado' : 'Copiar .md'}
              </button>
            </div>
            <pre className="whitespace-pre-wrap text-xs sm:text-sm leading-relaxed text-[var(--ink-primary)] font-mono">
              {activeLeanText || 'Selecciona un documento LEAN.'}
            </pre>
          </div>
        </div>
      )}

      {/* TAB: FULL DOCS / EMDASH */}
      {tab === 'full' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                Manuales completos con ejemplos reales (listos para EmDash CMS)
              </h3>
              <p className="text-xs text-[var(--ink-secondary)]">
                Fuente en <code className="font-mono">/docs/full/</code>. Complementan a los resúmenes cortos de <code className="font-mono">/docs/lean/</code> con ejemplos <code className="font-mono">curl</code>, JSON y Docker listos para importar en EmDash (<code className="font-mono">emdash-cms/emdash</code>).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('easypanel')}
              className="min-h-[38px] px-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-xs font-medium text-[var(--accent)] whitespace-nowrap cursor-pointer hover:bg-[var(--surface-subtle)]"
            >
              Ver Compose EmDash
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-3 space-y-1.5 h-fit">
              <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                docs/full/ ({fullDocs.length} manuales)
              </p>
              {fullDocs.map((doc) => {
                const active = doc.filename === activeFullName;
                return (
                  <button
                    key={doc.filename}
                    type="button"
                    onClick={() => setActiveFullName(doc.filename)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <div className="truncate">{doc.title}</div>
                    <div className="text-[10px] font-mono text-[var(--ink-muted)] tabular-nums">
                      {doc.filename} · {doc.lines} líneas · {(doc.bytes / 1024).toFixed(1)} KB
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="lg:col-span-8 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-panel)] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
                <span className="text-xs font-mono text-[var(--ink-muted)]">{activeFullName}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => copy('full-doc', activeFullText)}
                    className="text-xs font-medium text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copied === 'full-doc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied === 'full-doc' ? 'Copiado' : 'Copiar .md'}
                  </button>
                  {activeFullName && (
                    <a
                      href={`/api/v1/docs/full/${encodeURIComponent(activeFullName)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] inline-flex items-center gap-1"
                    >
                      Raw <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
              <pre className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--ink-primary)] font-mono max-h-[68vh] overflow-y-auto">
                {activeFullText || 'Selecciona un manual completo.'}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Manual individual de variable ENV */}
      <DetailModal
        open={Boolean(selectedEnv)}
        onClose={() => setSelectedEnv(null)}
        title={selectedEnv?.name || ''}
        subtitle={
          selectedEnv
            ? `${selectedEnv.group} · ${selectedEnv.service} · ${selectedEnv.scope}`
            : ''
        }
        footer={
          selectedEnv && (
            <>
              <button
                type="button"
                onClick={() => setSelectedEnv(null)}
                className="min-h-[38px] px-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => copy(`env-${selectedEnv.name}`, `${selectedEnv.name}=${selectedEnv.example}`)}
                className="min-h-[38px] px-4 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied === `env-${selectedEnv.name}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === `env-${selectedEnv.name}` ? 'Línea copiada' : 'Copiar línea .env'}
              </button>
            </>
          )
        }
      >
        {selectedEnv && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5">
                <span className="block text-[var(--ink-muted)]">Requisito</span>
                <span className="font-semibold text-[var(--ink-primary)]">{selectedEnv.required}</span>
              </div>
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5">
                <span className="block text-[var(--ink-muted)]">Por defecto</span>
                <span className="font-mono text-[var(--ink-primary)]">{selectedEnv.defaultValue}</span>
              </div>
              <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-2.5">
                <span className="block text-[var(--ink-muted)]">Política Fase 2</span>
                <span className="font-semibold text-[var(--ink-primary)]">{selectedEnv.phase2Policy}</span>
              </div>
            </div>

            <div className="space-y-1">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Qué controla
              </h4>
              <p className="text-sm text-[var(--ink-primary)] leading-relaxed">{selectedEnv.description}</p>
            </div>

            <div className="space-y-1">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Manual paso a paso
              </h4>
              <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
                {selectedEnv.manual}
              </p>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Ejemplo en .env
              </h4>
              <pre className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-xs font-mono text-[var(--ink-primary)] overflow-x-auto">
                {`${selectedEnv.name}=${selectedEnv.example}`}
              </pre>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                Cómo verificar que funciona
              </h4>
              <pre className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-3 text-xs font-mono text-[var(--ink-secondary)] overflow-x-auto">
                {selectedEnv.testHint}
              </pre>
            </div>
          </div>
        )}
      </DetailModal>
    </section>
  );
}
