import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileText,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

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
}: {
  savedVolunteerCode: string;
  onActivityCreated: () => void;
}) {
  const [workerCode, setWorkerCode] = useState(savedVolunteerCode || '');
  const [deviceKind, setDeviceKind] = useState<'pc_cliente' | 'movil_pwa'>('pc_cliente');
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());

  const [tasks, setTasks] = useState<WorkerMicroTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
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
  const [copiedLnd, setCopiedLnd] = useState(false);

  useEffect(() => {
    if (savedVolunteerCode && !workerCode) {
      setWorkerCode(savedVolunteerCode);
    }
  }, [savedVolunteerCode, workerCode]);

  const loadTasks = useCallback(async () => {
    setLoadingTasks(true);
    try {
      const res = await fetch('/api/v1/volunteers/worker-tasks');
      if (res.ok) {
        const d = (await res.json()) as { tasks?: WorkerMicroTask[] };
        setTasks(Array.isArray(d.tasks) ? d.tasks : []);
      }
    } catch {
      // Handle offline gracefully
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
        text: 'Escribe tu código de voluntario (ej. VOL-EC-2026-XXXX) o alias antes de reservar una tarea.',
      });
      return;
    }
    try {
      const res = await fetch(`/api/v1/volunteers/worker-tasks/${encodeURIComponent(taskId)}/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
        text: `Tarea ${taskId} reservada a nombre de ${workerCode.trim().toUpperCase()}.`,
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
        headers: { 'Content-Type': 'application/json' },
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
        text: d.message || 'Tarea enviada a revisión humana con recibo firmado.',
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
      setNotice({ kind: 'error', text: 'No se pudo verificar la cadena en este momento.' });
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
      setNotice({ kind: 'error', text: 'Error al consultar el certificado de autoría.' });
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
      setNotice({ kind: 'error', text: 'Error de conexión con el extractor local.' });
    } finally {
      setExtracting(false);
    }
  };

  const handleCopyLnd = async () => {
    if (!extracted) return;
    await navigator.clipboard.writeText(extracted.lnd_block);
    setCopiedLnd(true);
    window.setTimeout(() => setCopiedLnd(false), 1600);
  };

  return (
    <div className="space-y-8">
      {/* Worker Identity + Chain Verification Strip */}
      <div className="surface-panel p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-medium text-[var(--accent-ink)]">
              Aporte de PC o app móvil · Autoría sellada SHA-256 + HMAC
            </p>
            <h3 className="text-lg font-bold text-[var(--ink-primary)]">
              Cliente voluntario y registro antifraude de autoría
            </h3>
            <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
              Cada tarea o reporte enviado desde tu equipo recibe un sello encadenado con marca de tiempo original, tipo de dispositivo y detección de duplicados. Así nadie puede adjudicarse después el trabajo de otro voluntario.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleVerifyChain()}
            disabled={checkingChain}
            className="nb-btn px-4 py-2.5 text-xs inline-flex items-center gap-2 shrink-0 cursor-pointer min-h-[42px]"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            {checkingChain ? 'Verificando...' : 'Verificar cadena de autoría'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-hairline)]">
          <label className="block space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
            <span>Tu código o alias</span>
            <input
              type="text"
              value={workerCode}
              onChange={(e) => setWorkerCode(e.target.value)}
              placeholder="VOL-EC-2026-XXXX"
              className="nb-input w-full px-3 py-2 text-sm font-mono min-h-[42px]"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
            <span>Tipo de equipo</span>
            <select
              value={deviceKind}
              onChange={(e) => setDeviceKind(e.target.value as 'pc_cliente' | 'movil_pwa')}
              className="nb-input w-full px-3 py-2 text-sm min-h-[42px]"
            >
              <option value="pc_cliente">Computador voluntario (web / CLI)</option>
              <option value="movil_pwa">Teléfono / app móvil PWA</option>
            </select>
          </label>
          <div className="space-y-1 text-xs">
            <span className="block font-medium text-[var(--ink-secondary)]">Identificador local del dispositivo</span>
            <p className="font-mono text-xs text-[var(--ink-muted)] py-2.5 px-3 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
              {deviceId}
            </p>
          </div>
        </div>

        {chainResult && (
          <div className="surface-tinted p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="font-semibold">
                {chainResult.valid
                  ? `Cadena íntegra · ${chainResult.total_records} recibos verificados`
                  : `Alteración detectada en el folio ${chainResult.broken_at_folio}`}
              </p>
              <p className="font-mono text-[11px] opacity-85 break-all">
                Cabeza SHA-256: {chainResult.head_hash}
              </p>
            </div>
            <span className="text-[11px] whitespace-nowrap shrink-0">
              {new Date(chainResult.checked_at).toLocaleTimeString('es-EC')}
            </span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-lg border px-4 py-3 text-xs ${
              notice.kind === 'ok'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200'
            }`}
          >
            {notice.text}
          </div>
        )}
      </div>

      {/* Real Micro-Tasks Queue from Quarantined Sources */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-base font-bold text-[var(--ink-primary)] flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[var(--accent-ink)]" aria-hidden="true" />
              Cola de tareas reales para verificación ({tasks.length})
            </h4>
            <p className="text-xs text-[var(--ink-muted)]">
              Generadas directamente desde fuentes en cuarentena y posibles duplicados. Nunca publican sin revisión humana.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadTasks()}
            className="nb-btn px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingTasks ? 'animate-spin' : ''}`} aria-hidden="true" />
            Actualizar cola
          </button>
        </div>

        <ul className="divide-y divide-[var(--border-hairline)] surface-panel px-5">
          {tasks.map((task) => {
            const isOpen = activeTaskId === task.task_id;
            return (
              <li key={task.task_id} className="py-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-[11px] font-mono text-[var(--ink-muted)]">
                      {task.task_id} · {task.province} · ~{task.estimated_minutes} min ·{' '}
                      {task.status === 'disponible'
                        ? 'Disponible'
                        : task.status === 'asignada'
                          ? `Reservada por ${task.claimed_by_code}`
                          : `Enviada (${task.submitted_folio})`}
                    </p>
                    <h5 className="text-sm font-semibold text-[var(--ink-primary)]">{task.title}</h5>
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{task.description}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {task.status !== 'enviada_revision' ? (
                      <button
                        type="button"
                        onClick={() =>
                          isOpen ? setActiveTaskId(null) : void handleClaim(task.task_id)
                        }
                        className="nb-btn nb-btn-soft px-3.5 py-2 text-xs cursor-pointer whitespace-nowrap min-h-[40px]"
                      >
                        {isOpen ? 'Cerrar' : task.status === 'asignada' ? 'Completar' : 'Tomar tarea'}
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-[var(--accent-ink)] inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Con recibo
                      </span>
                    )}
                  </div>
                </div>

                {isOpen && (
                  <form
                    onSubmit={(e) => void handleSubmitTask(e, task.task_id)}
                    className="pt-3 border-t border-[var(--border-hairline)] space-y-3"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <label className="block space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                        <span>Resultado de tu verificación *</span>
                        <textarea
                          required
                          rows={2}
                          value={findingText}
                          onChange={(e) => setFindingText(e.target.value)}
                          placeholder="Ej. Confirmé en la web del GAD que el horario sigue activo de 08h00 a 17h00..."
                          className="nb-input w-full px-3 py-2 text-xs font-normal"
                        />
                      </label>
                      <label className="block space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                        <span>URL HTTPS de respaldo (opcional)</span>
                        <input
                          type="url"
                          value={findingUrl}
                          onChange={(e) => setFindingUrl(e.target.value)}
                          placeholder="https://..."
                          className="nb-input w-full px-3 py-2 text-xs font-normal"
                        />
                        {extracted && (
                          <span className="block text-[11px] font-mono text-[var(--accent-ink)]">
                            Adjuntará SHA-256 extraído: {extracted.content_sha256.slice(0, 14)}…
                          </span>
                        )}
                      </label>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={submittingTask}
                        className="nb-btn nb-btn-primary px-4 py-2 text-xs cursor-pointer min-h-[40px]"
                      >
                        {submittingTask ? 'Sellando recibo...' : 'Enviar con recibo firmado'}
                      </button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Fast Zero-Browser Extractor (webxtract-inspired) + Receipt Verifier */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={(e) => void handleExtract(e)} className="surface-panel p-5 space-y-4">
          <div className="space-y-1">
            <h4 className="text-base font-bold text-[var(--ink-primary)] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[var(--accent-ink)]" aria-hidden="true" />
              Extractor rápido sin navegador
            </h4>
            <p className="text-xs text-[var(--ink-muted)]">
              Convierte una URL HTTPS pública o texto/HTML crudo en datos limpios, redacta teléfonos/cédulas/cuentas y genera su huella SHA-256 + bloque <code className="font-mono">.lnd</code>.
            </p>
          </div>
          <label className="block space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
            <span>URL HTTPS pública (opcional)</span>
            <input
              type="url"
              value={extractUrl}
              onChange={(e) => setExtractUrl(e.target.value)}
              placeholder="https://www.gestionderiesgos.gob.ec/..."
              className="nb-input w-full px-3 py-2 text-xs font-normal"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
            <span>O pega HTML / aviso de texto</span>
            <textarea
              rows={4}
              value={extractContent}
              onChange={(e) => setExtractContent(e.target.value)}
              placeholder="Pega aquí un comunicado, afiche transcrito o HTML..."
              className="nb-input w-full px-3 py-2 text-xs font-normal"
            />
          </label>
          <button
            type="submit"
            disabled={extracting}
            className="nb-btn nb-btn-primary px-4 py-2 text-xs cursor-pointer min-h-[40px]"
          >
            {extracting ? 'Extrayendo...' : 'Extraer y redactar PII'}
          </button>

          {extracted && (
            <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2 text-xs">
              <p className="font-semibold text-[var(--ink-primary)]">{extracted.title}</p>
              <p className="text-[var(--ink-muted)] font-mono text-[11px] break-all">
                SHA-256: {extracted.content_sha256} · {extracted.word_count} palabras
              </p>
              <p className="text-[var(--ink-secondary)]">
                Necesidades: {extracted.detected_needs.join(', ') || 'ninguna'} · Provincias:{' '}
                {extracted.detected_provinces.join(', ') || 'por confirmar'}
              </p>
              {extracted.redacted_flags.length > 0 && (
                <p className="text-amber-700 dark:text-amber-400">
                  Datos protegidos automáticamente: {extracted.redacted_flags.join(', ')}
                </p>
              )}
              <div className="flex items-center justify-between pt-1">
                <span className="font-medium text-[var(--ink-secondary)]">Bloque .lnd listo</span>
                <button
                  type="button"
                  onClick={() => void handleCopyLnd()}
                  className="text-xs font-semibold text-[var(--accent-ink)] inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedLnd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLnd ? 'Copiado' : 'Copiar .lnd'}
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[11px] font-mono overflow-x-auto max-h-44">
                {extracted.lnd_block}
              </pre>
            </div>
          )}
        </form>

        <div className="space-y-6">
          {/* Receipt Verifier */}
          <form onSubmit={(e) => void handleLookupReceipt(e)} className="surface-panel p-5 space-y-4">
            <div className="space-y-1">
              <h4 className="text-base font-bold text-[var(--ink-primary)]">
                Consultar certificado de autoría
              </h4>
              <p className="text-xs text-[var(--ink-muted)]">
                Ingresa un folio <code className="font-mono">ACT-EC-2026-XXXX</code> para comprobar firma HMAC, posición en cadena y autor original.
              </p>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={receiptQuery}
                onChange={(e) => setReceiptQuery(e.target.value)}
                placeholder="ACT-EC-2026-XXXX"
                className="nb-input flex-1 px-3 py-2 text-xs font-mono min-h-[40px]"
              />
              <button
                type="submit"
                className="nb-btn px-4 py-2 text-xs cursor-pointer whitespace-nowrap min-h-[40px]"
              >
                Comprobar
              </button>
            </div>
            {receiptData && (
              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-1.5 text-xs">
                <p className="font-semibold text-[var(--ink-primary)]">
                  {receiptData.attribution_notice}
                </p>
                <p className="text-[var(--ink-muted)]">
                  Cadena: {receiptData.chain_verified ? 'Íntegra' : 'Alterada'} · Firma HMAC:{' '}
                  {receiptData.hmac_verified ? 'Válida' : 'Inválida'} · Equipo:{' '}
                  {receiptData.activity.worker_kind}
                </p>
                <p className="font-mono text-[11px] text-[var(--ink-muted)] break-all">
                  Hash: {receiptData.activity.receipt_hash}
                </p>
              </div>
            )}
          </form>

          {/* Flat-file feeds downloads (flat-file-feeds + vigilant) */}
          <div className="surface-panel p-5 space-y-3">
            <div className="space-y-1">
              <h4 className="text-base font-bold text-[var(--ink-primary)]">
                Feeds planos para apps móviles y monitores
              </h4>
              <p className="text-xs text-[var(--ink-muted)]">
                Descargas abiertas sin PII compatibles con Excel, QGIS, Vigilant, ntfy.sh, Gotify, FreshRSS y n8n.
              </p>
            </div>
            <ul className="divide-y divide-[var(--border-hairline)] text-xs">
              {[
                { label: 'Centros verificados (CSV RFC 4180)', href: '/api/v1/public/centers.csv' },
                { label: 'Bitácora firmada de autoría (CSV)', href: '/api/v1/public/activities.csv' },
                { label: 'Alertas y urgencias (JSON Feed 1.1)', href: '/api/v1/public/alerts.json' },
                { label: 'Manifiesto de cambios SHA-256 (JSON)', href: '/api/v1/public/feeds-manifest.json' },
              ].map((item) => (
                <li key={item.href} className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--ink-secondary)]">{item.label}</span>
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-[var(--accent-ink)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Abrir
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
