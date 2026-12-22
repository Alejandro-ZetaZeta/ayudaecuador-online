import { useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Compass, Lock } from 'lucide-react';
import { TACTICAL_ROLES, type TacticalRoleId } from '../data/tacticalCatalog';

type WorkflowTarget =
  | 'directory'
  | 'infra'
  | 'donate'
  | 'volunteers'
  | 'governance'
  | 'news'
  | 'verification'
  | 'reunification'
  | 'reports'
  | 'community';

interface WorkflowStep {
  number: number;
  title: string;
  detail: string;
  cta: string;
  target: WorkflowTarget;
  allowed: boolean;
  lockedHint?: string;
}

const ROLE_WORKFLOWS: Record<
  TacticalRoleId,
  { headline: string; summary: string; steps: WorkflowStep[] }
> = {
  public: {
    headline: 'Recorrido rápido para ciudadanía y donantes',
    summary: 'Empieza siempre por los puntos públicos oficiales (MTDH/Estado), luego revisa empresas verificadas y ONG. Para riesgo vital llama al ECU 911.',
    steps: [
      {
        number: 1,
        title: 'Ubicarte en el mapa',
        detail: 'Filtra tu provincia y revisa los 53 puntos oficiales primero.',
        cta: 'Ver mapa y tabla',
        target: 'directory',
        allowed: true,
      },
      {
        number: 2,
        title: 'Reportar daño crítico',
        detail: 'Avisa de vías cerradas, puentes o rescate (funciona sin señal).',
        cta: 'Ir a Infraestructura',
        target: 'infra',
        allowed: true,
      },
      {
        number: 3,
        title: 'Donar y seguir con QR',
        detail: 'Elige qué aportas y obtén tu folio con etiqueta QR imprimible.',
        cta: 'Donar y QR',
        target: 'donate',
        allowed: true,
      },
      {
        number: 4,
        title: 'Aprobación de entidades',
        detail: 'Habilitar centros nuevos o publicar veredictos oficiales.',
        cta: 'Ver gobernanza',
        target: 'governance',
        allowed: false,
        lockedHint: 'Requiere rol Coordinador o Super admin',
      },
    ],
  },
  reporter: {
    headline: 'Flujo para reportantes, empresas donantes y ciudadanía activa',
    summary: 'Registra alertas de infraestructura en campo, prioriza donaciones con QR y sigue noticias RSS verificadas sin exponer datos personales.',
    steps: [
      {
        number: 1,
        title: 'Reportar emergencia o daño vial',
        detail: 'Envía coordenadas, urgencia y evidencia incluso sin señal.',
        cta: 'Ir a Infraestructura',
        target: 'infra',
        allowed: true,
      },
      {
        number: 2,
        title: 'Priorizar entidad destino',
        detail: 'Primero instituciones públicas, luego empresas aliadas y ONG.',
        cta: 'Donar y QR',
        target: 'donate',
        allowed: true,
      },
      {
        number: 3,
        title: 'Consultar alertas RSS',
        detail: 'Revisa comunicados públicos y medios verificados antes de despachar.',
        cta: 'Abrir Noticias',
        target: 'news',
        allowed: true,
      },
      {
        number: 4,
        title: 'Aprobar centros o editar veredictos',
        detail: 'Validar solicitudes documentales o publicar desmentidos oficiales.',
        cta: 'Solo lectura',
        target: 'governance',
        allowed: false,
        lockedHint: 'Requiere rol Periodista, Coordinador o Super admin',
      },
    ],
  },
  center_admin: {
    headline: 'Flujo para Gestor de Centro verificado',
    summary: 'Solo entidades aprobadas pueden gestionar inventario, recibir lotes QR y responder mensajes trazables.',
    steps: [
      {
        number: 1,
        title: 'Confirmar lotes por QR',
        detail: 'Escanea o escribe el folio y guarda firma del receptor.',
        cta: 'Confirmar QR',
        target: 'donate',
        allowed: true,
      },
      {
        number: 2,
        title: 'Actualizar infraestructura',
        detail: 'Cambia el estado de reportes críticos atendidos en tu zona.',
        cta: 'Infraestructura',
        target: 'infra',
        allowed: true,
      },
      {
        number: 3,
        title: 'Coordinar voluntarios',
        detail: 'Valida turnos y actividades registradas por brigadistas.',
        cta: 'Voluntarios',
        target: 'volunteers',
        allowed: true,
      },
      {
        number: 4,
        title: 'Aprobar otras entidades',
        detail: 'Alta de nuevas organizaciones y auditoría de gestores.',
        cta: 'Solo lectura',
        target: 'governance',
        allowed: false,
        lockedHint: 'Reservado a Coordinador / Super admin',
      },
    ],
  },
  official_media: {
    headline: 'Flujo editorial para periodistas y medios verificados',
    summary: 'Contrasta rumores con evidencia SHA-256, administra feeds RSS públicos/privados y valida emergencias oficiales.',
    steps: [
      {
        number: 1,
        title: 'Agregar y revisar RSS',
        detail: 'Gestiona fuentes oficiales, medios privados y verificadores.',
        cta: 'Noticias y RSS',
        target: 'news',
        allowed: true,
      },
      {
        number: 2,
        title: 'Publicar verificaciones',
        detail: 'Evalúa enlaces, fotos o PDFs contra duplicados y desinformación.',
        cta: 'Ir a Verificación',
        target: 'verification',
        allowed: true,
      },
      {
        number: 3,
        title: 'Aprobar solicitudes',
        detail: 'Revisa respaldos documentales y trazabilidad de entidades.',
        cta: 'Gobernanza',
        target: 'governance',
        allowed: true,
      },
      {
        number: 4,
        title: 'Seguir reportes críticos',
        detail: 'Contrasta vías cerradas o rescates reportados por ciudadanía.',
        cta: 'Infraestructura',
        target: 'infra',
        allowed: true,
      },
    ],
  },
  coordinator: {
    headline: 'Flujo de coordinación y auditoría territorial',
    summary: 'Supervisa aprobaciones, asigna Gestores de Centro, modera mensajes reportados y verifica integridad de auditoría.',
    steps: [
      {
        number: 1,
        title: 'Verificar entidades y gestores',
        detail: 'Revisa RUC, documentos SHA-256 y aprueba antes de asignar gestor.',
        cta: 'Ir a Gobernanza',
        target: 'governance',
        allowed: true,
      },
      {
        number: 2,
        title: 'Atender infraestructura',
        detail: 'Asigna equipos a vías colapsadas, puentes o apoyo aéreo.',
        cta: 'Infraestructura',
        target: 'infra',
        allowed: true,
      },
      {
        number: 3,
        title: 'Supervisar entregas QR',
        detail: 'Audita trazabilidad completa desde comprometido a verificado.',
        cta: 'Donar y QR',
        target: 'donate',
        allowed: true,
      },
      {
        number: 4,
        title: 'Moderar canales internos',
        detail: 'Revisa y bloquea hilos denunciados desde las fichas del mapa.',
        cta: 'Abrir directorio',
        target: 'directory',
        allowed: true,
      },
    ],
  },
  super_admin: {
    headline: 'Panel de administración y auditoría completa',
    summary: 'Acceso total a gobernanza, fuentes RSS, validación editorial, moderación de mensajería y verificación de hashes.',
    steps: [
      {
        number: 1,
        title: 'Gobernanza y cadena SHA-256',
        detail: 'Aprueba/suspende entidades, asigna gestores y verifica auditoría.',
        cta: 'Ir a Gobernanza',
        target: 'governance',
        allowed: true,
      },
      {
        number: 2,
        title: 'Fuentes RSS y medios',
        detail: 'Agrega o quita feeds externos protegidos contra SSRF.',
        cta: 'Noticias y RSS',
        target: 'news',
        allowed: true,
      },
      {
        number: 3,
        title: 'Validación editorial',
        detail: 'Supervisa emergencias y verificaciones publicadas.',
        cta: 'Verificación',
        target: 'verification',
        allowed: true,
      },
      {
        number: 4,
        title: 'Roadmap y decisiones',
        detail: 'Revisa propuestas comunitarias y extensiones abiertas.',
        cta: 'Comunidad',
        target: 'community',
        allowed: true,
      },
    ],
  },
  partner_api: {
    headline: 'Flujo para integraciones externas (API / MCP / RSS / GIS)',
    summary: 'Consulta feeds públicos abiertos, descarga paquetes .lnd o GeoJSON y conecta clientes offline-sync sin acceder a datos personales.',
    steps: [
      {
        number: 1,
        title: 'Explorar API, OpenAPI y MCP',
        detail: 'Revisa contratos REST, scopes de lectura y webhooks firmados.',
        cta: 'Comunidad / API',
        target: 'community',
        allowed: true,
      },
      {
        number: 2,
        title: 'Descargar datos .lnd y GeoJSON',
        detail: 'Exporta los 53 puntos MTDH 2026 + entidades verificadas en orden oficial.',
        cta: 'Ir a Informes',
        target: 'reports',
        allowed: true,
      },
      {
        number: 3,
        title: 'Suscribirse a RSS 2.0',
        detail: 'Conecta n8n, Slack, Telegram o Apprise a los 4 canales abiertos.',
        cta: 'Noticias y RSS',
        target: 'news',
        allowed: true,
      },
      {
        number: 4,
        title: 'Cambiar estados humanos',
        detail: 'Aprobar centros o verificar menores en Fase 2 no se automatiza por API.',
        cta: 'Bloqueado',
        target: 'governance',
        allowed: false,
        lockedHint: 'Compuerta humana obligatoria',
      },
    ],
  },
  ai_copilot: {
    headline: 'Flujo asistido por IA (solo apoyo, nunca aprobación final)',
    summary: 'La IA estructura reportes y sugiere coincidencias, pero las decisiones críticas siempre requieren revisión humana.',
    steps: [
      {
        number: 1,
        title: 'Analizar reportes y consultas',
        detail: 'Empareja donaciones con centros verificados priorizando el Estado.',
        cta: 'Mapa y directorio',
        target: 'directory',
        allowed: true,
      },
      {
        number: 2,
        title: 'Apoyar verificación editorial',
        detail: 'Detecta señales de alerta en enlaces o documentos antes del veredicto.',
        cta: 'Ir a Verificación',
        target: 'verification',
        allowed: true,
      },
      {
        number: 3,
        title: 'Generar informes .lnd',
        detail: 'Consulta datos estructurados en español para responder preguntas precisas.',
        cta: 'Ir a Informes',
        target: 'reports',
        allowed: true,
      },
      {
        number: 4,
        title: 'Publicar o entregar sin humano',
        detail: 'Aprobar entidades, publicar desmentidos o entregar personas/mascotas.',
        cta: 'Bloqueado',
        target: 'reunification',
        allowed: false,
        lockedHint: 'Requiere validación humana verificada',
      },
    ],
  },
};

