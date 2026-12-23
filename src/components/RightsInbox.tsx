import { useCallback, useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { curatorAuthHeaders } from '../lib/curatorSession';
import { RIGHTS, RIGHTS_SCOPES, RIGHTS_STATUS, type RightsRequest, type RightsStatus } from '../types/rightsRequests';
import { Actions, Button, Choices, Empty, Facts, List, LoadError, Notice, Row, Section, Skeleton, Status, TextAreaField, type Tone } from './ui/admin';

const API = '/api/admin/lopdp/arco-requests';
const TONE: Record<RightsStatus, Tone> = { nueva: 'danger', en_tramite: 'warn', respondida: 'success' };
const day = new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', day: 'numeric', month: 'long' });
const labelOf = (list: readonly { id: string; label: string }[], id: string) => list.find((x) => x.id === id)?.label ?? id;

/** Cuánto queda para responder, en palabras. */
export function deadline(iso: string): string {
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return 'Plazo vencido';
  return days === 1 ? 'Queda 1 día' : `Quedan ${days} días`;
}

function RightsItem({ request: r, onChange }: { request: RightsRequest; onChange: (r: RightsRequest) => void }) {
  const [resolution, setResolution] = useState(r.resolution);
  const [status, setStatus] = useState<RightsStatus>(r.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = status !== r.status || resolution.trim() !== r.resolution;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API}/${r.folio}`, {
        method: 'PATCH',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status, resolution }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'No pudimos guardar el cambio.');
      setResolution(body.request.resolution);
      onChange(body.request);
    } catch (err) {
      setError(err instanceof TypeError ? 'No hay conexión. Intenta otra vez.' : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Row
      title={labelOf(RIGHTS, r.right_type)}
      meta={`${r.requester_name} · ${r.status === 'respondida' ? `Llegó el ${day.format(new Date(r.created_at))}` : `${deadline(r.due_at)}, hasta el ${day.format(new Date(r.due_at))}`}`}
      aside={<Status tone={TONE[r.status]}>{RIGHTS_STATUS[r.status]}</Status>}
    >
      <p className="pub-prose whitespace-pre-wrap">{r.details}</p>
      <Facts items={[
        ['Sobre', labelOf(RIGHTS_SCOPES, r.subject_scope)],
        ['Correo', r.requester_email],
        ['Código que indicó', r.reference],
        ['Folio', r.folio],
      ]} />
      <p>Antes de entregar, cambiar o borrar datos, comprueba que quien escribe es su titular.</p>
      <Actions>
        <a className="pub-btn pub-btn--quiet" href={`mailto:${encodeURIComponent(r.requester_email)}?subject=${encodeURIComponent(`Tu solicitud ${r.folio}`)}`}>
          <Mail aria-hidden="true" /> Escribir a {r.requester_name}
        </a>
      </Actions>
      <div className="pub-field">
        <p className="pub-label">Estado</p>
        <Choices
          label={`Estado de la solicitud ${r.folio}`}
          options={(Object.keys(RIGHTS_STATUS) as RightsStatus[]).map((id) => ({ id, label: RIGHTS_STATUS[id] }))}
          value={status}
          onChange={setStatus}
        />
      </div>
      <TextAreaField
        label="Qué se hizo"
        hint="Obligatorio para marcarla como respondida."
        maxLength={2000}
        value={resolution}
        onChange={(e) => setResolution(e.target.value)}
      />
      {error && <p role="alert" className="pub-error">{error}</p>}
      <Actions><Button busy={busy} disabled={!dirty} onClick={() => !busy && void save()}>Guardar</Button></Actions>
    </Row>
  );
}

/** Solicitudes sobre datos personales. El servidor solo se las entrega a administración. */
export default function RightsInbox() {
  const [requests, setRequests] = useState<RightsRequest[] | null>(null);
  const [unreadable, setUnreadable] = useState(0);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch(API, { headers: curatorAuthHeaders() });
      if (!res.ok) throw new Error();
      const body = await res.json();
      setRequests(body.requests);
      setUnreadable(body.unreadable);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const sorted = requests && [...requests].sort((a, b) =>
    Number(a.status === 'respondida') - Number(b.status === 'respondida') || a.due_at.localeCompare(b.due_at));

  return (
    <Section hint="Personas que piden ver, corregir o borrar sus datos. Responde en 10 días hábiles o en 15 días, lo que se cumpla primero. La app no envía correos: responde tú desde tu correo.">
      <UnreadableNotice count={unreadable} />
      {failed && <LoadError what="las solicitudes" onRetry={() => void load()} />}
      {!sorted && !failed && <Skeleton />}
      {sorted?.length === 0 && <Empty title="No hay solicitudes" />}
      {sorted && sorted.length > 0 && (
        <List label="Solicitudes de derechos">
          {sorted.map((r) => (
            <RightsItem key={r.folio} request={r} onChange={(next) => setRequests((old) => old?.map((x) => (x.folio === next.folio ? next : x)) ?? null)} />
          ))}
        </List>
      )}
    </Section>
  );
}

/** Hay archivos que este servidor no puede abrir: casi siempre, porque cambió la clave. */
export function UnreadableNotice({ count }: { count: number }) {
  if (!count) return null;
  return (
    <Notice tone="danger" title={count === 1 ? 'Hay 1 registro que no se puede abrir' : `Hay ${count} registros que no se pueden abrir`} live="alert">
      <p>{count === 1 ? 'No se borró.' : 'No se borraron.'} Pide a quien administra el servidor que revise la clave de cifrado (LOPDP_HMAC_KEY).</p>
    </Notice>
  );
}
