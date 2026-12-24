import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LocateFixed, Plus, RefreshCw, TriangleAlert } from 'lucide-react';
import type { TacticalRoleId } from '../data/tacticalCatalog';
import { ECUADOR_PROVINCES } from '../types/sitedeck';
import { place } from './centerWords';
import {
  Actions, Button, Dialog, Empty, Facts, Fields, List, LoadError, Notice, OutLink, Page, Row, Section, SelectField, Skeleton, Status,
  TextAreaField, TextField, type Tone,
} from './ui/admin';
import { curatorAuthHeaders } from '../lib/curatorSession';
import { roadStaleNotice } from '../lib/situation';
import LegalLine from '../public/LegalLine';
import ConsentCheck from './ui/ConsentCheck';

export type InfraCategory =
  | 'dano_estructural'
  | 'via_colapsada'
  | 'puente_afectado'
  | 'maquinaria_pesada'
  | 'socorro_rescate'
  | 'apoyo_aereo';

export type InfraUrgency = 'critica' | 'alta' | 'media' | 'baja';
export type InfraStatus = 'reportado' | 'en_evaluacion' | 'atendido' | 'cerrado';

export interface InfrastructureReport {
  id: string;
  folio: string;
  category: InfraCategory;
  title: string;
  description: string;
  urgency: InfraUrgency;
  province: string;
  canton: string;
  latitude: number;
  longitude: number;
  evidence_url: string | null;
  evidence_sha256: string | null;
  status: InfraStatus;
  assigned_entity: string | null;
  source_mode: 'online' | 'offline_sync';
  created_at: string;
  updated_at?: string;
  history: Array<{ status: InfraStatus; timestamp: string; actor_role: string; note: string }>;
}

export const INFRA_CATEGORY_LABELS: Record<InfraCategory, string> = {
  dano_estructural: 'Daños estructurales',
  via_colapsada: 'Vías colapsadas',
  puente_afectado: 'Puentes afectados',
  maquinaria_pesada: 'Maquinaria pesada',
  socorro_rescate: 'Socorro y rescate',
  apoyo_aereo: 'Apoyo aéreo (helicóptero)',
};

const URGENCY: Record<InfraUrgency, [string, Tone]> = {
  critica: ['Crítica', 'danger'], alta: ['Alta', 'warn'], media: ['Media', 'neutral'], baja: ['Baja', 'neutral'],
};
const STATUS: Record<InfraStatus, [string, Tone]> = {
  reportado: ['Sin revisar', 'warn'], en_evaluacion: ['En evaluación', 'info'], atendido: ['Atendido', 'success'], cerrado: ['Cerrado', 'neutral'],
};
const when = (iso: string) => new Date(iso).toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Guayaquil' });

const INFRA_QUEUE_KEY = 'ayudaec_offline_infra_queue';
const MODERATOR_ROLES = new Set<TacticalRoleId>(['super_admin', 'coordinator', 'official_media', 'center_admin']);

interface QueuedInfra {
  idempotency_key: string;
  payload: Record<string, unknown>;
}

function readQueue(): QueuedInfra[] {
  try {
    const raw = window.localStorage.getItem(INFRA_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedInfra[]) : [];
  } catch {
    return [];
  }
}

function saveQueue(q: QueuedInfra[]) {
  try {
    window.localStorage.setItem(INFRA_QUEUE_KEY, JSON.stringify(q));
  } catch {
    // ignore
  }
}

