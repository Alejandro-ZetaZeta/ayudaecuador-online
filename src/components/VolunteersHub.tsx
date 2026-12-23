import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import type { TacticalRoleId } from '../data/tacticalCatalog';
import { ECUADOR_PROVINCES, type PreviewCenter } from '../types/sitedeck';
import WorkerClientHub from './WorkerClientHub';
import { place } from './centerWords';
import {
  Actions, Button, Check, Dialog, Empty, Facts, Fields, List, More, Notice, Page, Row, Section, SelectField, Skeleton, Status, Tabs,
  TextAreaField, TextField, Toolbar, type Tone,
} from './ui/admin';
import { curatorAuthHeaders } from '../lib/curatorSession';
import ConsentCheck from './ui/ConsentCheck';

type VolunteerSubTab = 'log' | 'register' | 'directory' | 'worker';

type VolunteerSkill =
  | 'logistica'
  | 'primeros_auxilios'
  | 'rescate'
  | 'transporte'
  | 'soporte_ti'
  | 'comunicacion'
  | 'verificacion'
  | 'veterinaria'
  | 'salud_mental'
  | 'cocina_albergue';

type VolunteerAvailability = 'inmediata' | 'fines_de_semana' | 'turnos_nocturnos' | 'remoto';

type ActivityCategory =
  | 'entrega_insumos'
  | 'registro_centro'
  | 'apoyo_medico'
  | 'rescate_apoyo'
  | 'verificacion_campo'
  | 'soporte_tecnico'
  | 'traslado'
  | 'tarea_equipo_voluntario'
  | 'otro';

interface PublicVolunteerProfile {
  id: string;
  code: string;
  display_name: string;
  province: string;
  canton: string;
  skills: VolunteerSkill[];
  availability: VolunteerAvailability;
  organization: string;
  registered_at: string;
  verified_hours: number;
  activities_count: number;
  review_status: 'pendiente' | 'aprobado' | 'rechazado';
}

interface VolunteerActivityRecord {
  id: string;
  folio: string;
  chain_index?: number;
  volunteer_code: string;
  volunteer_display_name: string;
  worker_kind?: string;
  province: string;
  center_slug: string | null;
  category: ActivityCategory;
  summary: string;
  hours: number;
  status: 'pendiente_verificacion' | 'verificado' | 'rechazado';
  evidence_sha256: string | null;
  receipt_hash?: string;
  possible_duplicate_of_folio?: string | null;
  source_mode: 'online' | 'offline_sync';
  client_created_at: string;
  synced_at: string;
  verified_by_role: string | null;
  verified_note: string | null;
}

interface VolunteerSummary {
  total_volunteers: number;
  total_activities: number;
  verified_hours: number;
  provinces_covered: number;
}

interface QueuedVolunteerAction {
  idempotency_key: string;
  kind: 'register' | 'activity';
  created_at: string;
  payload: Record<string, unknown>;
  label: string;
}

const OFFLINE_QUEUE_KEY = 'ayudaec_offline_volunteer_queue';
const LAST_CODE_KEY = 'ayudaec_my_volunteer_code';
const VERIFIER_ROLES = new Set<TacticalRoleId>([
  'coordinator',
  'center_admin',
  'super_admin',
  'official_media',
]);

const SKILL_OPTIONS: Array<{ id: VolunteerSkill; label: string }> = [
  { id: 'logistica', label: 'Logística y acopio' },
  { id: 'primeros_auxilios', label: 'Primeros auxilios' },
  { id: 'rescate', label: 'Rescate y campo' },
  { id: 'transporte', label: 'Transporte o 4x4' },
  { id: 'soporte_ti', label: 'Computación y datos' },
  { id: 'comunicacion', label: 'Radio y comunicación' },
  { id: 'verificacion', label: 'Verificación de fuentes' },
  { id: 'veterinaria', label: 'Atención veterinaria' },
  { id: 'salud_mental', label: 'Apoyo emocional' },
  { id: 'cocina_albergue', label: 'Cocina y albergues' },
];

const AVAILABILITY_LABELS: Record<VolunteerAvailability, string> = {
  inmediata: 'De inmediato',
  fines_de_semana: 'Fines de semana',
  turnos_nocturnos: 'Turnos nocturnos',
  remoto: 'Desde casa',
};

