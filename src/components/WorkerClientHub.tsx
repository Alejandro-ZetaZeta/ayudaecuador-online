import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Actions, Button, CopyButton, Empty, Facts, Fields, List, LoadError, More, Notice, OutLink, Page, Row, Section, SelectField, Skeleton, Status,
  TextAreaField, TextField,
} from './ui/admin';
import { curatorAuthHeaders } from '../lib/curatorSession';

interface WorkerMicroTask {
  task_id: string;
  kind: string;
  title: string;
  description: string;
  province: string;
  target_ref: string;
  estimated_minutes: number;
  status: 'disponible' | 'asignada' | 'enviada_revision';
  claimed_by_code: string | null;
  submitted_folio: string | null;
  result_sha256: string | null;
}

interface ChainVerifyResult {
  valid: boolean;
  total_records: number;
  broken_at_folio: string | null;
  head_hash: string;
  checked_at: string;
}

interface ExtractResult {
  title: string;
  excerpt: string;
  blocks: string[];
  word_count: number;
  content_sha256: string;
  redacted_flags: string[];
  detected_needs: string[];
  detected_provinces: string[];
  lnd_block: string;
}

interface ReceiptLookup {
  activity: {
    folio: string;
    chain_index: number;
    volunteer_code: string;
    volunteer_display_name: string;
    worker_kind: string;
    province: string;
    hours: number;
    client_created_at: string;
    synced_at: string;
    receipt_hash: string;
    prev_receipt_hash: string;
    possible_duplicate_of_folio: string | null;
  };
  chain_verified: boolean;
  hmac_verified: boolean;
  attribution_notice: string;
}

