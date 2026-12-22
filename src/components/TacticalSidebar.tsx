import {
  Activity,
  Bot,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  Lock,
  MapPin,
  Search,
  ShieldCheck,
  UserRoundSearch,
  Webhook,
} from 'lucide-react';
import { TACTICAL_ROLES, type TacticalRoleId } from '../data/tacticalCatalog';
import type { PreviewCenter } from '../types/sitedeck';
import TacticalTooltip from './TacticalTooltip';

type WorkspaceSection =
  | 'sitedeck'
  | 'reunification'
  | 'ai'
  | 'integrations'
  | 'playbook'
  | 'folders'
  | 'schema'
  | 'routes'
  | 'plan';

interface TacticalSidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  activeRole: TacticalRoleId;
  onSelectRole: (role: TacticalRoleId) => void;
  centers: PreviewCenter[];
  selectedProvince: string;
  onSelectProvince: (province: string) => void;
  pendingCentersCount: number;
  pendingReportsCount: number;
  onOpenCommandModal: () => void;
  onOpenPrivacy: () => void;
}

export default function TacticalSidebar({
  collapsed,
  onToggleCollapse,
  activeSection,
  onSelectSection,
  activeRole,
  onSelectRole,
  centers,
  selectedProvince,
  onSelectProvince,
  pendingCentersCount,
  pendingReportsCount,
  onOpenCommandModal,
  onOpenPrivacy,
}: TacticalSidebarProps) {
  const currentRoleSpec = TACTICAL_ROLES.find((r) => r.id === activeRole) || TACTICAL_ROLES[0];

  const provinceStats = Array.from(
    centers.reduce<Map<string, { total: number; critical: number; saturated: number }>>(
      (acc, center) => {
        const entry = acc.get(center.province) || { total: 0, critical: 0, saturated: 0 };
        entry.total += 1;
        if (center.needs.some((n) => n.urgency === 'critica')) entry.critical += 1;
        if (center.operational_status === 'saturado') entry.saturated += 1;
        acc.set(center.province, entry);
        return acc;
      },
      new Map()
    )
  ).sort((a, b) => b[1].critical - a[1].critical || a[0].localeCompare(b[0]));

  if (collapsed) {
    return (
      <aside className="hidden lg:flex flex-col items-center w-16 shrink-0 bg-slate-950 text-slate-200 border-r-2 border-slate-950 py-4 gap-3 sticky top-16 h-[calc(100vh-4rem)]">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expandir barra táctica"
          aria-label="Expandir barra táctica"
          className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenCommandModal}
          title="Comando Rápido (Ctrl+K)"
          aria-label="Comando Rápido"
          className="p-2 rounded-lg border border-slate-800 hover:bg-slate-900 text-emerald-400 cursor-pointer"
        >
          <Search className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="w-8 border-t border-slate-800 my-1" />

        {(
          [
            { id: 'sitedeck', icon: MapPin, label: 'Centro de Operaciones Mapa' },
            { id: 'reunification', icon: UserRoundSearch, label: 'Reunificación Fase 2 (Aislada)' },
            { id: 'playbook', icon: Bot, label: 'Matriz Agéntica y Roles' },
            { id: 'integrations', icon: Webhook, label: 'Conectores e Ingesta' },
            { id: 'ai', icon: Activity, label: 'Motores IA Gemini' },
            { id: 'routes', icon: ShieldCheck, label: 'Rutas RBAC y Contratos' },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              title={item.label}
              aria-label={item.label}
              className={`p-2.5 rounded-lg transition-colors cursor-pointer ${
                active ? 'bg-white text-slate-950' : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
            </button>
          );
        })}

        <div className="mt-auto">
          <button
            type="button"
            onClick={onOpenPrivacy}
            title="Privacidad LOPDP & ARCO+"
            aria-label="Privacidad LOPDP y ARCO+"
            className="p-2.5 rounded-lg text-emerald-400 hover:bg-slate-900 cursor-pointer"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside className="hidden lg:flex flex-col w-72 shrink-0 bg-slate-950 text-slate-100 border-r-2 border-slate-950 sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
      {/* Sidebar Header & Quick Command */}
      <div className="p-4 border-b-2 border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Compass className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span>Puesto Táctico ECU</span>
            <TacticalTooltip
              label="Información del puesto táctico"
              title="Orquestación Táctica de Emergencia"
              summary="Cambia de lente de rol RBAC, filtra provincias críticas en el mapa o abre cualquier conector documentado sin perder contexto."
              guardrail="Complementario al ECU 911: ninguna acción IA aprueba centros sin confirmación humana."
            />
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Contraer barra lateral"
            aria-label="Contraer barra lateral"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-900 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenCommandModal}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-slate-900 border-2 border-slate-600 hover:border-emerald-400 shadow-[2px_2px_0px_#34d399] text-xs font-semibold text-slate-100 cursor-pointer transition-colors"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate">Buscar centro, rol o API...</span>
          </span>
          <kbd className="font-mono text-[10px] text-slate-400 shrink-0">Ctrl K</kbd>
        </button>
      </div>

      {/* Role Context Switcher (Agentic Clarity) */}
      <div className="p-4 border-b border-slate-800 space-y-2.5 text-xs">
        <div className="flex items-center justify-between">
          <label htmlFor="sidebar-role-lens" className="font-semibold text-slate-300">
            Lente de Rol Activo
          </label>
          <button
            type="button"
            onClick={() => onSelectSection('playbook')}
            className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
          >
            Ver matriz
          </button>
        </div>

        <select
          id="sidebar-role-lens"
          value={activeRole}
          onChange={(e) => onSelectRole(e.target.value as TacticalRoleId)}
          className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
        >
          {TACTICAL_ROLES.map((role) => (
            <option key={role.id} value={role.id}>
              {role.id} — {role.title}
            </option>
          ))}
        </select>

        <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-2.5 space-y-1.5">
          <div className="text-[11px] font-mono text-emerald-300">{currentRoleSpec.clearance}</div>
          <div className="text-[11px] text-slate-300 leading-snug">
            <strong>Alcance:</strong> {currentRoleSpec.scopeLock}
          </div>
          <div className="text-[11px] text-amber-300 leading-snug">
            <strong>Límite:</strong> {currentRoleSpec.hardGuardrails[0]}
          </div>
        </div>
      </div>

      {/* Operational Queues Summary */}
      <div className="p-4 border-b border-slate-800 space-y-2 text-xs">
        <div className="font-semibold text-slate-300">Colas que requieren compuerta humana</div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSelectSection('sitedeck')}
            className="text-left p-2.5 rounded-md bg-slate-900 border-2 border-slate-700 hover:border-emerald-400 shadow-[2px_2px_0px_#1e293b] cursor-pointer"
          >
            <div className="text-[11px] text-slate-300 font-medium">Postulaciones</div>
            <div className="text-lg font-extrabold text-white tabular-nums mt-0.5">{pendingCentersCount}</div>
          </button>
          <button
            type="button"
            onClick={() => onSelectSection('sitedeck')}
            className="text-left p-2.5 rounded-md bg-slate-900 border-2 border-slate-700 hover:border-amber-400 shadow-[2px_2px_0px_#1e293b] cursor-pointer"
          >
            <div className="text-[11px] text-slate-300 font-medium">Reportes/RSS</div>
            <div className="text-lg font-extrabold text-amber-300 tabular-nums mt-0.5">{pendingReportsCount}</div>
          </button>
        </div>
      </div>

      {/* Territorial Province Radar */}
      <div className="p-4 border-b border-slate-800 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-300">Radar Provincial en Vivo</span>
          {selectedProvince && (
            <button
              type="button"
              onClick={() => {
                onSelectProvince('');
                onSelectSection('sitedeck');
              }}
              className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
            >
              Ver todas
            </button>
          )}
        </div>
        <div className="space-y-1">
          {provinceStats.map(([prov, stat]) => {
            const active = selectedProvince === prov;
            return (
              <button
                key={prov}
                type="button"
                onClick={() => {
                  onSelectProvince(active ? '' : prov);
                  onSelectSection('sitedeck');
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-400 border-emerald-200 text-slate-950 font-bold shadow-[2px_2px_0px_#ffffff]'
                    : 'border-transparent text-slate-200 hover:bg-slate-900 hover:border-slate-700'
                }`}
              >
                <span className="truncate">{prov}</span>
                <span className="font-mono tabular-nums text-[11px] shrink-0">
                  {stat.critical > 0 && (
                    <span className={active ? 'text-red-700 mr-1.5' : 'text-red-400 mr-1.5'}>
                      {stat.critical} crít
                    </span>
                  )}
                  <span className={active ? 'text-slate-600' : 'text-slate-400'}>
                    {stat.total} c.
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Technical Docs & LOPDP Footer */}
      <div className="p-4 mt-auto space-y-2 text-xs">
        <button
          type="button"
          onClick={() => onSelectSection('reunification')}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-100 border border-slate-800 cursor-pointer"
        >
          <UserRoundSearch className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
          <span className="truncate">Reunificación Fase 2 (Aislada)</span>
        </button>
        <button
          type="button"
          onClick={() => onSelectSection('integrations')}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
          <span className="truncate">Docs Conectores e Ingesta</span>
        </button>
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-emerald-800/70 bg-emerald-950/40 hover:bg-emerald-950/80 text-emerald-300 cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">LOPDP Ecuador &amp; ARCO+</span>
        </button>
      </div>
    </aside>
  );
}
