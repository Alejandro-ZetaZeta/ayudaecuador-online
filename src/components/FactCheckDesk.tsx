import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleCheck, Upload, TriangleAlert } from 'lucide-react';
import {
  Actions, Button, Check, Choices, Empty, Facts, FieldError, Fields, List, LoadError, More, Notice, OutLink,
  Page, Row, Section, SelectField, Skeleton, Status, TextAreaField, TextField, Toolbar, type Tone,
} from './ui/admin';
import type { TacticalRoleId } from '../data/tacticalCatalog';
import {
  ECUADOR_PROVINCES,
  EMERGENCY_ALERT_LABELS,
  EMERGENCY_CATEGORIES,
  EMERGENCY_CATEGORY_LABELS,
  EMERGENCY_STATUS_LABELS,
  FACT_CHECK_VERDICT_LABELS,
  NEED_CATEGORIES,
  type EmergencyAlertLevel,
  type EmergencyStatus,
  type EmergencyTypeId,
  type FactCheckAiAnalysis,
  type FactCheckItem,
  type FactCheckMediaKind,
  type FactCheckVerdict,
  type NeedCategory,
  type RegisteredEmergency,
} from '../types/sitedeck';
import { curatorAuthHeaders } from '../lib/curatorSession';
import { staleNotice } from '../lib/situation';
import LegalLine from '../public/LegalLine';
import ConsentCheck from './ui/ConsentCheck';

interface FactCheckDeskProps {
  activeRole: TacticalRoleId;
  onSelectRole: (role: TacticalRoleId) => void;
  onEmergenciesChanged?: () => void;
}

const PLATFORMS = [
  'X / Twitter',
  'Facebook',
  'TikTok',
  'Instagram',
  'WhatsApp / Telegram',
  'YouTube',
  'Portal web / medio',
  'Documento / captura directa',
];

function verdictTone(verdict: FactCheckVerdict): Tone {
  if (verdict === 'verificado_real') return 'success';
  if (verdict === 'falso_manipulado') return 'danger';
  if (verdict === 'en_revision' || verdict === 'fuera_de_contexto' || verdict === 'parcialmente_cierto') return 'warn';
  return 'neutral';
}

function emergencyStatusTone(status: EmergencyStatus): Tone {
  if (status === 'activa_verificada') return 'success';
  if (status === 'en_monitoreo' || status === 'pendiente_validacion') return 'warn';
  if (status === 'rechazada') return 'danger';
  return 'neutral';
}

/** Primero lo que espera una decisión, luego lo activo. */
const EMERGENCY_ORDER: EmergencyStatus[] = ['pendiente_validacion', 'activa_verificada', 'en_monitoreo', 'cerrada', 'rechazada'];