const DEVICE_STORAGE_KEY = 'ayudaec_worker_device_id';

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'device-web';
  try {
    const existing = window.localStorage.getItem(DEVICE_STORAGE_KEY);
    if (existing) return existing;
    const generated = `dev-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_STORAGE_KEY, generated);
    return generated;
  } catch {
    return 'dev-local';
  }
}

export default function WorkerClientHub({
  savedVolunteerCode,
  onActivityCreated,
  canWork,
}: {
  savedVolunteerCode: string;
  onActivityCreated: () => void;
  /** Tomar y entregar tareas pide credencial; verlas, no. */
  canWork: boolean;
}) {
  const [workerCode, setWorkerCode] = useState(savedVolunteerCode || '');
  const [deviceKind, setDeviceKind] = useState<'pc_cliente' | 'movil_pwa'>('pc_cliente');
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());

  const [tasks, setTasks] = useState<WorkerMicroTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [tasksError, setTasksError] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [findingText, setFindingText] = useState('');
  const [findingUrl, setFindingUrl] = useState('');
  const [submittingTask, setSubmittingTask] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error' | 'info'; text: string } | null>(null);

  // Chain verification & receipt lookup
  const [chainResult, setChainResult] = useState<ChainVerifyResult | null>(null);
  const [checkingChain, setCheckingChain] = useState(false);
  const [receiptQuery, setReceiptQuery] = useState('');
  const [receiptData, setReceiptData] = useState<ReceiptLookup | null>(null);

  // Pure TS HTML / text extractor
  const [extractUrl, setExtractUrl] = useState('');
  const [extractContent, setExtractContent] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extracted, setExtracted] = useState<ExtractResult | null>(null);

  useEffect(() => {
    if (savedVolunteerCode && !workerCode) {
      setWorkerCode(savedVolunteerCode);
    }
  }, [savedVolunteerCode, workerCode]);

  const loadTasks = useCallback(async () => {
    setLoadingTasks(true);
    setTasksError(false);
    try {
      const res = await fetch('/api/v1/volunteers/worker-tasks');
      if (res.ok) {
        const d = (await res.json()) as { tasks?: WorkerMicroTask[] };
        setTasks(Array.isArray(d.tasks) ? d.tasks : []);
      } else setTasksError(true);
    } catch {
      setTasksError(true);
    } finally {
      setLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const handleClaim = async (taskId: string) => {
    setNotice(null);
    if (workerCode.trim().length < 3) {
      setNotice({
        kind: 'error',
        text: 'Escribe primero tu código de voluntario o un alias.',
      });
      return;
    }
    try {
      const res = await fetch(`/api/v1/volunteers/worker-tasks/${encodeURIComponent(taskId)}/claim`, {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ volunteer_code: workerCode.trim().toUpperCase() }),
      });
      const d = (await res.json()) as { error?: string };
      if (!res.ok) {
        setNotice({ kind: 'error', text: d.error || 'No se pudo reservar la tarea.' });
        return;
      }
      setActiveTaskId(taskId);
      setNotice({
        kind: 'ok',
        text: `Tarea reservada para ${workerCode.trim().toUpperCase()}. Escribe abajo lo que encuentres.`,
      });
      void loadTasks();
    } catch {
      setNotice({ kind: 'error', text: 'Sin conexión para reservar la tarea.' });
    }
  };

  const handleSubmitTask = async (e: FormEvent, taskId: string) => {
    e.preventDefault();
    setNotice(null);
    try {
      setSubmittingTask(true);
      const res = await fetch(`/api/v1/volunteers/worker-tasks/${encodeURIComponent(taskId)}/submit`, {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          volunteer_code: workerCode.trim().toUpperCase(),
          worker_kind: deviceKind,
          worker_device_id: deviceId,
          finding_summary: findingText.trim(),
          evidence_url: findingUrl.trim() || null,
          evidence_sha256: extracted?.content_sha256 || null,
        }),
      });
      const d = (await res.json()) as {
        message?: string;
        error?: string;
        activity?: { folio: string };
      };
      if (!res.ok) {
        setNotice({ kind: 'error', text: d.error || 'No se pudo enviar el hallazgo.' });
        return;
      }
      setFindingText('');
      setFindingUrl('');
      setActiveTaskId(null);
      if (d.activity?.folio) setReceiptQuery(d.activity.folio);
      setNotice({
        kind: 'ok',
        text: d.message || 'Enviado. Una persona del equipo lo revisará.',
      });
      void loadTasks();
      onActivityCreated();
    } catch {
      setNotice({ kind: 'error', text: 'Error de red al enviar el resultado.' });
    } finally {
      setSubmittingTask(false);
    }
  };

  const handleVerifyChain = async () => {
    setCheckingChain(true);
    setNotice(null);
    try {
      const res = await fetch('/api/v1/volunteers/chain/verify');
      if (res.ok) {
        const d = (await res.json()) as ChainVerifyResult;
        setChainResult(d);
      }
    } catch {
      setNotice({ kind: 'error', text: 'No se pudo comprobar el registro. Inténtalo otra vez.' });
    } finally {
      setCheckingChain(false);
    }
  };

  const handleLookupReceipt = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setReceiptData(null);
    const folio = receiptQuery.trim();
    if (!folio) return;
    try {
      const res = await fetch(`/api/v1/volunteers/activities/${encodeURIComponent(folio)}/receipt`);
      const d = (await res.json()) as ReceiptLookup & { error?: string };
      if (!res.ok) {
        setNotice({ kind: 'error', text: d.error || 'Folio no encontrado.' });
        return;
      }
      setReceiptData(d);
    } catch {
      setNotice({ kind: 'error', text: 'No se pudo consultar el recibo. Inténtalo otra vez.' });
    }
  };

  const handleExtract = async (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setExtracted(null);
    setExtracting(true);
    try {
      const res = await fetch('/api/v1/extract/clean', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: extractUrl.trim() || undefined,
          content: extractContent.trim() || undefined,
        }),
      });
      const d = (await res.json()) as { extracted?: ExtractResult; error?: string };
      if (!res.ok || !d.extracted) {
        setNotice({ kind: 'error', text: d.error || 'No se pudo extraer el contenido.' });
        return;
      }
      setExtracted(d.extracted);
    } catch {
      setNotice({ kind: 'error', text: 'No hubo respuesta del servidor. Inténtalo otra vez.' });
    } finally {
      setExtracting(false);
    }
  };

  const statusOf = (task: WorkerMicroTask) =>
    task.status === 'disponible' ? <Status tone="info">Disponible</Status>
      : task.status === 'asignada' ? <Status tone="warn">Reservada por {task.claimed_by_code}</Status>
        : <Status tone="success">Enviada</Status>;

  return (
    <Page>
      <Section hint="Comprueba datos dudosos desde tu computadora o teléfono. Nada se publica sin que una persona del equipo lo revise.">
        {!canWork && <Notice tone="info" title="Para tomar una tarea, entra con tu credencial del equipo"><p>Cualquiera puede ver qué falta comprobar. Si quieres ayudar, inscríbete como voluntario.</p></Notice>}
        {canWork && <Fields two>
          <TextField label="Tu código de voluntario o alias" value={workerCode} onChange={(e) => setWorkerCode(e.target.value)} placeholder="VOL-EC-2026-XXXX" />
          <SelectField label="Trabajas desde" value={deviceKind} onChange={(e) => setDeviceKind(e.target.value as 'pc_cliente' | 'movil_pwa')}>
            <option value="pc_cliente">Computadora</option>
            <option value="movil_pwa">Teléfono</option>
          </SelectField>
        </Fields>}
        {notice && <Notice tone={notice.kind === 'ok' ? 'success' : 'danger'} title={notice.text} live="status" />}
      </Section>

      <Section
        title={tasks.length ? `Tareas (${tasks.length})` : 'Tareas'}
        actions={<Button variant="quiet" compact icon={RefreshCw} busy={loadingTasks} onClick={() => void loadTasks()}>Actualizar</Button>}
      >
        {loadingTasks && tasks.length === 0 && <Skeleton rows={3} />}
        {tasksError && <LoadError what="las tareas" onRetry={() => void loadTasks()} />}
        {!loadingTasks && !tasksError && tasks.length === 0 && <Empty title="No hay tareas por ahora">Aparecen cuando una fuente o un registro necesita comprobarse.</Empty>}
        {tasks.length > 0 && (
          <List label="Tareas">
            {tasks.map((task) => (
              <li key={task.task_id} className="adm-row">
                <div className="adm-row__head">
                  <span className="adm-row__text">
                    <span className="adm-row__title">{task.title}</span>
                    <span className="adm-row__meta">{task.province}. Unos {task.estimated_minutes} minutos</span>
                    <span>{task.description}</span>
                  </span>
                  <span className="adm-row__aside">{statusOf(task)}</span>
                </div>
                {activeTaskId === task.task_id ? (
                  <form onSubmit={(e) => void handleSubmitTask(e, task.task_id)} className="adm-row__detail">
                    <TextAreaField label="Qué encontraste" required value={findingText} onChange={(e) => setFindingText(e.target.value)} placeholder="La web del municipio confirma que atienden de 08:00 a 17:00" />
                    <TextField label="Enlace que lo prueba (opcional)" hint={extracted ? 'También se envía la huella del texto que limpiaste abajo.' : undefined} type="url" value={findingUrl} onChange={(e) => setFindingUrl(e.target.value)} placeholder="https://" />
                    <Actions>
                      <Button type="submit" compact busy={submittingTask}>{submittingTask ? 'Enviando…' : 'Enviar a revisión'}</Button>
                      <Button variant="quiet" compact onClick={() => setActiveTaskId(null)}>Cerrar</Button>
                    </Actions>
                  </form>
                ) : canWork && task.status !== 'enviada_revision' && (
                  <div className="adm-actions pb-4">
                    <Button variant="quiet" compact onClick={() => void handleClaim(task.task_id)}>{task.status === 'asignada' ? 'Completar' : 'Tomar tarea'}</Button>
                  </div>
                )}
              </li>
            ))}
          </List>
        )}
      </Section>

      <div>
        <More summary="Comprobar quién hizo un trabajo">
          <p>Cada actividad recibe un recibo firmado con su autor y su hora, para que nadie se la adjudique después.</p>
          <form onSubmit={(e) => void handleLookupReceipt(e)} className="adm-bar">
            <TextField label="Folio de la actividad" value={receiptQuery} onChange={(e) => setReceiptQuery(e.target.value)} placeholder="ACT-EC-2026-XXXX" />
            <Button type="submit" variant="quiet">Comprobar</Button>
          </form>
          {receiptData && (
            <>
              <p><strong>{receiptData.attribution_notice}</strong></p>
              <Facts items={[
                ['Registro', receiptData.chain_verified ? 'Sin alteraciones' : 'Alterado'],
                ['Firma', receiptData.hmac_verified ? 'Válida' : 'No válida'],
                ['Equipo', receiptData.activity.worker_kind],
                ['Huella', <span className="break-all">{receiptData.activity.receipt_hash}</span>],
              ]} />
            </>
          )}
          <Actions><Button variant="quiet" compact busy={checkingChain} onClick={() => void handleVerifyChain()}>{checkingChain ? 'Comprobando…' : 'Comprobar todos los recibos'}</Button></Actions>
          {chainResult && (
            <Notice
              tone={chainResult.valid ? 'success' : 'danger'}
              title={chainResult.valid ? `Los ${chainResult.total_records} recibos están intactos` : `El recibo ${chainResult.broken_at_folio} fue alterado`}
            >
              <p className="break-all">Última huella: {chainResult.head_hash}</p>
            </Notice>
          )}
          <p className="pub-soft">Identificador de este equipo: {deviceId}</p>
        </More>
        <More summary="Limpiar un comunicado o una página">
          <p>Saca el texto útil, tapa teléfonos, cédulas y cuentas, y lo deja listo en formato .lnd.</p>
          <form onSubmit={(e) => void handleExtract(e)} className="adm-section">
            <Fields>
              <TextField label="Dirección de la página" type="url" value={extractUrl} onChange={(e) => setExtractUrl(e.target.value)} placeholder="https://" />
              <TextAreaField label="O pega el texto" value={extractContent} onChange={(e) => setExtractContent(e.target.value)} />
            </Fields>
            <Actions><Button type="submit" variant="quiet" busy={extracting}>{extracting ? 'Limpiando…' : 'Limpiar'}</Button></Actions>
          </form>
          {extracted && (
            <>
              <Facts items={[
                ['Título', extracted.title],
                ['Palabras', String(extracted.word_count)],
                ['Necesidades', extracted.detected_needs.join(', ') || 'Ninguna'],
                ['Provincias', extracted.detected_provinces.join(', ') || 'Por confirmar'],
                ['Datos tapados', extracted.redacted_flags.join(', ')],
                ['Huella', <span className="break-all">{extracted.content_sha256}</span>],
              ]} />
              <pre className="max-h-64 overflow-auto rounded-lg bg-[var(--pub-sunken)] p-4">{extracted.lnd_block}</pre>
              <div><CopyButton value={extracted.lnd_block}>Copiar .lnd</CopyButton></div>
            </>
          )}
        </More>
        <More summary="Descargar datos abiertos">
          <ul className="grid gap-2">
            <li><OutLink href="/api/v1/public/centers.csv">Centros verificados (CSV)</OutLink></li>
            <li><OutLink href="/api/v1/public/activities.csv">Actividades de voluntarios (CSV)</OutLink></li>
            <li><OutLink href="/api/v1/public/alerts.json">Alertas y urgencias (JSON Feed)</OutLink></li>
            <li><OutLink href="/api/v1/public/feeds-manifest.json">Lista de cambios (JSON)</OutLink></li>
          </ul>
          <p className="pub-soft">Sin datos personales. Sirven en Excel, QGIS, FreshRSS, n8n, ntfy y Gotify.</p>
        </More>
      </div>
    </Page>
  );
}
