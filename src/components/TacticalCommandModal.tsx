import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  MapPin,
  Search,
  ShieldCheck,
  Terminal,
  Webhook,
  X,
} from 'lucide-react';
import {
  INTEGRATION_CONNECTORS,
  TACTICAL_ROLES,
  type IntegrationConnectorSpec,
  type TacticalRoleId,
} from '../data/tacticalCatalog';
import type { PreviewCenter } from '../types/sitedeck';

interface TacticalCommandModalProps {
  open: boolean;
  onClose: () => void;
  centers: PreviewCenter[];
  activeRole: TacticalRoleId;
  onSelectRole: (role: TacticalRoleId) => void;
  onFocusCenter: (center: PreviewCenter, openDrawer: boolean) => void;
  onSelectProvince: (province: string) => void;
  onNavigateSection: (
    section:
      | 'sitedeck'
      | 'reunification'
      | 'ai'
      | 'integrations'
      | 'playbook'
      | 'folders'
      | 'schema'
      | 'routes'
      | 'plan'
  ) => void;
  onInspectConnector: (connector: IntegrationConnectorSpec) => void;
  onOpenPrivacy: () => void;
}

export default function TacticalCommandModal({
  open,
  onClose,
  centers,
  activeRole,
  onSelectRole,
  onFocusCenter,
  onSelectProvince,
  onNavigateSection,
  onInspectConnector,
  onOpenPrivacy,
}: TacticalCommandModalProps) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'search' | 'architecture'>('search');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const provinces = useMemo(
    () => Array.from(new Set(centers.map((c) => c.province))).sort(),
    [centers]
  );

  const q = query.trim().toLowerCase();

  const matchedCenters = useMemo(() => {
    if (!q) return centers.slice(0, 4);
    return centers.filter((c) =>
      `${c.name} ${c.province} ${c.canton} ${c.needs.map((n) => n.item_name).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [centers, q]);

  const matchedRoles = useMemo(() => {
    if (!q) return TACTICAL_ROLES;
    return TACTICAL_ROLES.filter((r) =>
      `${r.id} ${r.title} ${r.scopeLock} ${r.actions.map((a) => `${a.label} ${a.endpoint}`).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [q]);

  const matchedConnectors = useMemo(() => {
    if (!q) return INTEGRATION_CONNECTORS;
    return INTEGRATION_CONNECTORS.filter((c) =>
      `${c.name} ${c.protocol} ${c.endpoint} ${c.summary}`.toLowerCase().includes(q)
    );
  }, [q]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 pt-12 sm:pt-20 overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Centro de Comando Táctico"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-xl border border-slate-300 bg-white shadow-2xl overflow-hidden text-xs"
      >
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-950 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <Terminal className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="font-semibold text-sm truncate">
              Comando Táctico Rápido · Búsqueda Operativa, Roles y Conectores
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-md border border-slate-800">
              <button
                type="button"
                onClick={() => setTab('search')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                  tab === 'search' ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                Explorador
              </button>
              <button
                type="button"
                onClick={() => setTab('architecture')}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                  tab === 'architecture' ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                Guía Rápida Docs
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar comando táctico"
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {tab === 'search' ? (
          <div className="divide-y divide-slate-200">
            <div className="p-3.5 bg-slate-50 flex items-center gap-2.5">
              <Search className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar centro, cantón, rol RBAC, endpoint (/api/v1/...), SRI MCP, .lnd o GeoJSON..."
                className="w-full bg-transparent text-sm text-slate-950 placeholder:text-slate-400 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-slate-500 hover:text-slate-900 font-medium cursor-pointer"
                >
                  Limpiar
                </button>
              )}
            </div>

            <div className="max-h-[62vh] overflow-y-auto divide-y divide-slate-200">
              {/* Provinces Quick Filter */}
              <div className="p-4 space-y-2">
                <div className="font-semibold text-slate-500 flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Enfoque territorial inmediato en el mapa</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectProvince('');
                      onNavigateSection('sitedeck');
                      onClose();
                    }}
                    className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 font-medium text-slate-800 cursor-pointer"
                  >
                    Todo Ecuador
                  </button>
                  {provinces.map((prov) => (
                    <button
                      key={prov}
                      type="button"
                      onClick={() => {
                        onSelectProvince(prov);
                        onNavigateSection('sitedeck');
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:border-emerald-700 hover:text-emerald-800 font-medium text-slate-800 cursor-pointer"
                    >
                      {prov}
                    </button>
                  ))}
                </div>
              </div>

              {/* Verified Centers */}
              <div className="p-4 space-y-2">
                <div className="font-semibold text-slate-500 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Centros verificados ({matchedCenters.length})</span>
                </div>
                {matchedCenters.length === 0 ? (
                  <div className="text-slate-500">Sin centros coincidentes.</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {matchedCenters.map((c) => (
                      <button
                        key={c.slug}
                        type="button"
                        onClick={() => {
                          onFocusCenter(c, true);
                          onNavigateSection('sitedeck');
                          onClose();
                        }}
                        className="text-left p-2.5 rounded-lg border border-slate-200 hover:border-slate-900 hover:bg-slate-50 transition-colors cursor-pointer space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-950 truncate">{c.name}</span>
                          <span
                            className={`shrink-0 font-semibold ${
                              c.operational_status === 'activo'
                                ? 'text-emerald-700'
                                : c.operational_status === 'saturado'
                                ? 'text-amber-700'
                                : 'text-red-700'
                            }`}
                          >
                            {c.operational_status}
                          </span>
                        </div>
                        <div className="text-slate-500">
                          {c.province} · {c.canton} · {c.needs.length} insumos registrados
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* RBAC Roles */}
              <div className="p-4 space-y-2">
                <div className="font-semibold text-slate-500 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cambiar lente operativa de rol RBAC ({matchedRoles.length})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {matchedRoles.map((role) => (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => {
                        onSelectRole(role.id);
                        onNavigateSection('playbook');
                        onClose();
                      }}
                      className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer space-y-0.5 ${
                        activeRole === role.id
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 hover:border-slate-400 bg-white text-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold">{role.id}</span>
                        <span className={activeRole === role.id ? 'text-emerald-300' : 'text-slate-500'}>
                          {role.actions.length} acciones
                        </span>
                      </div>
                      <div className={activeRole === role.id ? 'text-slate-300' : 'text-slate-600'}>
                        {role.title}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Integration Connectors */}
              <div className="p-4 space-y-2">
                <div className="font-semibold text-slate-500 flex items-center gap-1.5">
                  <Webhook className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Conectores, protocolos e ingesta ({matchedConnectors.length})</span>
                </div>
                <div className="space-y-1.5">
                  {matchedConnectors.map((conn) => (
                    <button
                      key={conn.id}
                      type="button"
                      onClick={() => {
                        onInspectConnector(conn);
                        onClose();
                      }}
                      className="w-full text-left p-2.5 rounded-lg border border-slate-200 hover:border-slate-900 hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-950 truncate">{conn.name}</div>
                        <div className="text-slate-500 font-mono truncate">
                          {conn.endpoint} · {conn.direction}
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-4 max-h-[66vh] overflow-y-auto text-slate-700 leading-relaxed">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-slate-950">
                  <BookOpen className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  <span>Contratos de Documentación en Repositorio</span>
                </div>
                <p>
                  Los manuales completos están versionados bajo licencia{' '}
                  <a
                    href="https://github.com/the-shop/mitnc"
                    target="_blank"
                    rel="noreferrer"
                    className="underline text-emerald-800"
                  >
                    MITNC-1.0
                  </a>{' '}
                  dentro del directorio{' '}
                  <code className="font-mono text-slate-950">/docs/</code>:
                </p>
                <ul className="space-y-1 list-disc pl-4">
                  <li>
                    <code className="font-mono text-slate-950">/docs/DOCUMENTACION_COLABORADORES.md</code>: guía extensa para ciudadanos, periodistas y colaboradores dev.
                  </li>
                  <li>
                    <code className="font-mono text-slate-950">/docs/INTEGRACIONES_Y_CONECTORES.md</code>: receta para n8n, Sheets, QGIS, CAP-XML, SRI MCP y Paquidermus .lnd.
                  </li>
                  <li>
                    <code className="font-mono text-slate-950">/docs/ROLES_ACCIONES_AGENTICAS.md</code>: alcance por rol, precondiciones y compuertas humanas obligatorias.
                  </li>
                  <li>
                    <code className="font-mono text-slate-950">/api/v1/agent-playbook.json</code>: contrato vivo consultable por cualquier agente MCP.
                  </li>
                </ul>
              </div>

              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-slate-950">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  <span>5 Invariantes de Seguridad y LOPDP</span>
                </div>
                <ul className="space-y-1 list-disc pl-4">
                  <li>Ningún agente IA ni conector aprueba centros automáticamente.</li>
                  <li>Toda URL externa pasa por <code className="font-mono">UrlGuard</code> (HTTPS 443 + anti-SSRF DNS).</li>
                  <li>Feeds públicos jamás exponen RUC, cédulas, correos ni IPs.</li>
                  <li>Cifrado AES-256 en Laravel para datos identificativos + purga 90 días.</li>
                  <li>Bitácora inmutable <code className="font-mono">audit_logs</code> con triggers SQL.</li>
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onNavigateSection('reunification');
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer"
                >
                  Abrir Reunificación Fase 2
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigateSection('playbook');
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold cursor-pointer"
                >
                  Abrir Matriz Agéntica
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigateSection('integrations');
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold cursor-pointer"
                >
                  Abrir Hub de Conectores
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPrivacy();
                }}
                className="font-semibold text-emerald-800 underline cursor-pointer"
              >
                Abrir Privacidad LOPDP &amp; ARCO+
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