const ACTIVITY_OPTIONS: Array<{ id: ActivityCategory; label: string }> = [
  { id: 'entrega_insumos', label: 'Entrega de insumos' },
  { id: 'registro_centro', label: 'Actualización de centro' },
  { id: 'apoyo_medico', label: 'Apoyo médico' },
  { id: 'rescate_apoyo', label: 'Apoyo a brigada de rescate' },
  { id: 'verificacion_campo', label: 'Verificación en terreno' },
  { id: 'soporte_tecnico', label: 'Computación, mapas y datos' },
  { id: 'tarea_equipo_voluntario', label: 'Tarea desde casa' },
  { id: 'traslado', label: 'Traslado de carga' },
  { id: 'otro', label: 'Otra actividad' },
];

const ACTIVITY_LABEL_MAP = Object.fromEntries(
  ACTIVITY_OPTIONS.map((a) => [a.id, a.label])
) as Record<ActivityCategory, string>;

const SKILL_LABEL_MAP = Object.fromEntries(
  SKILL_OPTIONS.map((s) => [s.id, s.label])
) as Record<VolunteerSkill, string>;

const REVIEW_STATUS: Record<PublicVolunteerProfile['review_status'], [string, Tone]> = {
  pendiente: ['Por revisar', 'warn'], aprobado: ['Se ve en público', 'success'], rechazado: ['No se muestra', 'neutral'],
};

const ACT_STATUS: Record<VolunteerActivityRecord['status'], [string, Tone]> = {
  pendiente_verificacion: ['Por validar', 'warn'], verificado: ['Validada', 'success'], rechazado: ['Rechazada', 'neutral'],
};

function makeIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