async function stripExifToJpegDataUrl(file: File): Promise<{ dataUrl: string; name: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1400;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.86), name: file.name });
      };
      img.onerror = () => reject(new Error('Archivo de imagen inválido.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

async function readDocumentDataUrl(file: File): Promise<{ dataUrl: string; name: string }> {
  return new Promise((resolve, reject) => {
    if (file.size > 2.8 * 1024 * 1024) {
      reject(new Error('El documento supera el límite de 2.8 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve({ dataUrl: String(reader.result), name: file.name });
    reader.onerror = () => reject(new Error('No se pudo leer el documento.'));
    reader.readAsDataURL(file);
  });
}

export default function FactCheckDesk({
  activeRole,
  onSelectRole,
  onEmergenciesChanged,
}: FactCheckDeskProps) {
  const isEditor = activeRole === 'official_media' || activeRole === 'super_admin';
  const [tab, setTab] = useState<'factcheck' | 'emergencies'>('factcheck');

  // Data
  const [factChecks, setFactChecks] = useState<FactCheckItem[]>([]);
  const [emergencies, setEmergencies] = useState<RegisteredEmergency[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [adding, setAdding] = useState(false);

  // Filters
  const [fcQuery, setFcQuery] = useState('');
  const [fcVerdictFilter, setFcVerdictFilter] = useState('');

  // Fact-check submission state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mediaKind, setMediaKind] = useState<FactCheckMediaKind>('url');
  const [headline, setHeadline] = useState('');
  const [claimSummary, setClaimSummary] = useState('');
  const [platform, setPlatform] = useState(PLATFORMS[0]);
  const [sourceUrl, setSourceUrl] = useState('');
  const [fcProvince, setFcProvince] = useState('Nacional');
  const [fcEmergencyId, setFcEmergencyId] = useState('');
  const [verdict, setVerdict] = useState<FactCheckVerdict>('en_revision');
  const [explanation, setExplanation] = useState('');
  const [refLabel, setRefLabel] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [consent, setConsent] = useState(false);
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<FactCheckAiAnalysis | null>(null);
  const [fcError, setFcError] = useState<string | null>(null);
  const [fcSuccess, setFcSuccess] = useState<string | null>(null);
  const [fcSubmitting, setFcSubmitting] = useState(false);

  // Inline reviewer modal/row state
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewVerdict, setReviewVerdict] = useState<FactCheckVerdict>('falso_manipulado');
  const [reviewExplanation, setReviewExplanation] = useState('');
  const [reviewRefUrl, setReviewRefUrl] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Emergency registry state
  const [emTitle, setEmTitle] = useState('');
  const [emCategory, setEmCategory] = useState<EmergencyTypeId>('inundaciones');
  const [emAlert, setEmAlert] = useState<EmergencyAlertLevel>('naranja');
  const [emProvinces, setEmProvinces] = useState<string[]>([]);
  const [emCantons, setEmCantons] = useState('');
  const [emOrg, setEmOrg] = useState('');
  const [emSourceLabel, setEmSourceLabel] = useState('');
  const [emSourceUrl, setEmSourceUrl] = useState('');
  const [emDate, setEmDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [emSummary, setEmSummary] = useState('');
  const [emNeeds, setEmNeeds] = useState<NeedCategory[]>([]);
  const [emValidateNow, setEmValidateNow] = useState(true);
  const [emError, setEmError] = useState<string | null>(null);
  const [emSuccess, setEmSuccess] = useState<string | null>(null);
  const [emSubmitting, setEmSubmitting] = useState(false);
  const [emActionBusy, setEmActionBusy] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const fcParams = new URLSearchParams();
      if (fcVerdictFilter) fcParams.set('verdict', fcVerdictFilter);
      if (fcQuery.trim()) fcParams.set('q', fcQuery.trim());

      const [fcRes, emRes] = await Promise.all([
        fetch(`/api/v1/factcheck?${fcParams.toString()}`),
        fetch('/api/v1/emergencies'),
      ]);
      const fcJson = await fcRes.json();
      const emJson = await emRes.json();
      if (fcRes.ok && Array.isArray(fcJson.items)) setFactChecks(fcJson.items);
      if (emRes.ok && Array.isArray(emJson.emergencies)) setEmergencies(emJson.emergencies);
      setLoadFailed(!fcRes.ok || !emRes.ok);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [fcQuery, fcVerdictFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFcError(null);
    try {
      if (file.type.startsWith('image/')) {
        const processed = await stripExifToJpegDataUrl(file);
        setAttachmentDataUrl(processed.dataUrl);
        setAttachmentName(processed.name);
        setMediaKind('imagen');
      } else if (file.type === 'application/pdf' || file.type === 'text/plain') {
        const processed = await readDocumentDataUrl(file);
        setAttachmentDataUrl(processed.dataUrl);
        setAttachmentName(processed.name);
        setMediaKind('documento');
      } else {
        setFcError('Solo se permiten imágenes (JPG/PNG/WebP) o documentos (PDF/TXT).');
      }
    } catch (err) {
      setFcError(err instanceof Error ? err.message : 'No se pudo cargar el archivo.');
    }
  };

  const handleAnalyzeWithAi = async () => {
    setAiLoading(true);
    setFcError(null);
    try {
      const res = await fetch('/api/v1/factcheck/analyze', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          headline,
          claim_summary: claimSummary,
          source_url: sourceUrl,
          platform,
          attachment_data_url: attachmentDataUrl || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFcError(json.error || 'No se pudo ejecutar el asistente de revisión.');
        return;
      }
      setAiAnalysis(json.analysis as FactCheckAiAnalysis);
      if (isEditor && json.analysis?.recommended_verdict) {
        setVerdict(json.analysis.recommended_verdict);
      }
    } catch {
      setFcError('Error de conexión con el asistente de revisión.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmitFactCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fcSubmitting) return;
    setFcError(null);
    setFcSuccess(null);
    setFcSubmitting(true);
    try {
      const res = await fetch('/api/v1/factcheck', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          headline,
          claim_summary: claimSummary,
          media_kind: mediaKind,
          platform,
          source_url: sourceUrl,
          file_name: attachmentName,
          attachment_data_url: attachmentDataUrl || undefined,
          province: fcProvince,
          emergency_id: fcEmergencyId || undefined,
          verdict: isEditor ? verdict : 'en_revision',
          explanation,
          reference_source_label: refLabel,
          reference_source_url: refUrl,
          submitted_by_name: authorName || (isEditor ? 'Redacción verificada' : 'Reporte ciudadano'),
          ai_analysis: aiAnalysis,
          ...(isEditor ? {} : { lopdp_consent_accepted: consent }),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFcError(json.error || 'No se pudo guardar la verificación.');
        return;
      }
      setFcSuccess(json.message);
      setAdding(false);
      setHeadline('');
      setClaimSummary('');
      setSourceUrl('');
      setExplanation('');
      setRefLabel('');
      setRefUrl('');
      setAttachmentDataUrl(null);
      setAttachmentName(null);
      setAiAnalysis(null);
      setConsent(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadAll();
    } catch {
      setFcError('Error de red al enviar la verificación.');
    } finally {
      setFcSubmitting(false);
    }
  };

  const handleSaveReview = async (id: string) => {
    setReviewBusy(true);
    setFcError(null);
    try {
      const res = await fetch(`/api/v1/factcheck/${encodeURIComponent(id)}/review`, {
        method: 'PATCH',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          verdict: reviewVerdict,
          explanation: reviewExplanation,
          reference_source_url: reviewRefUrl,
          reference_source_label: 'Fuente de contraste',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFcError(json.error || 'No se pudo publicar el veredicto.');
        return;
      }
      setReviewingId(null);
      setReviewExplanation('');
      setReviewRefUrl('');
      await loadAll();
    } finally {
      setReviewBusy(false);
    }
  };

  const toggleEmProvince = (prov: string) => {
    setEmProvinces((prev) =>
      prev.includes(prov) ? prev.filter((p) => p !== prov) : [...prev, prov]
    );
  };

  const toggleEmNeed = (cat: NeedCategory) => {
    setEmNeeds((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleCreateEmergency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emSubmitting) return;
    setEmError(null);
    setEmSuccess(null);
    setEmSubmitting(true);
    try {
      const res = await fetch('/api/v1/emergencies', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: emTitle,
          category: emCategory,
          alert_level: emAlert,
          provinces: emProvinces,
          cantons: emCantons,
          issuing_org: emOrg,
          source_label: emSourceLabel || emOrg,
          source_url: emSourceUrl,
          event_date: emDate,
          summary: emSummary,
          recommended_categories: emNeeds,
          validate_now: isEditor && emValidateNow,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setEmError(json.error || 'No se pudo registrar la emergencia.');
        return;
      }
      setEmSuccess(json.message);
      setAdding(false);
      setEmTitle('');
      setEmCantons('');
      setEmOrg('');
      setEmSourceLabel('');
      setEmSourceUrl('');
      setEmSummary('');
      setEmProvinces([]);
      setEmNeeds([]);
      await loadAll();
      onEmergenciesChanged?.();
    } catch {
      setEmError('Error de conexión al registrar la emergencia.');
    } finally {
      setEmSubmitting(false);
    }
  };

  const handleChangeEmergencyStatus = async (id: string, status: EmergencyStatus, reconfirm = false) => {
    setEmActionBusy(id);
    setEmError(null);
    try {
      const res = await fetch(`/api/v1/emergencies/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          status,
          note: reconfirm
            ? 'Se confirmó que sigue vigente.'
            : `Actualizado a ${EMERGENCY_STATUS_LABELS[status]} desde mesa editorial.`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setEmError(json.error || 'No se pudo actualizar el estado.');
        return;
      }
      await loadAll();
      onEmergenciesChanged?.();
    } finally {
      setEmActionBusy(null);
    }
  };

  const activeEmergenciesCount = useMemo(
    () => emergencies.filter((e) => e.status === 'activa_verificada' || e.status === 'en_monitoreo').length,
    [emergencies]
  );

  const verdictOptions = (Object.keys(FACT_CHECK_VERDICT_LABELS) as FactCheckVerdict[]).map((v) => (
    <option key={v} value={v}>{FACT_CHECK_VERDICT_LABELS[v]}</option>
  ));
  const pendingFirst = [...factChecks].sort((a, b) => Number(b.verdict === 'en_revision') - Number(a.verdict === 'en_revision'));
  const emergenciesFirst = [...emergencies].sort((a, b) => EMERGENCY_ORDER.indexOf(a.status) - EMERGENCY_ORDER.indexOf(b.status));

  return (
    <Page>
      <Choices
        label="Verificación"
        value={tab}
        onChange={(id) => { setTab(id); setAdding(false); }}
        options={[
          { id: 'factcheck', label: `Publicaciones dudosas (${factChecks.length})` },
          { id: 'emergencies', label: `Emergencias activas (${activeEmergenciesCount})` },
        ]}
      />

      {tab === 'factcheck' && !adding && (
        <Section
          title="Publicaciones revisadas"
          hint={isEditor ? 'Abre una para ver la evidencia y publicar tu veredicto.' : 'Mira si ya revisamos lo que te llegó antes de compartirlo.'}
          actions={<Button onClick={() => { setAdding(true); setFcSuccess(null); }}>{isEditor ? 'Agregar verificación' : 'Enviar algo dudoso'}</Button>}
        >
          {fcSuccess && <Notice tone="success" icon={CircleCheck} title={fcSuccess} live="status" />}
          <Toolbar>
            <TextField label="Buscar" type="search" value={fcQuery} onChange={(e) => setFcQuery(e.target.value)} />
            <SelectField label="Veredicto" value={fcVerdictFilter} onChange={(e) => setFcVerdictFilter(e.target.value)}>
              <option value="">Todos</option>
              {verdictOptions}
            </SelectField>
          </Toolbar>
          {loadFailed ? (
            <LoadError what="las verificaciones" onRetry={loadAll} />
          ) : loading && factChecks.length === 0 ? (
            <Skeleton />
          ) : factChecks.length === 0 ? (
            <Empty title={fcQuery || fcVerdictFilter ? 'Nada coincide con tu búsqueda' : 'Aún no hay verificaciones'}>
              Envía un enlace, una foto, un documento o un texto para que alguien del equipo lo compruebe.
            </Empty>
          ) : (
            <List label="Verificaciones">
              {pendingFirst.map((item) => (
                <Row
                  key={item.id}
                  title={item.headline}
                  meta={`${item.platform}, ${item.province}. ${(item.published_at ?? item.created_at).slice(0, 10)}`}
                  aside={<Status tone={verdictTone(item.verdict)}>{FACT_CHECK_VERDICT_LABELS[item.verdict]}</Status>}
                >
                  <p>{item.claim_summary}</p>
                  {item.explanation && <p><strong>Conclusión:</strong> {item.explanation}</p>}
                  {item.duplicate_of_folio && (
                    <Status tone="warn">Este archivo ya circuló antes: {item.duplicate_of_folio}</Status>
                  )}
                  {item.image_preview_data_url && (
                    <img src={item.image_preview_data_url} alt={item.headline} style={{ maxWidth: '100%', maxHeight: '18rem', objectFit: 'contain', borderRadius: 'var(--pub-r-control)' }} />
                  )}
                  <Actions>
                    {item.source_url && <OutLink href={item.source_url} about={item.headline}>Ver publicación</OutLink>}
                    {item.reference_sources.map((src, i) => (
                      <OutLink key={`${item.id}-src-${i}`} href={src.url}>Fuente: {src.label}</OutLink>
                    ))}
                  </Actions>
                  <p className="pub-hint">Folio {item.folio}. Huella del contenido: <code>{item.content_sha256.slice(0, 16)}</code></p>

                  {isEditor && reviewingId !== item.id && (
                    <div>
                      <Button
                        variant={item.verdict === 'en_revision' ? 'primary' : 'quiet'}
                        onClick={() => {
                          setReviewingId(item.id);
                          setReviewVerdict(item.verdict === 'en_revision' ? 'falso_manipulado' : item.verdict);
                          setReviewExplanation(item.explanation || '');
                        }}
                      >
                        {item.verdict === 'en_revision' ? 'Dar veredicto' : 'Cambiar veredicto'}
                      </Button>
                    </div>
                  )}
                  {isEditor && reviewingId === item.id && (
                    <Fields>
                      <SelectField label="Veredicto" value={reviewVerdict} onChange={(e) => setReviewVerdict(e.target.value as FactCheckVerdict)}>
                        {verdictOptions}
                      </SelectField>
                      <TextAreaField label="Cómo lo comprobaste" hint="Se publica." rows={3} value={reviewExplanation} onChange={(e) => setReviewExplanation(e.target.value)} />
                      <TextField label="Enlace de la fuente" type="url" hint="Empieza con https://" value={reviewRefUrl} onChange={(e) => setReviewRefUrl(e.target.value)} />
                      <FieldError id="fc-review-error">{fcError}</FieldError>
                      <Actions>
                        <Button busy={reviewBusy} onClick={() => !reviewBusy && handleSaveReview(item.id)}>{reviewBusy ? 'Publicando…' : 'Publicar veredicto'}</Button>
                        <Button variant="quiet" onClick={() => setReviewingId(null)}>Cancelar</Button>
                      </Actions>
                    </Fields>
                  )}
                </Row>
              ))}
            </List>
          )}
        </Section>
      )}

      {tab === 'factcheck' && adding && (
        <Section
          title={isEditor ? 'Agregar verificación' : 'Enviar algo dudoso'}
          hint={isEditor ? 'Se publica con tu veredicto.' : 'Alguien del equipo lo revisa antes de publicarlo.'}
          actions={<Button variant="quiet" onClick={() => setAdding(false)}>Volver a la lista</Button>}
        >
          <form onSubmit={handleSubmitFactCheck}>
            <Fields>
              <Choices
                label="Qué vas a enviar"
                value={mediaKind}
                onChange={setMediaKind}
                options={[
                  { id: 'url', label: 'Enlace' },
                  { id: 'imagen', label: 'Foto' },
                  { id: 'documento', label: 'Documento' },
                  { id: 'texto', label: 'Texto' },
                ]}
              />
              {(mediaKind === 'imagen' || mediaKind === 'documento') && (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf,text/plain"
                    onChange={handleFileChange}
                    hidden
                  />
                  <Button variant="quiet" icon={Upload} onClick={() => fileInputRef.current?.click()}>
                    {attachmentName ? 'Cambiar archivo' : 'Elegir archivo'}
                  </Button>
                  <p className="pub-hint">{attachmentName ? `Listo: ${attachmentName}` : 'Foto JPG, PNG o WebP; documento PDF o TXT.'}</p>
                  {attachmentDataUrl && mediaKind === 'imagen' && (
                    <img src={attachmentDataUrl} alt="Foto elegida" style={{ maxWidth: '100%', maxHeight: '14rem', borderRadius: 'var(--pub-r-control)' }} />
                  )}
                </div>
              )}
              <TextField label="Título corto" required value={headline} onChange={(e) => setHeadline(e.target.value)} />
              <TextAreaField label="¿Qué afirma?" hint="Qué dice, qué fecha menciona o qué pide compartir." rows={3} required value={claimSummary} onChange={(e) => setClaimSummary(e.target.value)} />
              <TextField label={mediaKind === 'url' ? 'Enlace' : 'Enlace (opcional)'} type="url" hint="Empieza con https://" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} />
              <Fields two>
                <SelectField label="Dónde lo viste" value={platform} onChange={(e) => setPlatform(e.target.value)}>
                  {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
                </SelectField>
                <SelectField label="Provincia" value={fcProvince} onChange={(e) => setFcProvince(e.target.value)}>
                  <option value="Nacional">Todo el país</option>
                  {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
                </SelectField>
              </Fields>

              {isEditor && (
                <>
                  <SelectField label="Tu veredicto" value={verdict} onChange={(e) => setVerdict(e.target.value as FactCheckVerdict)}>{verdictOptions}</SelectField>
                  <TextAreaField label="Cómo lo comprobaste" hint="Se publica." rows={3} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
                  <Fields two>
                    <TextField label="Nombre de la fuente" value={refLabel} onChange={(e) => setRefLabel(e.target.value)} />
                    <TextField label="Enlace de la fuente" type="url" value={refUrl} onChange={(e) => setRefUrl(e.target.value)} />
                  </Fields>
                </>
              )}

              <More summary="Más opciones">
                {emergencies.length > 0 && (
                  <SelectField label="Emergencia relacionada (opcional)" value={fcEmergencyId} onChange={(e) => setFcEmergencyId(e.target.value)}>
                    <option value="">Ninguna</option>
                    {emergencies.map((em) => <option key={em.id} value={em.id}>{em.title} ({em.code})</option>)}
                  </SelectField>
                )}
                {isEditor && <TextField label="Medio o periodista" value={authorName} onChange={(e) => setAuthorName(e.target.value)} />}
                {activeRole !== 'public' && <><p>La inteligencia artificial puede señalar qué comprobar. El veredicto siempre lo da una persona.</p>
                <div>
                  <Button variant="quiet" busy={aiLoading} onClick={() => !aiLoading && handleAnalyzeWithAi()}>
                    {aiLoading ? 'Analizando…' : 'Analizar con inteligencia artificial'}
                  </Button>
                </div></>}
                {aiAnalysis && (
                  <div className="adm-fields" role="status">
                    <Status tone={aiAnalysis.risk_signal === 'alto' ? 'danger' : aiAnalysis.risk_signal === 'medio' ? 'warn' : 'info'}>
                      Riesgo {aiAnalysis.risk_signal}. Sugiere: {FACT_CHECK_VERDICT_LABELS[aiAnalysis.recommended_verdict]}
                    </Status>
                    <p>{aiAnalysis.summary}</p>
                    {aiAnalysis.verification_questions?.length > 0 && (
                      <ul style={{ listStyle: 'disc', paddingLeft: '1.25rem' }}>
                        {aiAnalysis.verification_questions.map((q) => <li key={q}>{q}</li>)}
                      </ul>
                    )}
                  </div>
                )}
              </More>

              {!isEditor && (
                <div className="adm-wide">
                  <ConsentCheck use="revisar este contenido y desmentir rumores" checked={consent} onChange={setConsent} />
                </div>
              )}
              <LegalLine />
              <div role="alert"><FieldError id="fc-error">{fcError}</FieldError></div>
              <div>
                <Button type="submit" busy={fcSubmitting}>
                  {fcSubmitting ? 'Guardando…' : isEditor ? 'Publicar verificación' : 'Enviar a revisión'}
                </Button>
              </div>
            </Fields>
          </form>
        </Section>
      )}

      {tab === 'emergencies' && !adding && (
        <Section
          title="Emergencias"
          hint="Cada una tiene un enlace oficial que la respalda. Las activas aparecen en noticias, informes y donaciones."
          actions={<Button onClick={() => { setAdding(true); setEmSuccess(null); }}>Registrar emergencia</Button>}
        >
          {emSuccess && <Notice tone="success" icon={CircleCheck} title={emSuccess} live="status" />}
          <div role="alert"><FieldError id="em-list-error">{emError}</FieldError></div>
          {loadFailed ? (
            <LoadError what="las emergencias" onRetry={loadAll} />
          ) : loading && emergencies.length === 0 ? (
            <Skeleton />
          ) : emergencies.length === 0 ? (
            <Empty title="No hay emergencias registradas">Registra una con el enlace de la fuente oficial.</Empty>
          ) : (
            <List label="Emergencias">
              {emergenciesFirst.map((em) => {
                const isActive = em.status === 'activa_verificada' || em.status === 'en_monitoreo';
                const stale = isActive ? staleNotice(em.updated_at) : null;
                return (
                <Row
                  key={em.id}
                  title={em.title}
                  meta={`${EMERGENCY_ALERT_LABELS[em.alert_level]}. ${em.provinces.join(', ')}. ${em.event_date}`}
                  aside={<Status tone={emergencyStatusTone(em.status)}>{EMERGENCY_STATUS_LABELS[em.status]}</Status>}
                >
                  <p>{em.summary}</p>
                  {stale && <p><Status tone="warn" icon={TriangleAlert}>{stale}</Status></p>}
                  <Facts items={[['Tipo', EMERGENCY_CATEGORY_LABELS[em.category]], ['Zonas', em.cantons], ['Lo informa', em.issuing_org], ['Código', em.code]]} />
                  <Actions>
                    {em.sources.map((src, idx) => <OutLink key={`${em.id}-src-${idx}`} href={src.url}>{src.label}</OutLink>)}
                  </Actions>
                  {isEditor && (
                    <Actions>
                      {stale && (
                        <Button variant="quiet" busy={emActionBusy === em.id} onClick={() => handleChangeEmergencyStatus(em.id, em.status, true)}>Sigue vigente</Button>
                      )}
                      {em.status !== 'activa_verificada' && (
                        <Button busy={emActionBusy === em.id} onClick={() => handleChangeEmergencyStatus(em.id, 'activa_verificada')}>Validar como activa</Button>
                      )}
                      {em.status !== 'en_monitoreo' && em.status !== 'cerrada' && (
                        <Button variant="quiet" busy={emActionBusy === em.id} onClick={() => handleChangeEmergencyStatus(em.id, 'en_monitoreo')}>Pasar a monitoreo</Button>
                      )}
                      {em.status !== 'cerrada' && (
                        <Button variant="quiet" busy={emActionBusy === em.id} onClick={() => handleChangeEmergencyStatus(em.id, 'cerrada')}>Cerrar</Button>
                      )}
                      {em.status === 'pendiente_validacion' && (
                        <Button variant="quiet" busy={emActionBusy === em.id} onClick={() => handleChangeEmergencyStatus(em.id, 'rechazada')}>Rechazar</Button>
                      )}
                    </Actions>
                  )}
                </Row>
                );
              })}
            </List>
          )}
        </Section>
      )}

      {tab === 'emergencies' && adding && (
        <Section
          title="Registrar emergencia"
          hint="Necesitas un enlace https:// que la respalde."
          actions={<Button variant="quiet" onClick={() => setAdding(false)}>Volver a la lista</Button>}
        >
          <form onSubmit={handleCreateEmergency}>
            <Fields>
              <TextField label="Nombre" required value={emTitle} onChange={(e) => setEmTitle(e.target.value)} />
              <Fields two>
                <SelectField label="Tipo" value={emCategory} onChange={(e) => setEmCategory(e.target.value as EmergencyTypeId)}>
                  {EMERGENCY_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.shortLabel}</option>)}
                </SelectField>
                <SelectField label="Nivel de alerta" value={emAlert} onChange={(e) => setEmAlert(e.target.value as EmergencyAlertLevel)}>
                  {(Object.keys(EMERGENCY_ALERT_LABELS) as EmergencyAlertLevel[]).map((lvl) => <option key={lvl} value={lvl}>{EMERGENCY_ALERT_LABELS[lvl]}</option>)}
                </SelectField>
                <TextField label="Fecha" type="date" value={emDate} onChange={(e) => setEmDate(e.target.value)} />
                <TextField label="Cantones o zonas (opcional)" value={emCantons} onChange={(e) => setEmCantons(e.target.value)} />
              </Fields>
              <fieldset>
                <legend className="pub-label">Provincias afectadas ({emProvinces.length} elegidas)</legend>
                <div className="adm-choices" style={{ marginTop: 'var(--pub-s2)' }}>
                  {ECUADOR_PROVINCES.map((prov) => (
                    <button key={prov} type="button" className="adm-choice" aria-pressed={emProvinces.includes(prov)} onClick={() => toggleEmProvince(prov)}>{prov}</button>
                  ))}
                </div>
              </fieldset>
              <TextAreaField label="Qué está pasando" rows={3} required value={emSummary} onChange={(e) => setEmSummary(e.target.value)} />
              <Fields two>
                <TextField label="Quién lo informa" hint="Entidad o medio" required value={emOrg} onChange={(e) => setEmOrg(e.target.value)} />
                <TextField label="Enlace de la fuente" hint="Empieza con https://" type="url" required value={emSourceUrl} onChange={(e) => setEmSourceUrl(e.target.value)} />
              </Fields>
              <More summary="Más opciones">
                <TextField label="Nombre de la fuente o resolución" hint="Si lo dejas vacío, usamos quien lo informa." value={emSourceLabel} onChange={(e) => setEmSourceLabel(e.target.value)} />
                <fieldset>
                  <legend className="pub-label">Qué ayuda se necesita más (opcional)</legend>
                  <div className="adm-choices" style={{ marginTop: 'var(--pub-s2)' }}>
                    {NEED_CATEGORIES.map((cat) => (
                      <button key={cat.id} type="button" className="adm-choice" aria-pressed={emNeeds.includes(cat.id)} onClick={() => toggleEmNeed(cat.id)}>{cat.label}</button>
                    ))}
                  </div>
                </fieldset>
              </More>
              {isEditor && <Check label="Publicarla ahora como activa y verificada" checked={emValidateNow} onChange={(e) => setEmValidateNow(e.target.checked)} />}
              <div role="alert"><FieldError id="em-error">{emError}</FieldError></div>
              <div>
                <Button type="submit" busy={emSubmitting}>
                  {emSubmitting ? 'Registrando…' : isEditor && emValidateNow ? 'Registrar y validar' : 'Enviar a validación'}
                </Button>
              </div>
            </Fields>
          </form>
        </Section>
      )}

      <More summary="Perfil y suscripciones">
        <Fields>
          <SelectField label="Ver esta página como" value={activeRole} onChange={(e) => onSelectRole(e.target.value as TacticalRoleId)}>
            {!['public', 'official_media', 'super_admin'].includes(activeRole) && <option value={activeRole}>Tu perfil actual</option>}
            <option value="public">Ciudadanía: envía a revisión</option>
            <option value="official_media">Periodista o medio verificado</option>
            <option value="super_admin">Administración</option>
          </SelectField>
        </Fields>
        <Actions>
          <OutLink href="/api/v1/feeds/factcheck.rss">RSS de verificaciones</OutLink>
          <OutLink href="/api/v1/feeds/emergencies.rss">RSS de emergencias</OutLink>
        </Actions>
      </More>
    </Page>
  );
}
