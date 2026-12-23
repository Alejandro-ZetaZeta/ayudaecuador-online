import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type PointerEvent } from 'react';
import { Camera, RefreshCw } from 'lucide-react';
import { DONATION_STATUS_LABELS, type DonationLot } from '../types/sitedeck';
import { acknowledgeQr, enqueueQr, QR_QUEUE_KEY, readQrQueue, sendQr, syncQrQueue, type QueuedQrConfirm } from '../lib/qrQueue';
import { Actions, Button, Fields, Notice, Section, TextField } from './ui/admin';

const storageError = 'No pudimos leer o guardar la lista de este equipo. Revisa el espacio disponible y prueba otra vez.';
const loginNotice = 'Entra con tu credencial para enviar las recepciones guardadas. Siguen en este equipo.';

function extractFolio(rawInput: string): string {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/\bDON-EC-\d{8}-[A-F0-9]{4}\b/i);
  if (match) return match[0].toUpperCase();
  return trimmed.toUpperCase();
}

async function hashFileSha256(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default function QrDeliveryScanner({
  defaultFolio = '',
  onConfirmed,
}: {
  defaultFolio?: string;
  onConfirmed?: (lot?: DonationLot) => void;
}) {
  const [folioInput, setFolioInput] = useState(defaultFolio);
  const [receiverName, setReceiverName] = useState('');
  const [receiverNote, setReceiverNote] = useState('');
  const [photoName, setPhotoName] = useState('');
  const [photoSha256, setPhotoSha256] = useState('');
  const [hasStroke, setHasStroke] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [queue, setQueue] = useState<QueuedQrConfirm[]>([]);
  const flushing = useRef(false);
  const [syncing, setSyncing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmedLot, setConfirmedLot] = useState<DonationLot | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    if (defaultFolio) setFolioInput(defaultFolio);
  }, [defaultFolio]);

  const flushQueue = useCallback(async (manual = false) => {
    if (flushing.current || !navigator.onLine) return;
    flushing.current = true;
    setSyncing(true);
    try {
      const result = await syncQrQueue(window.localStorage, manual);
      setQueue(result.queue);
      const rejected = result.queue.find(item => item.error);
      if (rejected) {
        setNotice({ ok: false, text: `${rejected.folio}: ${rejected.error}` });
      } else if (result.queue.some(item => item.needs_login)) {
        setNotice({ ok: false, text: loginNotice });
      } else if (result.queue.length) {
        setNotice({ ok: false, text: 'Quedan recepciones sin enviar. Se intentará otra vez en un momento.' });
      } else if (result.synced) {
        setNotice({
          ok: true,
          text: result.synced === 1 ? 'Se envió la recepción que estaba guardada.'
            : `Se enviaron ${result.synced} recepciones que estaban guardadas.`,
        });
      }
      if (result.synced) onConfirmed?.();
    } catch {
      setNotice({ ok: false, text: storageError });
    } finally {
      flushing.current = false;
      setSyncing(false);
    }
  }, [onConfirmed]);

  useEffect(() => {
    const refresh = (event?: StorageEvent) => {
      if (event?.key && event.key !== QR_QUEUE_KEY) return;
      try {
        const pending = readQrQueue(window.localStorage);
        setQueue(pending);
        const rejected = pending.find(item => item.error);
        if (rejected) setNotice({ ok: false, text: `${rejected.folio}: ${rejected.error}` });
      } catch {
        setNotice({ ok: false, text: storageError });
      }
    };
    refresh();
    // Al volver a entrar con la credencial se envía lo que quedó esperando.
    try {
      if (readQrQueue(window.localStorage).some(item => item.needs_login)) void flushQueue(true);
    } catch { /* refresh ya avisó */ }
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('storage', refresh);
    };
  }, [flushQueue]);

  useEffect(() => {
    if (!isOnline) return;
    const retries = queue.filter(item => !item.error && !item.needs_login).map(item => item.retry_at ?? 0);
    if (!retries.length) return;
    const wait = Math.max(0, Math.min(...retries) - Date.now());
    const timer = window.setTimeout(() => void flushQueue(), Math.min(wait, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [queue, isOnline, flushQueue]);

  // Signature pad helpers
  const getPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const { x, y } = getPoint(e);
    ctx.strokeStyle = '#1b201c';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasStroke(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const exportCompactSignature = (): string | null => {
    if (!hasStroke || !canvasRef.current) return null;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    return dataUrl.length <= 65_000 ? dataUrl : null;
  };

  const handlePhotoPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const digest = await hashFileSha256(file);
      setPhotoName(file.name);
      setPhotoSha256(digest);
    } catch {
      setNotice({ ok: false, text: 'No pudimos leer la foto. Prueba con otra.' });
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const folio = extractFolio(folioInput);
    if (!/^DON-EC-\d{8}-[A-F0-9]{4}$/.test(folio) || receiverName.trim().length < 2) {
      setNotice({ ok: false, text: 'Revisa el folio (empieza por DON-EC-) y escribe el nombre de quien recibe.' });
      return;
    }

    if (queue.some(item => item.folio === folio && !item.error)) {
      setNotice({ ok: false, text: `La recepción de ${folio} ya está guardada en este equipo, sin enviar.` });
      return;
    }
    const idempotencyKey = crypto.randomUUID?.() ?? `qr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const payload = {
      receiver_name: receiverName.trim(),
      receiver_note: receiverNote.trim() || undefined,
      signature_data_url: exportCompactSignature(),
      evidence_photo_sha256: photoSha256 || undefined,
      source_mode: isOnline ? 'online' : 'offline_sync',
      idempotency_key: idempotencyKey,
    };

    const item: QueuedQrConfirm = { folio, idempotency_key: idempotencyKey, payload };
    setSubmitting(true);
    setNotice(null);
    setConfirmedLot(null);
    try {
      const result = isOnline ? await sendQr(item) : null;
      if (result?.ok) {
        setConfirmedLot(result.donation);
        setNotice({
          ok: true,
          text: result.deduplicated
            ? `La recepción de ${folio} ya estaba registrada.`
            : `Recepción de ${folio} registrada.`,
        });
        onConfirmed?.(result.donation);
        if (queue.some(item => item.folio === folio)) setQueue(acknowledgeQr(window.localStorage, folio));
      } else {
        const pending = result ? result.pending : item;
        if (result && result.pending.error) {
          setNotice({ ok: false, text: result.pending.error });
          return;
        }
        setQueue(enqueueQr(window.localStorage, pending));
        setNotice(pending.needs_login
          ? { ok: false, text: loginNotice }
          : { ok: true, text: `La recepción de ${folio} quedó guardada en este equipo y se enviará al volver la conexión.` });
      }
      setReceiverNote('');
      clearSignature();
      setPhotoName('');
      setPhotoSha256('');
    } catch {
      setNotice({ ok: false, text: storageError });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Section hint="Escanea la etiqueta con la cámara del teléfono o escribe su folio. También funciona sin internet. Esto registra que llegó al centro, no el reparto a las familias.">
      {queue.length > 0 && (
        <Notice tone="warn" title={`${queue.length} ${queue.length === 1 ? 'recepción guardada' : 'recepciones guardadas'} en este equipo, sin enviar`}>
          <div><Button variant="quiet" compact icon={RefreshCw} busy={syncing} onClick={() => { if (!syncing) void flushQueue(true); }}>{syncing ? 'Enviando…' : 'Enviar ahora'}</Button></div>
        </Notice>
      )}
      {notice && (
        <Notice tone={notice.ok ? 'success' : 'danger'} title={notice.text} live="status">
          {confirmedLot && <p>{confirmedLot.target_center_name}. Estado: {DONATION_STATUS_LABELS[confirmedLot.status].toLowerCase()}.</p>}
        </Notice>
      )}
      <form onSubmit={handleSubmit} className="adm-section">
        <Fields two>
          <TextField label="Folio o enlace de la etiqueta" required autoCapitalize="characters" value={folioInput} onChange={(e) => setFolioInput(e.target.value)} placeholder="DON-EC-20261222-A1B2" />
          <TextField label="Quién recibe" required value={receiverName} onChange={(e) => setReceiverName(e.target.value)} />
          <div className="adm-wide"><TextField label="Nota (opcional)" value={receiverNote} onChange={(e) => setReceiverNote(e.target.value)} placeholder="Cajas selladas, conteo completo" /></div>
          <div className="adm-wide grid gap-2">
            <p className="pub-label" id="firma">Firma de quien recibe (opcional)</p>
            <canvas
              ref={canvasRef}
              width={420}
              height={130}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="w-full max-w-[34rem] h-[9rem] rounded-lg border-2 border-[var(--pub-control)] bg-white touch-none cursor-crosshair"
              role="img"
              aria-labelledby="firma"
            />
            {hasStroke && <div><button type="button" className="pub-link" onClick={clearSignature}>Borrar la firma</button></div>}
          </div>
          <div className="adm-wide grid gap-2">
            <Actions>
              <label className="pub-btn pub-btn--quiet">
                <Camera size={22} aria-hidden="true" /> {photoSha256 ? 'Cambiar la foto' : 'Agregar foto (opcional)'}
                <input type="file" accept="image/*" capture="environment" onChange={handlePhotoPick} className="pub-sr" />
              </label>
              {photoSha256 && <span className="break-all">{photoName}</span>}
            </Actions>
            <p className="pub-soft">La foto no se sube: guárdala tú. Aquí queda solo su huella digital, que prueba que no la cambiaron.</p>
          </div>
        </Fields>
        <Actions><Button type="submit" busy={submitting}>{submitting ? 'Registrando…' : isOnline ? 'Registrar recepción' : 'Guardar sin conexión'}</Button></Actions>
      </form>
    </Section>
  );
}
