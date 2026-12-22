import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  Copy,
  ExternalLink,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  AGENTIC_WORKFLOWS,
  TACTICAL_ROLES,
  type AgenticWorkflowStep,
  type TacticalRoleId,
} from '../data/tacticalCatalog';
import TacticalTooltip from './TacticalTooltip';

interface AgenticRolePlaybookProps {
  activeRole: TacticalRoleId;
  onSelectRole: (role: TacticalRoleId) => void;
  onJumpToSection: (
    section: 'sitedeck' | 'ai' | 'integrations' | 'playbook' | 'folders' | 'schema' | 'routes' | 'plan'
  ) => void;
}

export default function AgenticRolePlaybook({
  activeRole,
  onSelectRole,
  onJumpToSection,
}: AgenticRolePlaybookProps) {
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(AGENTIC_WORKFLOWS[0].id);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [livePlaybookJson, setLivePlaybookJson] = useState<string | null>(null);
  const [loadingJson, setLoadingJson] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const roleSpec = TACTICAL_ROLES.find((r) => r.id === activeRole) || TACTICAL_ROLES[0];
  const workflow =
    AGENTIC_WORKFLOWS.find((w) => w.id === selectedWorkflowId) || AGENTIC_WORKFLOWS[0];

  const handleLoadLivePlaybook = async () => {
    setLoadingJson(true);
    try {
      const res = await fetch('/api/v1/agent-playbook.json');
      const data = await res.json();
      setLivePlaybookJson(JSON.stringify(data, null, 2));
    } finally {
      setLoadingJson(false);
    }
  };

  const handleCopyPlaybook = async () => {
    if (!livePlaybookJson) return;
    await navigator.clipboard.writeText(livePlaybookJson);
    setCopiedJson(true);
    window.setTimeout(() => setCopiedJson(false), 1800);
  };

  const modeBadge = (mode: AgenticWorkflowStep['mode']) => {
    if (mode === 'human_gate') return { label: 'Compuerta Humana Obligatoria', tone: 'text-red-700 font-semibold' };
    if (mode === 'security_gate') return { label: 'Barrera de Seguridad / Anti-SSRF', tone: 'text-amber-700 font-semibold' };
    if (mode === 'ai_assist') return { label: 'Copiloto IA (Solo Borrador)', tone: 'text-sky-700 font-semibold' };
    return { label: 'Ejecución Automática Segura', tone: 'text-emerald-700 font-semibold' };
  };

  return (
    <div className="space-y-6">
      {/* Header & Machine-Readable Endpoint */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Arquitectura RBAC &amp; Orquestación Agéntica</span>
            <span aria-hidden="true">·</span>
            <span>8 Roles Claros · Human-in-the-Loop · Documentado en /docs/ROLES_ACCIONES_AGENTICAS.md</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-950 flex items-center gap-2">
            <span>Matriz Táctica de Roles, Acciones y Cadenas Agénticas</span>
            <TacticalTooltip
              label="Detalles de orquestación agéntica"
              title="Por qué el sistema es casi autogestionable por agentes"
              summary="Cada rol tiene precondiciones explícitas, bloqueo de alcance en servidor (center_id o media_tier) y compuertas humanas inviolables publicadas en JSON para agentes MCP."
              specCode="GET /api/v1/agent-playbook.json"
              guardrail="Los agentes IA proponen clasificaciones y borradores; nunca aprueban centros ni publican sin confirmación humana."
            />
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Selecciona un rol para inspeccionar exactamente qué puede automatizar un agente bajo esa credencial, qué validaciones previas exige el servidor y qué acciones quedan reservadas a confirmación humana.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
          <button
            type="button"
            onClick={handleLoadLivePlaybook}
            disabled={loadingJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 cursor-pointer"
          >
            <Bot className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{loadingJson ? 'Cargando...' : 'Inspeccionar agent-playbook.json'}</span>
          </button>
          <a
            href="/api/v1/agent-playbook.json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 font-medium hover:bg-slate-50"
          >
            <span>Abrir JSON</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </section>

      {livePlaybookJson && (
        <section className="bg-slate-950 text-slate-100 rounded-xl border border-slate-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3 text-xs">
            <span className="font-mono text-emerald-300">GET /api/v1/agent-playbook.json · Respuesta en vivo</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPlaybook}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-200 cursor-pointer"
              >
                {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedJson ? 'Copiado' : 'Copiar JSON'}</span>
              </button>
              <button
                type="button"
                onClick={() => setLivePlaybookJson(null)}
                className="px-2.5 py-1 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
          <pre className="p-4 text-[11px] font-mono text-slate-200 max-h-80 overflow-auto leading-relaxed">
            {livePlaybookJson}
          </pre>
        </section>
      )}

      {/* Role Selector + Detailed Action Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-1.5">
          {TACTICAL_ROLES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onSelectRole(r.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeRole === r.id
                  ? 'bg-slate-900 text-white font-semibold'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-400'
              }`}
            >
              {r.id}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-5 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5 space-y-3">
              <div>
                <div className="font-mono text-slate-500">{roleSpec.clearance}</div>
                <h3 className="text-base font-bold text-slate-950 mt-0.5">{roleSpec.title}</h3>
                <p className="text-slate-600 leading-relaxed mt-1">{roleSpec.summary}</p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Bloqueo estricto de alcance (Scope Lock)</span>
                </div>
                <div className="font-mono text-slate-800">{roleSpec.scopeLock}</div>
              </div>

              <div className="space-y-1.5">
                <div className="font-semibold text-emerald-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Permitido en operación asistida / autónoma</span>
                </div>
                <ul className="space-y-1 list-disc pl-4 text-slate-700">
                  {roleSpec.autonomousAllowed.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-1.5">
                <div className="font-semibold text-red-700 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Barreras duras anti-abuso (Hard Guardrails)</span>
                </div>
                <ul className="space-y-1 list-disc pl-4 text-slate-700">
                  {roleSpec.hardGuardrails.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-950">
                  Catálogo de Acciones Ejecutables ({roleSpec.actions.length})
                </h4>
                <span className="text-slate-500">Contratos de endpoint y efectos colaterales</span>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden divide-y divide-slate-200">
                {roleSpec.actions.map((act) => (
                  <div key={act.id} className="p-3.5 space-y-2 hover:bg-slate-50/70 transition-colors">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-semibold text-slate-950">{act.method}</span>
                        <code className="font-mono text-slate-700 truncate">{act.endpoint}</code>
                      </div>
                      <span
                        className={
                          act.humanGateRequired
                            ? 'text-red-700 font-semibold'
                            : 'text-emerald-700 font-semibold'
                        }
                      >
                        {act.humanGateRequired ? 'Requiere compuerta humana' : 'Ejecución directa validada'}
                      </span>
                    </div>

                    <div className="font-semibold text-slate-900">{act.label}</div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600">
                      <div>
                        <span className="font-semibold text-slate-800">Precondición:</span> {act.precondition}
                      </div>
                      <div>
                        <span className="font-semibold text-slate-800">Efectos:</span>{' '}
                        {act.sideEffects.join(' · ')}
                      </div>
                    </div>

                    {act.targetSection && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => onJumpToSection(act.targetSection!)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-900 hover:text-emerald-800 underline cursor-pointer"
                        >
                          <span>Probar flujo en módulo vivo</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Agentic Execution Simulator */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-950">
              Simulador de Cadena Agéntica (Trigger → Seguridad → IA → Compuerta Humana)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Recorre paso a paso cómo colaboran los roles humanos, las barreras de código y Gemini sin comprometer la verificación oficial.
            </p>
          </div>
          <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            {AGENTIC_WORKFLOWS.map((wf) => (
              <button
                key={wf.id}
                type="button"
                onClick={() => {
                  setSelectedWorkflowId(wf.id);
                  setActiveStepIndex(0);
                }}
                className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                  selectedWorkflowId === wf.id
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {wf.title.split(' ')[0]} {wf.title.split(' ')[1]} {wf.title.split(' ')[2]}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <div className="font-bold text-sm text-slate-950">{workflow.title}</div>
              <div className="text-slate-600 mt-0.5">
                <strong>Disparador:</strong> {workflow.trigger} ·{' '}
                <span className="font-mono text-slate-800">{workflow.slaTarget}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveStepIndex((prev) => (prev + 1) % workflow.steps.length)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Avanzar paso ({activeStepIndex + 1}/{workflow.steps.length})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {workflow.steps.map((step, idx) => {
              const badge = modeBadge(step.mode);
              const isActive = idx === activeStepIndex;

              return (
                <button
                  key={step.step}
                  type="button"
                  onClick={() => setActiveStepIndex(idx)}
                  className={`text-left rounded-xl p-4 border transition-colors cursor-pointer space-y-2 flex flex-col justify-between ${
                    isActive
                      ? 'border-slate-950 bg-slate-950 text-white'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-mono font-bold ${isActive ? 'text-emerald-300' : 'text-slate-950'}`}>
                        Paso 0{step.step} · {step.actor}
                      </span>
                      {step.mode === 'human_gate' && (
                        <UserCheck className={`w-4 h-4 ${isActive ? 'text-red-300' : 'text-red-700'}`} />
                      )}
                    </div>
                    <div className={isActive ? 'text-amber-300 font-semibold' : badge.tone}>
                      {badge.label}
                    </div>
                    <p className={`leading-relaxed ${isActive ? 'text-slate-200' : 'text-slate-600'}`}>
                      {step.action}
                    </p>
                  </div>

                  <div className={`pt-2 border-t text-[11px] space-y-1 ${isActive ? 'border-slate-800' : 'border-slate-100'}`}>
                    <div className={`font-mono truncate ${isActive ? 'text-emerald-300' : 'text-slate-700'}`}>
                      {step.endpointOrService}
                    </div>
                    <div className={isActive ? 'text-slate-400' : 'text-slate-500'}>
                      Salida: {step.output}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