export default function InfrastructureReportsPanel({
  activeRole,
  onReportsUpdated,
}: {
  activeRole: TacticalRoleId;
  onReportsUpdated?: (items: InfrastructureReport[]) => void;
}) {
  const [reports, setReports] = useState<InfrastructureReport[]>([]);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [queue, setQueue] = useState<QueuedInfra[]>(() => (typeof window === 'undefined' ? [] : readQueue()));
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [formNotice, setFormNotice] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading');
  const [syncing, setSyncing] = useState(false);

  const [category, setCategory] = useState<InfraCategory>('via_colapsada');
  const [urgency, setUrgency] = useState<InfraUrgency>('critica');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [province, setProvince] = useState('');
  const [canton, setCanton] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [consent, setConsent] = useState(false);

  const canManage = MODERATOR_ROLES.has(activeRole);

  const loadReports = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/infrastructure');
      if (!res.ok) throw new Error('infra');
      const d = (await res.json()) as { reports?: InfrastructureReport[] };
      const list = d.reports || [];
      setReports(list);
      setLoad('ready');
      onReportsUpdated?.(list);
    } catch {
      // Sin conexión se conserva lo que ya estaba en pantalla
      setLoad((prev) => (prev === 'ready' ? prev : 'error'));
    }
  }, [onReportsUpdated]);

  const flushQueue = useCallback(async () => {
    const pending = readQueue();
    if (pending.length === 0) return;
    setSyncing(true);
    const left: QueuedInfra[] = [];
    let sent = 0;
    let refused = 0;
    for (const item of pending) {
      try {
        const res = await fetch('/api/v1/infrastructure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': item.idempotency_key },
          body: JSON.stringify({ ...item.payload, source_mode: 'offline_sync' }),
        });
        if (res.ok) sent += 1;
        else {
          left.push(item);
          if (res.status < 500 && res.status !== 429) refused += 1;
        }
      } catch {
        left.push(item);
      }
    }
    saveQueue(left);
    setQueue(left);
    setSyncing(false);
    if (refused > 0) setNotice({ ok: false, text: `El servidor no aceptó ${refused} de los reportes guardados. Siguen en este equipo.` });
    else if (sent > 0) setNotice({ ok: true, text: sent === 1 ? 'Se envió el reporte que estaba guardado.' : `Se enviaron ${sent} reportes que estaban guardados.` });
    if (sent > 0) void loadReports();
  }, [loadReports]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void flushQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushQueue]);

  const captureGps = () => {
    if (!navigator.geolocation) {
      setFormNotice('Tu navegador no permite geolocalización automática.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(5));
        setLng(pos.coords.longitude.toFixed(5));
        setFormNotice('');
      },
      () => setFormNotice('No pudimos leer tu ubicación. Escribe las coordenadas a mano.')
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormNotice('');
    const idempotencyKey = `inf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
      category,
      urgency,
      title: title.trim(),
      description: description.trim(),
      province,
      canton: canton.trim() || province,
      latitude: Number.parseFloat(lat),
      longitude: Number.parseFloat(lng),
      evidence_url: evidenceUrl.trim() || undefined,
      source_mode: isOnline ? 'online' : 'offline_sync',
      idempotency_key: idempotencyKey,
      lopdp_consent_accepted: consent,
    };

    if (!isOnline) {
      const next = [...readQueue(), { idempotency_key: idempotencyKey, payload }];
      saveQueue(next);
      setQueue(next);
      setTitle('');
      setDescription('');
      setConsent(false);
      setFormOpen(false);
      setNotice({ ok: true, text: 'Sin señal: el reporte quedó guardado en este equipo y se enviará al volver la conexión.' });
      return;
    }

    try {
      const res = await fetch('/api/v1/infrastructure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(payload),
      });
      const d = (await res.json()) as { report?: InfrastructureReport; error?: string };
      if (!res.ok) {
        setFormNotice(d.error || 'Revisa los datos del reporte.');
        return;
      }
      setTitle('');
      setDescription('');
      setEvidenceUrl('');
      setConsent(false);
      setFormOpen(false);
      setNotice({ ok: true, text: `Reporte ${d.report?.folio} recibido. Saldrá en el mapa cuando el equipo lo revise.` });
      void loadReports();
    } catch {
      const next = [...readQueue(), { idempotency_key: idempotencyKey, payload }];
      saveQueue(next);
      setQueue(next);
      setConsent(false);
      setFormOpen(false);
      setNotice({ ok: true, text: 'El servidor no respondió: el reporte quedó guardado en este equipo y se enviará después.' });
    }
  };

  /** Con `reconfirm` solo se renueva la hora: el estado y el responsable quedan como estaban. */
  const handleAdvanceStatus = async (id: string, status: InfraStatus, reconfirm = false) => {
    const res = await fetch(`/api/v1/infrastructure/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        status,
        assigned_entity: status === 'en_evaluacion' && !reconfirm ? 'Equipo técnico / GAD' : undefined,
        note: reconfirm ? 'Se confirmó que sigue igual.' : undefined,
      }),
    });
    if (res.ok) {
      setNotice({ ok: true, text: reconfirm ? 'Confirmado: sigue igual.' : `Estado: ${STATUS[status][0].toLowerCase()}.` });
      void loadReports();
    } else {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      setNotice({ ok: false, text: d.error || 'No se pudo cambiar el estado.' });
    }
  };

  return (
    <Page>
      {notice && <Notice tone={notice.ok ? 'success' : 'danger'} title={notice.text} live="status" />}
      {queue.length > 0 && (
        <Notice tone="warn" title={`${queue.length} ${queue.length === 1 ? 'reporte guardado' : 'reportes guardados'} en este equipo, sin enviar`}>
          <div><Button variant="quiet" compact icon={RefreshCw} busy={syncing} onClick={() => { if (!syncing) void flushQueue(); }}>{syncing ? 'Enviando…' : 'Enviar ahora'}</Button></div>
        </Notice>
      )}
      <Section
        hint="Daños, vías cerradas y pedidos de rescate. Un reporte nuevo sale en el mapa cuando el equipo lo revisa."
        actions={<Button icon={Plus} onClick={() => { setFormNotice(''); setFormOpen(true); }}>Reportar un daño</Button>}
      >
        {load === 'loading' && <Skeleton rows={3} />}
        {load === 'error' && <LoadError what="los reportes de vías y daños" onRetry={() => { setLoad('loading'); void loadReports(); }} />}
        {load === 'ready' && reports.length === 0 && <Empty title="No hay daños reportados">Cuando el equipo registre uno, aparecerá aquí y en el mapa.</Empty>}
        {reports.length > 0 && (
          <List label="Reportes de vías y daños">
            {reports.map((rep) => {
              const stale = roadStaleNotice(rep);
              return (
              <Row
                key={rep.id}
                title={rep.title}
                meta={`${INFRA_CATEGORY_LABELS[rep.category]}. ${place(rep.canton, rep.province)}. ${when(rep.created_at)}`}
                aside={<><Status tone={URGENCY[rep.urgency][1]} icon={rep.urgency === 'alta' ? TriangleAlert : undefined}>{URGENCY[rep.urgency][0]}</Status><Status tone={STATUS[rep.status][1]}>{STATUS[rep.status][0]}</Status></>}
                actions={canManage && rep.status !== 'cerrado' && rep.status !== 'atendido' && (
                  <>
                    {rep.status === 'reportado' && <Button variant="quiet" compact onClick={() => void handleAdvanceStatus(rep.id, 'en_evaluacion')}>Pasar a evaluación</Button>}
                    {stale && <Button variant="quiet" compact onClick={() => void handleAdvanceStatus(rep.id, rep.status, true)}>Sigue igual</Button>}
                    <Button variant="quiet" compact onClick={() => void handleAdvanceStatus(rep.id, 'atendido')}>Marcar atendido</Button>
                  </>
                )}
              >
                <p>{rep.description}</p>
                {stale && <p><Status tone="warn" icon={TriangleAlert}>{stale}</Status></p>}
                <Facts items={[
                  ['A cargo de', rep.assigned_entity],
                  ['Coordenadas', `${rep.latitude.toFixed(4)}, ${rep.longitude.toFixed(4)}`],
                  ['Código', rep.folio],
                  ['Prueba', rep.evidence_url && <OutLink href={rep.evidence_url} about={rep.title}>Abrir enlace</OutLink>],
                ]} />
              </Row>
              );
            })}
          </List>
        )}
      </Section>

      <Dialog open={formOpen} onClose={() => setFormOpen(false)} title="Reportar un daño" width="44rem">
        <form onSubmit={handleSubmit} className="adm-section">
          <Fields two>
            <SelectField label="Qué pasó" value={category} onChange={(e) => setCategory(e.target.value as InfraCategory)}>
              {(Object.keys(INFRA_CATEGORY_LABELS) as InfraCategory[]).map((k) => <option key={k} value={k}>{INFRA_CATEGORY_LABELS[k]}</option>)}
            </SelectField>
            <SelectField label="Urgencia" value={urgency} onChange={(e) => setUrgency(e.target.value as InfraUrgency)}>
              <option value="critica">Crítica: hay vidas en riesgo o gente aislada</option>
              <option value="alta">Alta</option>
              <option value="media">Media</option>
              <option value="baja">Baja</option>
            </SelectField>
            <div className="adm-wide"><TextField label="Título" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Puente caído, no pasan ambulancias" /></div>
            <div className="adm-wide"><TextAreaField label="Detalle" hint="Personas aisladas, por dónde se puede llegar y qué hace falta." required value={description} onChange={(e) => setDescription(e.target.value)} /></div>
            <SelectField label="Provincia" required value={province} onChange={(e) => setProvince(e.target.value)}>
              <option value="">Elige una</option>
              {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
            </SelectField>
            <TextField label="Cantón, vía o kilómetro (opcional)" value={canton} onChange={(e) => setCanton(e.target.value)} />
            <TextField label="Latitud" required inputMode="text" pattern="-?[0-9]+([.][0-9]+)?" value={lat} onChange={(e) => setLat(e.target.value)} />
            <TextField label="Longitud" required inputMode="text" pattern="-?[0-9]+([.][0-9]+)?" value={lng} onChange={(e) => setLng(e.target.value)} />
            <div className="adm-wide"><Button variant="quiet" compact icon={LocateFixed} onClick={captureGps}>Usar mi ubicación</Button></div>
            <div className="adm-wide"><TextField label="Enlace a una foto o noticia (opcional)" type="url" value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)} placeholder="https://" /></div>
          </Fields>
          {formNotice && <Notice tone="danger" title={formNotice} live="alert" />}
          <ConsentCheck use="revisar este reporte y avisar a la gente" checked={consent} onChange={setConsent} />
          <LegalLine />
          <Actions><Button type="submit">{isOnline ? 'Publicar reporte' : 'Guardar sin conexión'}</Button></Actions>
        </form>
      </Dialog>
    </Page>
  );
}