function readQueue(): QueuedVolunteerAction[] {
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveQueue(items: QueuedVolunteerAction[]): void {
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function readSavedCode(): string {
  try {
    return window.localStorage.getItem(LAST_CODE_KEY) || '';
  } catch {
    return '';
  }
}

function persistSavedCode(code: string): void {
  try {
    window.localStorage.setItem(LAST_CODE_KEY, code);
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

interface VolunteersHubProps {
  activeRole: TacticalRoleId;
  centers: PreviewCenter[];
  initialSubTab?: VolunteerSubTab;
}

export default function VolunteersHub({
  activeRole,
  centers,
  initialSubTab = 'register',
}: VolunteersHubProps) {
  const [subTab, setSubTab] = useState<VolunteerSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [queue, setQueue] = useState<QueuedVolunteerAction[]>(() =>
    typeof window === 'undefined' ? [] : readQueue()
  );
  const [volunteers, setVolunteers] = useState<PublicVolunteerProfile[]>([]);
  const [activities, setActivities] = useState<VolunteerActivityRecord[]>([]);
  const [summary, setSummary] = useState<VolunteerSummary>({
    total_volunteers: 0,
    total_activities: 0,
    verified_hours: 0,
    provinces_covered: 0,
  });
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'info' | 'error'; text: string } | null>(null);
  const [filterProvince, setFilterProvince] = useState('');
  const [filterSkill, setFilterSkill] = useState('');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  // Registration form
  const [fullName, setFullName] = useState('');
  const [regProvince, setRegProvince] = useState('');
  const [regCanton, setRegCanton] = useState('');
  const [regOrg, setRegOrg] = useState('');
  const [regAvailability, setRegAvailability] = useState<VolunteerAvailability>('inmediata');
  const [regContact, setRegContact] = useState('');
  const [regSkills, setRegSkills] = useState<VolunteerSkill[]>([]);
  const [consent, setConsent] = useState(false);
  const [submittingReg, setSubmittingReg] = useState(false);

  // Activity log form
  const [actCode, setActCode] = useState<string>(() =>
    typeof window === 'undefined' ? '' : readSavedCode()
  );
  const [actName, setActName] = useState('');
  const [actProvince, setActProvince] = useState('');
  const [actCenterSlug, setActCenterSlug] = useState('');
  const [actCategory, setActCategory] = useState<ActivityCategory>('entrega_insumos');
  const [actHours, setActHours] = useState('2');
  const [actSummary, setActSummary] = useState('');
  const [actHash, setActHash] = useState('');
  const [submittingAct, setSubmittingAct] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [logError, setLogError] = useState('');

  const canVerify = VERIFIER_ROLES.has(activeRole);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const volParams = new URLSearchParams();
      if (filterProvince) volParams.set('province', filterProvince);
      if (filterSkill) volParams.set('skill', filterSkill);

      const actParams = new URLSearchParams();
      if (filterProvince) actParams.set('province', filterProvince);

      const [volRes, actRes] = await Promise.all([
        fetch(`/api/v1/volunteers?${volParams.toString()}`, { headers: curatorAuthHeaders() }),
        fetch(`/api/v1/volunteers/activities?${actParams.toString()}`, { headers: curatorAuthHeaders() }),
      ]);

      if (volRes.ok) {
        const volData = (await volRes.json()) as {
          volunteers?: PublicVolunteerProfile[];
          summary?: VolunteerSummary;
        };
        setVolunteers(Array.isArray(volData.volunteers) ? volData.volunteers : []);
        if (volData.summary) setSummary(volData.summary);
      }
      if (actRes.ok) {
        const actData = (await actRes.json()) as {
          activities?: VolunteerActivityRecord[];
          summary?: VolunteerSummary;
        };
        setActivities(Array.isArray(actData.activities) ? actData.activities : []);
        if (actData.summary) setSummary(actData.summary);
      }
    } catch {
      setNotice({
        kind: 'info',
        text: 'No pudimos cargar los voluntarios. Puedes registrar igual: se guarda en este equipo y se envía al volver la conexión.',
      });
    } finally {
      setLoading(false);
    }
    // Al entrar o salir el equipo cambia lo que devuelve el servidor
  }, [filterProvince, filterSkill, activeRole]);

  const flushQueue = useCallback(
    async (silentIfEmpty = false) => {
      const pending = readQueue();
      if (pending.length === 0) {
        if (!silentIfEmpty) {
          setNotice({ kind: 'info', text: 'No hay nada pendiente de enviar.' });
        }
        return;
      }

      setSyncing(true);
      const remaining: QueuedVolunteerAction[] = [];
      let syncedCount = 0;
      let refused = 0;

      for (const item of pending) {
        const endpoint =
          item.kind === 'register' ? '/api/v1/volunteers' : '/api/v1/volunteers/activities';
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Idempotency-Key': item.idempotency_key,
            },
            body: JSON.stringify(item.payload),
          });
          if (res.ok) {
            syncedCount += 1;
            if (item.kind === 'register') {
              const data = (await res.json()) as { volunteer?: PublicVolunteerProfile };
              if (data.volunteer?.code) {
                setActCode(data.volunteer.code);
                persistSavedCode(data.volunteer.code);
              }
            }
          } else if (res.status >= 500) {
            remaining.push(item);
          } else {
            // No se borra: la persona puede corregirlo o avisar.
            remaining.push(item);
            refused += 1;
          }
        } catch {
          remaining.push(item);
        }
      }

      saveQueue(remaining);
      setQueue(remaining);
      setSyncing(false);

      if (refused > 0) {
        setNotice({ kind: 'error', text: `El servidor no aceptó ${refused} de los registros guardados. Siguen en este equipo.` });
        if (syncedCount > 0) void loadData();
      } else if (syncedCount > 0) {
        setNotice({
          kind: 'ok',
          text:
            remaining.length === 0
              ? `Listo: ${syncedCount} ${syncedCount === 1 ? 'registro enviado' : 'registros enviados'}.`
              : `Se enviaron ${syncedCount} registros; quedan ${remaining.length} guardados en este equipo.`,
        });
        void loadData();
      } else if (remaining.length > 0 && !silentIfEmpty) {
        setNotice({
          kind: 'info',
          text: `Aún no hay respuesta del servidor. Tus ${remaining.length} registros siguen guardados en este equipo.`,
        });
      }
    },
    [loadData]
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void flushQueue(true);
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushQueue]);

  const toggleSkill = (skill: VolunteerSkill) => {
    setRegSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const enqueueOffline = (item: QueuedVolunteerAction) => {
    const next = [...readQueue(), item];
    saveQueue(next);
    setQueue(next);
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);

    if (fullName.trim().length < 3) {
      setNotice({ kind: 'error', text: 'Ingresa tu nombre y apellido o alias (mínimo 3 caracteres).' });
      return;
    }
    if (regContact.trim().length < 5) {
      setNotice({
        kind: 'error',
        text: 'Indica un contacto privado (correo o teléfono) para coordinación. No se publica en abierto.',
      });
      return;
    }

    if (regSkills.length === 0) {
      setNotice({ kind: 'error', text: 'Marca al menos una forma de ayudar.' });
      return;
    }

    const idempotencyKey = makeIdempotencyKey('vol');
    const createdAt = new Date().toISOString();
    const payload = {
      full_name: fullName.trim(),
      province: regProvince,
      canton: regCanton.trim() || regProvince,
      organization: regOrg.trim() || 'Independiente',
      availability: regAvailability,
      skills: regSkills,
      private_contact: regContact.trim(),
      idempotency_key: idempotencyKey,
      offline_created_at: createdAt,
      lopdp_consent_accepted: consent,
    };

    setSubmittingReg(true);
    try {
      if (!isOnline) {
        enqueueOffline({
          idempotency_key: idempotencyKey,
          kind: 'register',
          created_at: createdAt,
          payload,
          label: `Alta voluntario (${fullName.trim()})`,
        });
        setFullName('');
        setRegContact('');
        setRegCanton('');
        setConsent(false);
        setNotice({
          kind: 'info',
          text: 'Sin señal: guardado en este equipo. Se enviará al volver la conexión.',
        });
        return;
      }

      const res = await fetch('/api/v1/volunteers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        volunteer?: PublicVolunteerProfile;
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        setNotice({ kind: 'error', text: data.error || 'No se pudo completar el registro.' });
        return;
      }

      if (data.volunteer?.code) {
        setActCode(data.volunteer.code);
        persistSavedCode(data.volunteer.code);
      }
      setFullName('');
      setRegContact('');
      setRegCanton('');
      setConsent(false);
      setNotice({
        kind: 'ok',
        text: data.volunteer
          ? `Inscripción lista. El código es ${data.volunteer.code}. Guárdalo: sirve para registrar actividades. El equipo revisa la inscripción antes de mostrarla.`
          : data.message || 'Registro confirmado.',
      });
      void loadData();
    } catch {
      enqueueOffline({
        idempotency_key: idempotencyKey,
        kind: 'register',
        created_at: createdAt,
        payload,
        label: `Alta voluntario (${fullName.trim()})`,
      });
      setNotice({
        kind: 'info',
        text: 'El servidor no respondió. El registro quedó guardado en este equipo y se enviará después.',
      });
    } finally {
      setSubmittingReg(false);
    }
  };

  const handleLogActivity = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setLogError('');

    if (actCode.trim().length < 3) {
      setLogError('Escribe el código de voluntario o un alias.');
      return;
    }
    if (actSummary.trim().length < 10) {
      setLogError('Describe brevemente la actividad realizada (mínimo 10 caracteres).');
      return;
    }

    const idempotencyKey = makeIdempotencyKey('act');
    const createdAt = new Date().toISOString();
    const parsedHours = Number.parseFloat(actHours);
    const payload = {
      volunteer_code: actCode.trim().toUpperCase(),
      volunteer_display_name: actName.trim() || undefined,
      province: actProvince,
      center_slug: actCenterSlug || null,
      category: actCategory,
      hours: Number.isFinite(parsedHours) ? parsedHours : 1,
      summary: actSummary.trim(),
      evidence_sha256: actHash.trim() || null,
      source_mode: isOnline ? 'online' : 'offline_sync',
      idempotency_key: idempotencyKey,
      client_created_at: createdAt,
    };

    setSubmittingAct(true);
    try {
      if (!isOnline) {
        enqueueOffline({
          idempotency_key: idempotencyKey,
          kind: 'activity',
          created_at: createdAt,
          payload: { ...payload, source_mode: 'offline_sync' },
          label: `Bitácora (${ACTIVITY_LABEL_MAP[actCategory]})`,
        });
        setActSummary('');
        setActHash('');
        setLogOpen(false);
        setNotice({
          kind: 'info',
          text: 'Sin señal: la actividad quedó guardada en este equipo y se enviará al volver la conexión.',
        });
        return;
      }

      const res = await fetch('/api/v1/volunteers/activities', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        activity?: VolunteerActivityRecord;
        message?: string;
        error?: string;
      };

      if (!res.ok) {
        setLogError(data.error || 'No se pudo registrar la actividad.');
        return;
      }

      setActSummary('');
      setActHash('');
      persistSavedCode(actCode.trim().toUpperCase());
      setLogOpen(false);
      setNotice({
        kind: 'ok',
        text: data.activity
          ? `Actividad registrada: ${data.activity.folio}. Falta que un coordinador la valide.`
          : data.message || 'Actividad registrada.',
      });
      void loadData();
    } catch {
      enqueueOffline({
        idempotency_key: idempotencyKey,
        kind: 'activity',
        created_at: createdAt,
        payload: { ...payload, source_mode: 'offline_sync' },
        label: `Bitácora (${ACTIVITY_LABEL_MAP[actCategory]})`,
      });
      setLogOpen(false);
      setNotice({
        kind: 'info',
        text: 'El servidor no respondió. La actividad quedó guardada en este equipo y se enviará después.',
      });
    } finally {
      setSubmittingAct(false);
    }
  };

  const handleVerifyActivity = async (id: string, status: 'verificado' | 'rechazado') => {
    setVerifyingId(id);
    try {
      const res = await fetch(`/api/v1/volunteers/activities/${encodeURIComponent(id)}/verify`, {
        method: 'PATCH',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          status,
          note:
            status === 'verificado'
              ? 'Validado en revisión operativa.'
              : 'Rechazado por falta de detalle verificable.',
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setNotice({ kind: 'error', text: data.error || 'No tienes permiso para validar horas.' });
        return;
      }
      setNotice({
        kind: 'ok',
        text:
          status === 'verificado'
            ? 'Actividad validada. Las horas ya cuentan.'
            : 'Actividad rechazada.',
      });
      void loadData();
    } catch {
      setNotice({ kind: 'error', text: 'Error de red al validar la actividad.' });
    } finally {
      setVerifyingId(null);
    }
  };

  const handleReviewVolunteer = async (vol: PublicVolunteerProfile, status: 'aprobado' | 'rechazado') => {
    setVerifyingId(vol.id);
    try {
      const res = await fetch(`/api/v1/volunteers/${encodeURIComponent(vol.id)}/review`, {
        method: 'PATCH',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setNotice({ kind: 'error', text: data.error || 'No se pudo guardar la revisión.' });
        return;
      }
      setNotice({ kind: 'ok', text: status === 'aprobado' ? `${vol.display_name} ya sale en la lista pública.` : `${vol.display_name} no sale en la lista pública.` });
      void loadData();
    } catch {
      setNotice({ kind: 'error', text: 'Sin conexión. La revisión no se guardó.' });
    } finally {
      setVerifyingId(null);
    }
  };

  const filteredCenters = useMemo(() => {
    return centers.filter((c) => !actProvince || c.province === actProvince);
  }, [centers, actProvince]);

  const provinceFilter = (
    <SelectField label="Provincia" value={filterProvince} onChange={(e) => setFilterProvince(e.target.value)}>
      <option value="">Todas</option>
      {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
    </SelectField>
  );
  const pending = activities.filter((a) => a.status === 'pendiente_verificacion').length;

  return (
    <Page>
      <Tabs
        label="Voluntarios"
        value={subTab}
        onChange={setSubTab}
        tabs={[
          { id: 'log', label: 'Actividades', count: activities.length },
          { id: 'directory', label: 'Personas', count: volunteers.length },
          { id: 'register', label: 'Inscribir' },
          { id: 'worker', label: 'Tareas desde casa' },
        ]}
      />

      {queue.length > 0 && (
        <Notice tone="warn" title={`${queue.length} ${queue.length === 1 ? 'registro guardado' : 'registros guardados'} en este equipo, sin enviar`}>
          <div><Button variant="quiet" compact icon={RefreshCw} busy={syncing} onClick={() => { if (!syncing) void flushQueue(false); }}>{syncing ? 'Enviando…' : 'Enviar ahora'}</Button></div>
        </Notice>
      )}
      {!isOnline && <Notice tone="warn" title="Estás sin conexión"><p>Puedes seguir registrando: se guarda en este equipo.</p></Notice>}
      {notice && <Notice tone={notice.kind === 'ok' ? 'success' : notice.kind === 'error' ? 'danger' : 'info'} title={notice.text} live="status" />}

      {subTab === 'log' && (
        <Section
          hint={`${pending} por validar. ${summary.verified_hours} horas validadas en total.`}
          actions={<Button icon={Plus} onClick={() => { setLogError(''); setLogOpen(true); }}>Registrar actividad</Button>}
        >
          <Toolbar>{provinceFilter}</Toolbar>
          {loading && activities.length === 0 && <Skeleton rows={4} />}
          {!loading && activities.length === 0 && <Empty title={canVerify ? 'No hay actividades registradas' : 'No hay actividades validadas'}>Registra una entrega, un turno o una verificación. Sale aquí cuando el equipo la valida.</Empty>}
          {activities.length > 0 && !canVerify && <p className="pub-soft">Validan las horas los coordinadores, los centros, los medios acreditados y el súper administrador.</p>}
          {activities.length > 0 && (
            <List label="Actividades">
              {activities.map((act) => (
                <Row
                  key={act.id}
                  title={`${ACTIVITY_LABEL_MAP[act.category] || act.category}, ${act.hours} h`}
                  meta={`${act.volunteer_display_name.replace(/\.$/, '')}. ${act.province}. ${formatDateTime(act.client_created_at)}`}
                  aside={<>{act.possible_duplicate_of_folio && <Status tone="warn">Posible duplicado</Status>}<Status tone={ACT_STATUS[act.status][1]}>{ACT_STATUS[act.status][0]}</Status></>}
                  actions={canVerify && act.status === 'pendiente_verificacion' && (
                    <>
                      <Button variant="quiet" compact busy={verifyingId === act.id} onClick={() => void handleVerifyActivity(act.id, 'verificado')}>Validar</Button>
                      <Button variant="quiet" compact busy={verifyingId === act.id} onClick={() => void handleVerifyActivity(act.id, 'rechazado')}>Rechazar</Button>
                    </>
                  )}
                >
                  <p>{act.summary}</p>
                  <Facts items={[
                    ['Se parece a', act.possible_duplicate_of_folio],
                    ['Código del voluntario', act.volunteer_code],
                    ['Centro', act.center_slug && (centers.find((c) => c.slug === act.center_slug)?.name ?? act.center_slug)],
                    ['Folio', act.folio],
                    ['Registrada', act.source_mode === 'offline_sync' ? 'Sin conexión, enviada después' : 'Con conexión'],
                    ['Huella de la prueba', act.evidence_sha256 && <span className="break-all">{act.evidence_sha256}</span>],
                    ['Recibo', typeof act.chain_index === 'number' && act.receipt_hash && <span className="break-all">{act.chain_index}: {act.receipt_hash}</span>],
                  ]} />
                </Row>
              ))}
            </List>
          )}
        </Section>
      )}

      {subTab === 'directory' && (
        <Section hint="Solo se ve el nombre corto y el código. Los teléfonos y correos no se muestran.">
          <Toolbar>
            {provinceFilter}
            <SelectField label="Cómo ayuda" value={filterSkill} onChange={(e) => setFilterSkill(e.target.value)}>
              <option value="">Todas las formas</option>
              {SKILL_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </SelectField>
          </Toolbar>
          {loading && volunteers.length === 0 && <Skeleton rows={4} />}
          {!loading && volunteers.length === 0 && (
            <Empty title={filterProvince || filterSkill ? 'Nadie coincide con estos filtros' : canVerify ? 'Todavía no hay voluntarios inscritos' : 'Todavía no hay voluntarios aprobados'} action={<div><Button variant="quiet" onClick={() => setSubTab('register')}>Inscribir a alguien</Button></div>} />
          )}
          {volunteers.length > 0 && (
            <List label="Voluntarios">
              {volunteers.map((vol) => (
                <Row
                  key={vol.id}
                  title={vol.display_name}
                  meta={`${place(vol.canton, vol.province)}. ${vol.skills.map((k) => SKILL_LABEL_MAP[k] || k).join(', ')}`}
                  aside={<>{canVerify && <Status tone={REVIEW_STATUS[vol.review_status][1]}>{REVIEW_STATUS[vol.review_status][0]}</Status>}<Status>{AVAILABILITY_LABELS[vol.availability]}</Status></>}
                  actions={canVerify && (
                    <>
                      {vol.review_status !== 'aprobado' && <Button variant="quiet" compact busy={verifyingId === vol.id} onClick={() => void handleReviewVolunteer(vol, 'aprobado')}>Aprobar</Button>}
                      {vol.review_status !== 'rechazado' && <Button variant="quiet" compact busy={verifyingId === vol.id} onClick={() => void handleReviewVolunteer(vol, 'rechazado')}>{vol.review_status === 'aprobado' ? 'Quitar de la lista' : 'Rechazar'}</Button>}
                    </>
                  )}
                >
                  <Facts items={[
                    ['Organización', vol.organization], ['Código', vol.code], ['Actividades', String(vol.activities_count)], ['Horas validadas', String(vol.verified_hours)],
                  ]} />
                </Row>
              ))}
            </List>
          )}
        </Section>
      )}

      {subTab === 'register' && (
        <Section hint={actCode ? `Código guardado en este equipo: ${actCode}` : undefined}>
          <form onSubmit={handleRegister} className="adm-section">
            <Fields two>
              <TextField label="Nombre y apellido" hint="Se muestra solo el nombre y una inicial, cuando el equipo lo aprueba." required value={fullName} onChange={(e) => setFullName(e.target.value)} />
              <TextField label="Correo o WhatsApp" hint="Privado: no se publica." required value={regContact} onChange={(e) => setRegContact(e.target.value)} />
              <SelectField label="Provincia" required value={regProvince} onChange={(e) => setRegProvince(e.target.value)}>
                <option value="">Elige una</option>
                {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
              </SelectField>
              <TextField label="Cantón (opcional)" value={regCanton} onChange={(e) => setRegCanton(e.target.value)} />
              <SelectField label="Cuándo puede" value={regAvailability} onChange={(e) => setRegAvailability(e.target.value as VolunteerAvailability)}>
                {(Object.keys(AVAILABILITY_LABELS) as VolunteerAvailability[]).map((k) => <option key={k} value={k}>{AVAILABILITY_LABELS[k]}</option>)}
              </SelectField>
              <TextField label="Organización (opcional)" value={regOrg} onChange={(e) => setRegOrg(e.target.value)} />
              <fieldset className="adm-wide">
                <legend className="pub-label">Cómo puede ayudar</legend>
                <div className="grid sm:grid-cols-2 gap-x-6">
                  {SKILL_OPTIONS.map((o) => <Check key={o.id} label={o.label} checked={regSkills.includes(o.id)} onChange={() => toggleSkill(o.id)} />)}
                </div>
              </fieldset>
            </Fields>
            <ConsentCheck use="organizar el voluntariado" checked={consent} onChange={setConsent} />
            <Actions><Button type="submit" busy={submittingReg}>{submittingReg ? 'Guardando…' : isOnline ? 'Inscribir' : 'Guardar sin conexión'}</Button></Actions>
          </form>
        </Section>
      )}

      {subTab === 'worker' && <WorkerClientHub savedVolunteerCode={actCode} onActivityCreated={() => void loadData()} canWork={activeRole !== 'public'} />}

      <Dialog open={logOpen} onClose={() => setLogOpen(false)} title="Registrar una actividad" width="44rem">
        <form onSubmit={handleLogActivity} className="adm-section">
          <Fields two>
            <TextField label="Código de voluntario o alias" required value={actCode} onChange={(e) => setActCode(e.target.value)} placeholder="VOL-EC-2026-XXXX" />
            <TextField label="Nombre que se muestra (opcional)" value={actName} onChange={(e) => setActName(e.target.value)} />
            <SelectField label="Qué se hizo" value={actCategory} onChange={(e) => setActCategory(e.target.value as ActivityCategory)}>
              {ACTIVITY_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </SelectField>
            <TextField label="Horas" type="number" step="0.25" min="0.25" max="24" required value={actHours} onChange={(e) => setActHours(e.target.value)} />
            <SelectField label="Provincia" required value={actProvince} onChange={(e) => setActProvince(e.target.value)}>
              <option value="">Elige una</option>
              {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
            </SelectField>
            <SelectField label="Centro (opcional)" value={actCenterSlug} onChange={(e) => setActCenterSlug(e.target.value)}>
              <option value="">Ninguno</option>
              {filteredCenters.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </SelectField>
            <div className="adm-wide"><TextAreaField label="Resumen" hint="Qué se entregó, comprobó o coordinó. Sin datos personales de otras personas." required value={actSummary} onChange={(e) => setActSummary(e.target.value)} /></div>
          </Fields>
          <More summary="Agregar la huella de una prueba">
            <TextField label="Huella SHA-256 del acta o la foto" value={actHash} onChange={(e) => setActHash(e.target.value)} />
          </More>
          {logError && <Notice tone="danger" title={logError} live="alert" />}
          <Actions><Button type="submit" busy={submittingAct}>{submittingAct ? 'Guardando…' : isOnline ? 'Registrar' : 'Guardar sin conexión'}</Button></Actions>
        </form>
      </Dialog>
    </Page>
  );
}