export default function RoleWorkflowGuide({
  activeRole,
  onSelectRole,
  onNavigate,
}: {
  activeRole: TacticalRoleId;
  onSelectRole: (role: TacticalRoleId) => void;
  onNavigate: (target: WorkflowTarget) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const spec = ROLE_WORKFLOWS[activeRole] || ROLE_WORKFLOWS.public;

  return (
    <section
      aria-labelledby="role-workflow-heading"
      className="surface-panel p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--accent-ink)]">
            <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Guía paso a paso según tu rol</span>
          </div>
          <h2 id="role-workflow-heading" className="text-base font-bold text-[var(--ink-primary)]">
            {spec.headline}
          </h2>
          <p className="text-xs text-[var(--ink-muted)] leading-relaxed max-w-3xl">
            {spec.summary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Cambiar rol para ver su flujo de trabajo"
            value={activeRole}
            onChange={(e) => onSelectRole(e.target.value as TacticalRoleId)}
            className="nb-input px-2.5 py-1.5 text-xs font-medium"
          >
            {TACTICAL_ROLES.map((r) => (
              <option key={r.id} value={r.id}>
                Rol: {r.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="nb-btn px-2.5 py-1.5 text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
            {expanded ? 'Ocultar pasos' : 'Ver pasos'}
          </button>
        </div>
      </div>

      {expanded && (
        <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {spec.steps.map((step) => (
            <li
              key={step.number}
              className={`rounded-xl p-3.5 border flex flex-col justify-between gap-3 ${
                step.allowed
                  ? 'border-[var(--border-hairline)] bg-[var(--accent-soft)]/55'
                  : 'border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] opacity-85'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="font-bold text-[var(--accent-ink)]">Paso {step.number}</span>
                  {step.allowed ? (
                    <span className="text-[var(--accent-ink)] font-sans font-medium">Disponible</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[var(--ink-muted)] font-sans">
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      Otro rol
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-semibold text-[var(--ink-primary)] leading-snug">
                  {step.title}
                </h3>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {step.detail}
                </p>
              </div>

              <div className="pt-1">
                {step.allowed ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(step.target)}
                    className="text-xs font-semibold text-[var(--accent-ink)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{step.cta}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <p className="text-[11px] text-[var(--ink-muted)]">{step.lockedHint}</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
