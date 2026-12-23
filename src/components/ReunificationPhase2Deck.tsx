import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  CircleX,
  Clock,
  HandHeart,
  ImagePlus,
  Info,
  Plus,
  Search,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { Call911, ChoiceGroup } from '../public/design/ui';
import { Button, Check, Field, FieldError, LoadError, More, Notice, SelectField, Skeleton, Status } from './ui/admin';
import type { TacticalRoleId } from '../data/tacticalCatalog';
import type {
  AffinityBand,
  ClaimStatus,
  PublicClaimRecord,
  PublicReunificationCase,
  ReunificationDirection,
  ReunificationKind,
  ReunificationMatchCandidate,
  ReunificationSummary,
} from '../types/reunification';
import { curatorAuthHeaders } from '../lib/curatorSession';
import LegalLine from '../public/LegalLine';

interface ReunificationPhase2DeckProps {
  activeRole: TacticalRoleId;
}

const ECUADOR_PROVINCES = [
  'Azuay',
  'Bolívar',
  'Cañar',
  'Carchi',
  'Chimborazo',
  'Cotopaxi',
  'El Oro',
  'Esmeraldas',
  'Galápagos',
  'Guayas',
  'Imbabura',
  'Loja',
  'Los Ríos',
  'Manabí',
  'Morona Santiago',
  'Napo',
  'Orellana',
  'Pastaza',
  'Pichincha',
  'Santa Elena',
  'Santo Domingo de los Tsáchilas',
  'Sucumbíos',
  'Tungurahua',
  'Zamora Chinchipe',
];

/**
 * Re-encodes an uploaded image through an HTML canvas to remove hidden GPS/EXIF metadata
 * and keep the file lightweight before uploading.
 */
function stripExifAndResizeImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reject(new Error('Formato no soportado. Usa JPEG, PNG o WebP.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
      img.onload = () => {
        const maxSide = 960;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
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
          reject(new Error('No se pudo procesar la imagen en el navegador.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

type View = 'start' | 'list' | 'case' | 'report' | 'claim' | 'done' | 'status' | 'team';

const DEMO = / *\(demo\)/i;
const BULLETS: CSSProperties = { listStyle: 'disc', paddingLeft: '1.25rem', display: 'grid', gap: 'var(--pub-s2)' };
const ENTRY: CSSProperties = { gridArea: 'auto', border: 0, textAlign: 'left', width: '100%', minHeight: '6rem' };
const KINDS = [
  { id: 'all', label: 'Todos' },
  { id: 'person', label: 'Personas' },
  { id: 'pet', label: 'Mascotas' },
] as const;
const RELATIONS = [
  'Familiar directo',
  'Representante / tutor legal',
  'Propietario / dueño de mascota',
  'Autoridad o refugio acreditado',
];
const AFFINITY: Record<AffinityBand, string> = {
  alta: 'Se parecen mucho',
  media: 'Se parecen en parte',
  baja: 'Se parecen poco',
};

/** Lo que ve cualquier persona. Lo pendiente y lo descartado solo lo ve el equipo. */
const isPublic = (c: PublicReunificationCase) =>
  c.status === 'active' || c.status === 'potential_match' || c.status === 'reunited';

const shownName = (c: PublicReunificationCase) => c.public_display_name.replace(DEMO, '');

const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => localDay(new Date());

function dayText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString('es-EC', { day: 'numeric', month: 'long' })}.`;
}

function CaseState({ status }: { status: PublicReunificationCase['status'] }) {
  if (status === 'active') return <Status tone="success" icon={CheckCircle2}>Publicado</Status>;
  if (status === 'pending_review') return <Status tone="warn" icon={Clock}>Por revisar</Status>;
  if (status === 'potential_match') return <Status tone="warn" icon={Search}>Posible coincidencia, por comprobar</Status>;
  if (status === 'reunited') return <Status tone="success" icon={CheckCircle2}>Ya se reunieron</Status>;
  if (status === 'rejected') return <Status tone="danger" icon={CircleX}>Descartado</Status>;
  return <Status tone="neutral" icon={Info}>Archivado</Status>;
}

const CASE_NEXT: Record<PublicReunificationCase['status'], string> = {
  pending_review: 'Una persona del equipo lo tiene que revisar antes de publicarlo.',
  active: 'Ya aparece en la lista.',
  potential_match: 'Hay un reporte parecido. El equipo lo tiene que comprobar.',
  reunited: 'El equipo marcó este reporte como resuelto.',
  rejected: 'El equipo no publicó este reporte.',
  archived: 'Este reporte ya no se muestra.',
};

function ClaimState({ status }: { status: ClaimStatus }) {
  if (status === 'authorized_supervised') return <Status tone="success" icon={CheckCircle2}>Encuentro supervisado autorizado</Status>;
  if (status === 'more_proof_needed') return <Status tone="warn" icon={TriangleAlert}>Faltan más pruebas</Status>;
  if (status === 'rejected') return <Status tone="danger" icon={CircleX}>Rechazada</Status>;
  return <Status tone="warn" icon={Clock}>En revisión</Status>;
}

/** El teléfono ofrece cámara o galería. */
function FileButton({ label, onChange }: { label: string; onChange: (e: ChangeEvent<HTMLInputElement>) => void }) {
  const id = useId();
  return (
    <div>
      <input id={id} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onChange} />
      <Button variant="quiet" icon={ImagePlus} onClick={() => (document.getElementById(id) as HTMLInputElement).click()}>{label}</Button>
    </div>
  );
}

export default function ReunificationPhase2Deck({ activeRole }: ReunificationPhase2DeckProps) {
  const isReviewer = activeRole === 'super_admin' || activeRole === 'official_media';
  // Lo privado se pide solo al abrir «Revisión del equipo», no por tener la sesión iniciada.
  const [reviewing, setReviewing] = useState(false);
  const canModerate = isReviewer && reviewing;
  const requestVersion = useRef(0);

  const topRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>('start');
  const [caseFrom, setCaseFrom] = useState<View>('list');
  const [done, setDone] = useState<{ kind: 'case' | 'claim'; code: string } | null>(null);
  const [lookup, setLookup] = useState('');
  const [lookedUp, setLookedUp] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | ReunificationKind>('all');
  const [directionFilter, setDirectionFilter] = useState<'all' | ReunificationDirection>('all');
  const [provinceFilter, setProvinceFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ReunificationSummary | null>(null);
  const [cases, setCases] = useState<PublicReunificationCase[]>([]);
  const [matches, setMatches] = useState<ReunificationMatchCandidate[]>([]);
  const [claims, setClaims] = useState<PublicClaimRecord[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Match by photo state
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [matchSummaryText, setMatchSummaryText] = useState<string | null>(null);
  const [queryPhotoUrl, setQueryPhotoUrl] = useState<string | null>(null);
  const [queryPhotoName, setQueryPhotoName] = useState<string | null>(null);

  // New report
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [photoAnalyzing, setPhotoAnalyzing] = useState(false);
  const [photoTip, setPhotoTip] = useState<string | null>(null);
  const [formKind, setFormKind] = useState<ReunificationKind | ''>('');
  const [formDirection, setFormDirection] = useState<ReunificationDirection>('missing');
  const [formIsMinor, setFormIsMinor] = useState<boolean | null>(null);
  const [formName, setFormName] = useState('');
  const [formAge, setFormAge] = useState('');
  const [formProfile, setFormProfile] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formMarks, setFormMarks] = useState('');
  const [formClothing, setFormClothing] = useState('');
  const [formSecret, setFormSecret] = useState('');
  const [formProvince, setFormProvince] = useState('');
  const [formSeen, setFormSeen] = useState(today);
  const [formCanton, setFormCanton] = useState('');
  const [formZone, setFormZone] = useState('');
  const [formReporterName, setFormReporterName] = useState('');
  const [formReporterContact, setFormReporterContact] = useState('');
  const [formPhotoUrl, setFormPhotoUrl] = useState<string | null>(null);
  const [formPhotoName, setFormPhotoName] = useState<string | null>(null);
  const canAttachPhoto = formKind === 'pet' || formIsMinor === false;
  const [formConsent, setFormConsent] = useState(false);
  const [formGuardianAuth, setFormGuardianAuth] = useState(false);

  // Solicitud de entrega
  const [claimTarget, setClaimTarget] = useState<PublicReunificationCase | null>(null);
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimRelation, setClaimRelation] = useState('Familiar directo');
  const [claimName, setClaimName] = useState('');
  const [claimContact, setClaimContact] = useState('');
  const [claimProof, setClaimProof] = useState('');
  const [claimIdAgreed, setClaimIdAgreed] = useState(false);
  const [claimConsent, setClaimConsent] = useState(false);

  // La inteligencia artificial solo compara mascotas, y cada envío necesita su propio permiso.
  const [aiEnabled, setAiEnabled] = useState(false);
  const [photoConsent, setPhotoConsent] = useState(false);
  const [matchConsent, setMatchConsent] = useState(false);
  const photoRequest = useRef<AbortController | null>(null);
  const matchRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    setPhotoConsent(false);
    setPhotoTip(null);
    setPhotoAnalyzing(false);
    return () => photoRequest.current?.abort();
  }, [formPhotoUrl, formKind, view, isReviewer]);

  useEffect(() => {
    setQueryPhotoUrl(null);
    setQueryPhotoName(null);
    setMatchConsent(false);
    setMatchSummaryText(null);
    setMatchError(null);
    setMatchLoading(false);
    return () => matchRequest.current?.abort();
  }, [selectedCaseId, view, canModerate]);

  const loadData = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams({ review: canModerate ? '1' : '0' });
      if (kindFilter !== 'all') params.set('kind', kindFilter);
      if (directionFilter !== 'all') params.set('direction', directionFilter);
      if (provinceFilter) params.set('province', provinceFilter);
      if (searchQuery.trim()) params.set('q', searchQuery.trim());

      const res = await fetch(`/api/v2/reunification/cases?${params.toString()}`, { headers: curatorAuthHeaders() });
      const data = await res.json();
      if (version !== requestVersion.current) return;
      if (!res.ok) {
        setLoadError(data.error || 'No se pudieron cargar los reportes.');
        return;
      }
      setAiEnabled(data.ai_enabled === true);
      setSummary(data.review_summary ?? data.summary);
      setCases(data.cases || []);
      setMatches(data.matches || []);
      setClaims(data.claims || []);
    } catch {
      if (version === requestVersion.current) setLoadError('No se pudo conectar con el servidor.');
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [kindFilter, directionFilter, provinceFilter, searchQuery, canModerate]);

  useEffect(() => {
    void loadData();
    return () => { requestVersion.current += 1; };
  }, [loadData]);

  const selectedCase = cases.find((c) => c.id === selectedCaseId) || null;
  const selectedCaseMatches = selectedCase
    ? matches.filter(
        (m) => m.source_case_id === selectedCase.id || m.candidate_case_id === selectedCase.id
      )
    : [];

  const handlePhotoUpload = async (
    event: ChangeEvent<HTMLInputElement>,
    target: 'form' | 'query'
  ) => {
    const file = event.target.files?.[0];
    const input = event.currentTarget;
    if (!file) return;
    try {
      const cleanDataUrl = await stripExifAndResizeImage(file);
      // Si mientras tanto se indicó que es menor de edad, la foto ya no corresponde.
      if (!input.isConnected || input.files?.[0] !== file) return;
      if (target === 'form') {
        setFormPhotoUrl(cleanDataUrl);
        setFormPhotoName(file.name);
        setFormError(null);
        setPhotoTip(null);
      } else {
        setMatchConsent(false);
        setQueryPhotoUrl(cleanDataUrl);
        setQueryPhotoName(file.name);
        setMatchError(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al procesar la imagen.';
      if (target === 'form') setFormError(msg);
      else setMatchError(msg);
    }
  };

  const handleAnalyzeFormPhoto = async () => {
    if (!formPhotoUrl || formKind !== 'pet' || !photoConsent) return;
    const controller = new AbortController();
    photoRequest.current = controller;
    setPhotoConsent(false);
    setPhotoAnalyzing(true);
    setFormError(null);
    setPhotoTip(null);
    try {
      const res = await fetch('/api/v2/reunification/analyze-photo', {
        method: 'POST',
        signal: controller.signal,
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ subject_kind: 'pet', photo_data_url: formPhotoUrl, external_analysis_approved: true }),
      });
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok) {
        setFormError(data.error || 'No se pudo analizar la foto.');
        return;
      }
      const t = data.traits || {};
      if (t.suggested_profile) setFormProfile(String(t.suggested_profile));
      if (t.approximate_age) setFormAge(String(t.approximate_age));
      if (t.physical_description) setFormDesc(String(t.physical_description));
      if (t.clothing_or_collar) setFormClothing(String(t.clothing_or_collar));
      if (t.distinctive_marks) setFormMarks(String(t.distinctive_marks));
      if (t.verification_tip) setPhotoTip(String(t.verification_tip));
    } catch {
      if (!controller.signal.aborted) setFormError('No se pudo conectar para analizar la foto.');
    } finally {
      if (!controller.signal.aborted) setPhotoAnalyzing(false);
    }
  };

  const handleCreateCase = async (e: FormEvent) => {
    e.preventDefault();
    if (formSubmitting) return;
    setFormSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch('/api/v2/reunification/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject_kind: formKind,
          direction: formDirection,
          is_minor: formKind === 'person' ? formIsMinor : false,
          full_name: formName,
          approximate_age: formAge,
          species_or_profile: formProfile,
          physical_description: formDesc,
          distinctive_marks: formMarks,
          clothing_or_collar: formClothing,
          private_verification_detail: formSecret,
          province: formProvince,
          canton: formCanton,
          last_seen_zone: formZone,
          last_seen_at: (formSeen === today() ? new Date() : new Date(`${formSeen}T12:00`)).toISOString(),
          reporter_name: formReporterName,
          reporter_contact: formReporterContact,
          photo_data_url: canAttachPhoto ? formPhotoUrl : null,
          photo_public_mode:
            formKind === 'person' && formIsMinor
              ? 'hidden_minor'
              : formKind === 'pet'
                ? 'visible'
                : 'blurred_pending',
          lopdp_consent_accepted: formConsent,
          guardian_authorization: formKind === 'person' && formIsMinor ? formGuardianAuth : false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'No se pudo guardar el reporte.');
        return;
      }
      setFormKind('');
      setFormIsMinor(null);
      setFormProfile('');
      setFormSeen(today());
      setFormName('');
      setFormAge('');
      setFormDesc('');
      setFormMarks('');
      setFormClothing('');
      setFormSecret('');
      setFormCanton('');
      setFormZone('');
      setFormReporterName('');
      setFormReporterContact('');
      setFormPhotoUrl(null);
      setFormPhotoName(null);
      setPhotoTip(null);
      setFormConsent(false);
      setFormGuardianAuth(false);
      setDone({ kind: 'case', code: data.case.case_code });
      go('done');
      await loadData();
    } catch {
      setFormError('No se pudo conectar con el servidor.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleRunAiMatch = async () => {
    if (selectedCase?.subject_kind !== 'pet' || !matchConsent) return;
    const controller = new AbortController();
    matchRequest.current = controller;
    setMatchConsent(false);
    setMatchLoading(true);
    setMatchError(null);
    setMatchSummaryText(null);
    try {
      const res = await fetch('/api/v2/reunification/ai-match', {
        method: 'POST',
        signal: controller.signal,
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          subject_kind: 'pet',
          external_analysis_approved: true,
          source_case_id: selectedCase.id,
          query_photo_data_url: queryPhotoUrl || undefined,
        }),
      });
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok) {
        setMatchError(data.error || 'No se pudo buscar coincidencias.');
        return;
      }
      setMatchSummaryText(
        data.analysis_summary || data.note || 'Búsqueda de coincidencias completada.'
      );
      await loadData();
    } catch {
      if (!controller.signal.aborted) setMatchError('No se pudo conectar para comparar coincidencias.');
    } finally {
      if (!controller.signal.aborted) setMatchLoading(false);
    }
  };

  const handleSubmitClaim = async (e: FormEvent) => {
    e.preventDefault();
    if (!claimTarget || claimSubmitting) return;
    setClaimSubmitting(true);
    setClaimError(null);
    try {
      const res = await fetch(`/api/v2/reunification/cases/${claimTarget.id}/claims`, {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          relationship_type: claimRelation,
          claimant_name: claimName,
          claimant_contact: claimContact,
          proof_description: claimProof,
          in_person_id_agreed: claimIdAgreed,
          lopdp_consent_accepted: claimConsent,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setClaimError(data.error || 'No se pudo enviar la solicitud.');
        return;
      }
      setClaimTarget(null);
      setClaimName('');
      setClaimContact('');
      setClaimProof('');
      setClaimIdAgreed(false);
      setClaimConsent(false);
      setDone({ kind: 'claim', code: data.claim.claim_code });
      go('done');
      await loadData();
    } catch {
      setClaimError('Error de conexión al enviar tu solicitud.');
    } finally {
      setClaimSubmitting(false);
    }
  };

  const handleModerate = async (
    caseId: string,
    decision: 'approve' | 'reject' | 'mark_reunited' | 'archive'
  ) => {
    try {
      const res = await fetch(`/api/v2/reunification/cases/${caseId}/moderate`, {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          decision,
          note: 'Revisión realizada por equipo autorizado.',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'No tienes permisos para esta acción.' });
        return;
      }
      setFeedback({ type: 'ok', text: `Estado actualizado para ${data.case.case_code}.` });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: 'Error al actualizar el caso.' });
    }
  };

  const handleReviewMatch = async (matchId: string, decision: 'confirm_reunion' | 'dismiss') => {
    try {
      const res = await fetch(`/api/v2/reunification/matches/${matchId}/review`, {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          decision,
          note:
            decision === 'confirm_reunion'
              ? 'Coincidencia validada para pasar a verificación presencial.'
              : 'Descartada tras revisión humana.',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Acción no permitida.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text:
          decision === 'confirm_reunion'
            ? 'Coincidencia aprobada para verificación presencial.'
            : 'Coincidencia descartada.',
      });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: 'Error de conexión.' });
    }
  };

  const handleReviewClaim = async (
    claimId: string,
    decision: 'authorize_supervised' | 'more_proof_needed' | 'reject',
    checks?: FormData
  ) => {
    try {
      const res = await fetch(`/api/v2/reunification/claims/${claimId}/review`, {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          decision,
          identity_verified: checks?.has('identity'),
          relationship_verified: checks?.has('relationship'),
          authority_present: checks?.has('authority'),
          note:
            decision === 'authorize_supervised'
              ? 'Se autorizó un encuentro supervisado.'
              : decision === 'more_proof_needed'
                ? 'Faltan detalles verificables o documento de respaldo.'
                : 'Los datos aportados no coinciden con el registro privado.',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error || 'Acción no permitida.' });
        return;
      }
      setFeedback({ type: 'ok', text: `Solicitud ${data.claim.claim_code} actualizado.` });
      await loadData();
    } catch {
      setFeedback({ type: 'err', text: 'Error de conexión.' });
    }
  };

  const go = (next: View) => {
    if (next === 'start' && reviewing) {
      setReviewing(false);
      setCases([]);
      setMatches([]);
      setClaims([]);
      setSummary(null);
      setSelectedCaseId(null);
      setClaimTarget(null);
    }
    setView(next);
    setFeedback(null);
    requestAnimationFrame(() => {
      topRef.current?.scrollIntoView({ block: 'start' });
      topRef.current?.querySelector('h2')?.focus({ preventScroll: true });
    });
  };

  const browse = (direction: ReunificationDirection) => {
    setDirectionFilter(direction);
    setKindFilter('all');
    setProvinceFilter('');
    setSearchQuery('');
    go('list');
  };

  /** El estado y la revisión necesitan ver todos los casos, no los filtrados. */
  const openUnfiltered = (next: 'status' | 'team') => {
    setDirectionFilter('all');
    setKindFilter('all');
    setProvinceFilter('');
    setSearchQuery('');
    setLookup('');
    setLookedUp('');
    if (next === 'team') setReviewing(true);
    go(next);
  };

  const openCase = (id: string, from: View) => {
    setSelectedCaseId(id);
    setCaseFrom(from);
    setMatchSummaryText(null);
    setMatchError(null);
    setQueryPhotoUrl(null);
    setQueryPhotoName(null);
    go('case');
  };

  const openReport = (direction: ReunificationDirection) => {
    setFormDirection(direction);
    setFormError(null);
    go('report');
  };

  const clearPhoto = () => {
    setFormPhotoUrl(null);
    setFormPhotoName(null);
    setPhotoTip(null);
  };

  const pickKind = (kind: ReunificationKind) => {
    if (kind === formKind) return;
    clearPhoto();
    setFormKind(kind);
    setFormIsMinor(null);
    setFormGuardianAuth(false);
    setFormProfile(kind === 'person' ? 'Persona' : '');
  };

  const visibleCases = canModerate ? cases : cases.filter(isPublic);
  const pendingCases = cases.filter((c) => c.status === 'pending_review');
  const pendingMatches = matches.filter((m) => m.human_status === 'pending_human_review');
  const pendingClaims = claims.filter((c) => c.status === 'pending_verification');
  const pendingTotal = pendingCases.length + pendingMatches.length + pendingClaims.length;
  const code = lookedUp.trim().toUpperCase();
  const foundCase = code ? cases.find((c) => c.case_code.toUpperCase() === code) : undefined;
  const foundClaim = code ? claims.find((c) => c.claim_code.toUpperCase() === code) : undefined;
  const searching = directionFilter === 'found';
  const showPhoto =
    selectedCase?.photo_preview_url &&
    !selectedCase.is_minor &&
    (canModerate || selectedCase.photo_public_mode === 'visible');

  const back = (to: View, label: string) => (
    <div>
      <button type="button" className="pub-link" onClick={() => go(to)}>
        <ArrowLeft size={20} aria-hidden="true" /> {label}
      </button>
    </div>
  );

  const caseRow = (item: PublicReunificationCase, from: View) => (
    <li className="pub-item" key={item.id}>
      <button type="button" className="pub-item__head" onClick={() => openCase(item.id, from)}>
        <span className="pub-item__text">
          <span className="pub-item__title">{shownName(item)}</span>
          <span className="pub-item__meta">
            {item.is_synthetic_demo ? 'Ejemplo, no es un caso real. ' : ''}
            {item.canton}, {item.province}. {dayText(item.last_seen_at)}
          </span>
          <span className="pub-item__meta">{item.clothing_or_collar || item.physical_description}</span>
          {(canModerate || item.status !== 'active') && <CaseState status={item.status} />}
        </span>
        <ChevronRight size={22} aria-hidden="true" />
      </button>
    </li>
  );

  const matchBlock = (m: ReunificationMatchCandidate, review: boolean) => (
    <li className="pub-item" key={m.id}>
      <h4 className="pub-item__title" style={{ paddingTop: 'var(--pub-s4)' }}>
        {m.source_display_name.replace(DEMO, '')} y {m.candidate_display_name.replace(DEMO, '')}
      </h4>
      <div className="pub-item__detail" style={{ paddingTop: 'var(--pub-s2)' }}>
        <p>
          <strong>{AFFINITY[m.affinity_band]}.</strong> {m.ai_rationale}
        </p>
        {(m.verification_checklist.length > 0 || m.divergences.length > 0) && (
          <More summary="Qué comprobar antes de entregar">
            <ul style={BULLETS}>
              {m.verification_checklist.map((q) => <li key={q}>{q}</li>)}
              {m.divergences.map((d) => <li key={d}>No coincide: {d}</li>)}
            </ul>
          </More>
        )}
        {review && canModerate && m.human_status === 'pending_human_review' && (
          <div className="pub-item__actions">
            <Button compact onClick={() => handleReviewMatch(m.id, 'confirm_reunion')}>Pasar a verificación en persona</Button>
            <Button compact variant="quiet" onClick={() => handleReviewMatch(m.id, 'dismiss')}>Descartar</Button>
          </div>
        )}
      </div>
    </li>
  );

  return (
    <div className="pub" style={{ minHeight: 0, background: 'transparent' }}>
      <div ref={topRef} className="pub-stack pub-stack--loose" style={{ maxWidth: '44rem', scrollMarginTop: '6rem' }}>
        {feedback && (
          <Notice
            tone={feedback.type === 'ok' ? 'success' : 'danger'}
            icon={feedback.type === 'ok' ? CheckCircle2 : TriangleAlert}
            title={feedback.text}
            live="status"
          />
        )}

        {view === 'start' && (
          <>
            <div className="pub-stack">
              <h2 className="pub-h2" tabIndex={-1}>¿Buscas o encontraste a alguien?</h2>
              <p className="pub-prose">
                Sirve para personas y mascotas. Una persona del equipo revisa cada reporte antes de publicarlo.
                Los de menores de edad nunca se publican.
              </p>
            </div>

            <div className="pub-signs" style={{ gridArea: 'auto', gridTemplateRows: 'none' }}>
              <button type="button" className="pub-entry" style={ENTRY} onClick={() => browse('found')}>
                <Search size={30} aria-hidden="true" />
                <span>
                  <span className="pub-entry__name">Busco a alguien</span>
                  <span className="pub-entry__sub">Mira a quiénes han encontrado o deja tu reporte.</span>
                </span>
                <ChevronRight size={24} aria-hidden="true" className="pub-sign__go" />
              </button>
              <button type="button" className="pub-entry" style={ENTRY} onClick={() => browse('missing')}>
                <HandHeart size={30} aria-hidden="true" />
                <span>
                  <span className="pub-entry__name">Encontré a alguien</span>
                  <span className="pub-entry__sub">Mira a quiénes están buscando o avisa a quién encontraste.</span>
                </span>
                <ChevronRight size={24} aria-hidden="true" className="pub-sign__go" />
              </button>
            </div>

            <div className="pub-stack">
              <h3 className="pub-h2">Si alguien está en peligro o es menor de edad</h3>
              <p className="pub-prose">
                Llama primero al 911. Esta página no avisa a la Policía ni al ECU 911. Los casos de menores de edad se
                tratan solo con la Dinapen, la policía que protege a niñas, niños y adolescentes.
              </p>
              <div><Call911 /></div>
            </div>

            <div className="pub-stack">
              <h3 className="pub-h2">Cómo cuidamos tus datos</h3>
              <ul style={BULLETS}>
                <li>Tu nombre, tu teléfono y el detalle secreto se guardan cifrados. No se publican.</li>
                <li>Los reportes de menores de edad son privados: no se publican ni aceptan fotos.</li>
                <li>Quitamos la ubicación escondida en las fotos antes de enviarlas.</li>
                <li>Nadie entrega a una persona o mascota sin revisar la cédula en persona.</li>
              </ul>
            </div>

            <div className="pub-row">
              <button type="button" className="pub-link" onClick={() => openUnfiltered('status')}>Ver cómo va mi reporte</button>
              {isReviewer && (
                <button type="button" className="pub-link" onClick={() => openUnfiltered('team')}>
                  Revisión del equipo
                </button>
              )}
            </div>
          </>
        )}

        {view === 'list' && (
          <>
            {back('start', 'Volver')}
            <div className="pub-stack">
              <h2 className="pub-h1" tabIndex={-1}>{searching ? 'Personas y mascotas encontradas' : 'Personas y mascotas que buscan'}</h2>
              <p className="pub-prose">
                {searching
                  ? 'Busca a la persona o mascota que te falta. Si no está, deja tu reporte.'
                  : 'Busca a quien encontraste. Si no está, avisa para que su familia lo vea.'}
              </p>
              <div>
                <Button icon={Plus} onClick={() => openReport(searching ? 'missing' : 'found')}>
                  {searching ? 'Reportar a quien busco' : 'Avisar a quién encontré'}
                </Button>
              </div>
            </div>

            <div className="pub-stack">
              <fieldset className="pub-layers">
                <legend className="pub-sr">Qué quieres ver</legend>
                {KINDS.map((k) => (
                  <label className="pub-layer" key={k.id}>
                    <input type="radio" name="reu-kind" className="pub-sr" checked={kindFilter === k.id} onChange={() => setKindFilter(k.id)} />
                    {k.label}
                  </label>
                ))}
              </fieldset>
              <div className="pub-pair">
                <SelectField label="Provincia" value={provinceFilter} onChange={(e) => setProvinceFilter(e.target.value)}>
<option value="">Todo el país</option>
{ECUADOR_PROVINCES.map((o) => <option key={o} value={o}>{o}</option>)}
</SelectField>
                <Field label="Ropa, zona, raza o nombre">
                  {(p) => <input {...p} type="search" className="pub-input" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />}
                </Field>
              </div>
            </div>

            {loadError ? (
              <LoadError what="los reportes" onRetry={loadData} />
            ) : loading && cases.length === 0 ? (
              <Skeleton />
            ) : visibleCases.length === 0 ? (
              <p className="pub-prose" role="status">
                No hay reportes con esos datos. Prueba con otra provincia o deja tu reporte con el botón de arriba.
              </p>
            ) : (
              <ul className="pub-list" aria-label="Reportes">{visibleCases.map((c) => caseRow(c, 'list'))}</ul>
            )}
          </>
        )}

        {view === 'case' && (
          <>
            {back(caseFrom, 'Volver a la lista')}
            {!selectedCase ? (
              <p>No encontramos este reporte.</p>
            ) : (
              <>
                <div className="pub-stack">
                  <h2 className="pub-h1" tabIndex={-1}>{shownName(selectedCase)}</h2>
                  <p>
                    {selectedCase.direction === 'missing' ? 'Lo están buscando.' : 'Alguien avisó que lo encontró.'}{' '}
                    {selectedCase.canton}, {selectedCase.province}. {dayText(selectedCase.last_seen_at)}
                  </p>
                  {(canModerate || selectedCase.status !== 'active') && <CaseState status={selectedCase.status} />}
                  {selectedCase.is_synthetic_demo && (
                    <Notice tone="info" icon={Info} title="Es un ejemplo, no un caso real" />
                  )}
                </div>

                {showPhoto && (
                  <img
                    src={selectedCase.photo_preview_url ?? undefined}
                    alt={`Foto de ${shownName(selectedCase)}`}
                    referrerPolicy="no-referrer"
                    style={{ width: '100%', maxHeight: '26rem', objectFit: 'contain', background: 'var(--pub-sunken)', borderRadius: 'var(--pub-r-control)' }}
                  />
                )}
                {selectedCase.is_minor && <p>Es menor de edad. Este reporte es privado: no lo compartas ni tomes capturas.</p>}

                <dl className="pub-list">
                  {(
                    [
                      ['Edad aproximada', selectedCase.approximate_age],
                      [selectedCase.subject_kind === 'pet' ? 'Animal' : 'Perfil', selectedCase.species_or_profile],
                      ['Cómo es', selectedCase.physical_description],
                      ['Ropa, collar o accesorios', selectedCase.clothing_or_collar],
                      ['Señas visibles', selectedCase.distinctive_marks],
                      ['Zona aproximada', selectedCase.last_seen_zone],
                      ['Código del reporte', selectedCase.case_code],
                    ] as const
                  ).map(([term, value]) =>
                    value ? (
                      <div className="pub-item" key={term} style={{ paddingBlock: 'var(--pub-s3)' }}>
                        <dt className="pub-item__meta">{term}</dt>
                        <dd>{value}</dd>
                      </div>
                    ) : null
                  )}
                </dl>

                {(selectedCase.status === 'active' || selectedCase.status === 'potential_match') && <div className="pub-stack">
                  <h3 className="pub-h2">{selectedCase.is_minor ? 'Verificar a un familiar' : selectedCase.subject_kind === 'person' ? '¿Es tu familiar?' : '¿Es tu mascota?'}</h3>
                  <p className="pub-prose">
                    {selectedCase.is_minor
                      ? 'Pide una verificación. La entrega se hace en persona, junto a la Dinapen o la Policía Nacional.'
                      : 'Pide una verificación. No publicamos el contacto de quien hizo el reporte: una persona del equipo comprueba antes que eres tú.'}
                  </p>
                  <div>
                    <Button
                      icon={ShieldCheck}
                      onClick={() => {
                        setClaimTarget(selectedCase);
                        setClaimError(null);
                        setClaimRelation(selectedCase.subject_kind === 'pet' ? 'Propietario / dueño de mascota' : 'Familiar directo');
                        go('claim');
                      }}
                    >
                      {selectedCase.is_minor ? 'Registrar verificación' : selectedCase.subject_kind === 'person' ? 'Creo que es mi familiar' : 'Creo que es mi mascota'}
                    </Button>
                  </div>
                </div>}

                {selectedCaseMatches.length > 0 && (
                  <div className="pub-stack">
                    <h3 className="pub-h2">Reportes que se parecen</h3>
                    <p className="pub-soft">Son sugerencias de un programa. Una persona tiene que comprobarlas.</p>
                    <ul className="pub-list">{selectedCaseMatches.map((m) => matchBlock(m, true))}</ul>
                  </div>
                )}

                {aiEnabled && canModerate && selectedCase.subject_kind === 'pet' &&
                  (selectedCase.status === 'active' || selectedCase.status === 'potential_match') && (
                <More summary="Buscar otros reportes que se parezcan">
                  <div className="pub-stack" style={{ paddingTop: 'var(--pub-s3)' }}>
                    <p className="pub-prose">
                      Un programa de inteligencia artificial de Google compara rasgos generales de las mascotas, como el
                      tipo, el color y el tamaño. No se envían nombres, lugares ni contactos.
                    </p>
                    {queryPhotoUrl && (
                      <img src={queryPhotoUrl} alt="Foto para comparar" style={{ width: '10rem', aspectRatio: 1, objectFit: 'contain', borderRadius: 'var(--pub-r-control)' }} />
                    )}
                    <div className="pub-row">
                      <FileButton
                        label={queryPhotoName ? 'Cambiar foto' : 'Agregar una foto (opcional)'}
                        onChange={(e) => handlePhotoUpload(e, 'query')}
                      />
                      {queryPhotoUrl && (
                        <button type="button" className="pub-link" onClick={() => { setMatchConsent(false); setQueryPhotoUrl(null); setQueryPhotoName(null); }}>Quitar foto</button>
                      )}
                    </div>
                    <Check
                      checked={matchConsent}
                      disabled={matchLoading}
                      onChange={(e) => setMatchConsent(e.target.checked)}
                      label={queryPhotoUrl
                        ? 'Revisé que en la foto solo sale la mascota, sin personas ni datos, y autorizo enviarla a Google con los rasgos.'
                        : 'Autorizo enviar a Google los rasgos de las mascotas para esta comparación.'}
                    />
                    <div>
                      <Button variant="quiet" busy={matchLoading} disabled={!matchConsent && !matchLoading} onClick={() => !matchLoading && handleRunAiMatch()}>
                        {matchLoading ? 'Comparando…' : 'Comparar reportes'}
                      </Button>
                    </div>
                    <div aria-live="polite" className="pub-stack">
                      <FieldError id="reu-match-error">{matchError}</FieldError>
                      {matchSummaryText && <p>{matchSummaryText}</p>}
                    </div>
                  </div>
                </More>
                )}

                {canModerate && (
                  <div className="pub-stack">
                    <h3 className="pub-h2">Decisión del equipo</h3>
                    {selectedCase.is_minor && <p>Al marcarlo como reunido o descartarlo, el reporte se borra. Para marcarlo como reunido, primero autoriza un encuentro supervisado.</p>}
                    {selectedCase.review_note && <p>Última nota: {selectedCase.review_note}</p>}
                    <div className="pub-row">
                      {selectedCase.status === 'pending_review' && (
                        <Button variant="quiet" onClick={() => handleModerate(selectedCase.id, 'approve')}>{selectedCase.is_minor ? 'Activar en privado' : 'Aprobar y publicar'}</Button>
                      )}
                      {selectedCase.status !== 'reunited' && (
                        <Button variant="quiet" onClick={() => handleModerate(selectedCase.id, 'mark_reunited')}>Marcar como reunido</Button>
                      )}
                      {selectedCase.status !== 'rejected' && (
                        <button type="button" className="pub-link" onClick={() => handleModerate(selectedCase.id, 'reject')}>{selectedCase.is_minor ? 'Descartar y borrar' : 'Descartar reporte'}</button>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {view === 'report' && (
          <>
            {back('list', 'Volver a la lista')}
            <form className="pub-stack" style={{ gap: 'var(--pub-s7)' }} onSubmit={handleCreateCase}>
              <div className="pub-stack">
                <h2 className="pub-h1" tabIndex={-1}>{formDirection === 'missing' ? 'Reporta a quien buscas' : 'Avisa a quién encontraste'}</h2>
                <p className="pub-prose">
                  Si está en peligro, llama al 911: este reporte no les llega. {formIsMinor ? 'Lo revisa el equipo autorizado y no se publica.' : 'Lo revisa una persona del equipo antes de publicarlo.'}
                </p>
              </div>

              <ChoiceGroup
                legend={formDirection === 'missing' ? '¿A quién buscas?' : '¿A quién encontraste?'}
                name="reu-form-kind"
                options={[{ id: 'person', label: 'Una persona' }, { id: 'pet', label: 'Una mascota' }]}
                value={formKind}
                onChange={(id) => pickKind(id as ReunificationKind)}
              />

              {formKind && (
                <>
                  <section className="pub-stack" style={{ gap: 'var(--pub-s5)' }}>
                    <h3 className="pub-h2">Cómo es</h3>
                    {formKind === 'person' && (
                      <SelectField
                        label="Edad de la persona"
                        required
                        value={formIsMinor === null ? '' : formIsMinor ? 'minor' : 'adult'}
                        hint={formIsMinor ? 'El reporte será privado: solo lo ve el equipo autorizado, incluso después de revisarlo.' : undefined}
                        onChange={(e) => {
                          const value = e.target.value;
                          clearPhoto();
                          setFormIsMinor(value === '' ? null : value === 'minor');
                          setFormGuardianAuth(false);
                          setFormProfile(value === 'adult' ? 'Adulto' : value === 'minor' ? 'Menor de edad' : 'Persona');
                        }}
                      >
                        <option value="">Elige una</option>
                        <option value="adult">Mayor de edad</option>
                        <option value="minor">Menor de 18 años, o no lo sé</option>
                      </SelectField>
                    )}
                    <Field
                      label="Nombre o alias"
                      hint={
                        formDirection === 'found'
                          ? 'Si no lo sabes, escribe algo que lo identifique, como «señora de blusa roja».'
                          : formKind === 'person' && formIsMinor === false
                            ? 'Se publica cuando el equipo aprueba el reporte.'
                            : undefined
                      }
                    >
                      {(p) => <input {...p} required minLength={2} maxLength={120} className="pub-input" value={formName} onChange={(e) => setFormName(e.target.value)} />}
                    </Field>
                    {formKind === 'pet' && (
                      <Field label="¿Qué animal es?" hint="Por ejemplo: perro mestizo, gata siamesa.">
                        {(p) => <input {...p} required className="pub-input" value={formProfile} onChange={(e) => setFormProfile(e.target.value)} />}
                      </Field>
                    )}
                    <Field
                      label="Descripción"
                      hint={formKind === 'pet' ? 'Pelaje, color y tamaño.' : 'Estatura, contextura, cabello y edad aproximada.'}
                    >
                      {(p) => <textarea {...p} required minLength={10} maxLength={1000} className="pub-input" value={formDesc} onChange={(e) => setFormDesc(e.target.value)} />}
                    </Field>

                    {canAttachPhoto && (
                    <div className="pub-field">
                      <p className="pub-label">Foto (opcional)</p>
                      <p className="pub-hint">
                        {formKind === 'person'
                          ? 'No la mostramos en la lista pública. Quitamos la ubicación escondida antes de enviarla.'
                          : 'Se muestra en el reporte. Quitamos la ubicación escondida antes de enviarla.'}
                      </p>
                      {formPhotoUrl && (
                        <img src={formPhotoUrl} alt="Foto elegida" style={{ width: '10rem', aspectRatio: 1, objectFit: 'cover', borderRadius: 'var(--pub-r-control)' }} />
                      )}
                      <div className="pub-row">
                        <FileButton label={formPhotoName ? 'Cambiar foto' : 'Agregar foto'} onChange={(e) => handlePhotoUpload(e, 'form')} />
                        {formPhotoUrl && (
                          <button type="button" className="pub-link" onClick={clearPhoto}>Quitar foto</button>
                        )}
                      </div>
                      {aiEnabled && isReviewer && formKind === 'pet' && formPhotoUrl && (
                        <More summary="Describirla con inteligencia artificial">
                          <div className="pub-stack">
                            <p className="pub-prose">Envía la foto a Google para que sugiera la descripción. Reemplaza lo que ya escribiste; revísalo después.</p>
                            <Check
                              checked={photoConsent}
                              disabled={photoAnalyzing}
                              onChange={(e) => setPhotoConsent(e.target.checked)}
                              label="Revisé que en la foto solo sale la mascota, sin personas ni datos, y autorizo enviarla a Google."
                            />
                            <div>
                              <Button variant="quiet" busy={photoAnalyzing} disabled={!photoConsent && !photoAnalyzing} onClick={() => !photoAnalyzing && handleAnalyzeFormPhoto()}>
                                {photoAnalyzing ? 'Analizando…' : 'Enviar foto y describir'}
                              </Button>
                            </div>
                          </div>
                        </More>
                      )}
                      {photoTip && <p role="status">Para comprobar después: {photoTip}</p>}
                    </div>
                    )}

                    <More summary="Agregar edad, ropa y señas (opcional)">
                      <div className="pub-stack" style={{ gap: 'var(--pub-s5)', paddingTop: 'var(--pub-s3)' }}>
                        <Field label="Edad aproximada">
                          {(p) => <input {...p} className="pub-input" value={formAge} onChange={(e) => setFormAge(e.target.value)} />}
                        </Field>
                        <Field label="Ropa, collar o accesorios">
                          {(p) => <input {...p} className="pub-input" value={formClothing} onChange={(e) => setFormClothing(e.target.value)} />}
                        </Field>
                        <Field label="Tatuajes, cicatrices o manchas visibles" hint={formIsMinor ? undefined : 'Esto se publica. Lo que quieras guardar en secreto va más abajo.'}>
                          {(p) => <input {...p} className="pub-input" value={formMarks} onChange={(e) => setFormMarks(e.target.value)} />}
                        </Field>
                      </div>
                    </More>
                  </section>

                  <section className="pub-stack" style={{ gap: 'var(--pub-s5)' }}>
                    <h3 className="pub-h2">{formDirection === 'missing' ? 'Dónde se le vio por última vez' : 'Dónde le encontraste'}</h3>
                    <div className="pub-pair">
                      <SelectField label="Provincia" required value={formProvince} onChange={(e) => setFormProvince(e.target.value)}>
<option value="">Elige una</option>
{ECUADOR_PROVINCES.map((o) => <option key={o} value={o}>{o}</option>)}
</SelectField>
                      <Field label="Cantón">
                        {(p) => <input {...p} required className="pub-input" value={formCanton} onChange={(e) => setFormCanton(e.target.value)} />}
                      </Field>
                    </div>
                    <Field label="Zona aproximada" hint={formIsMinor ? 'No escribas la dirección de una casa.' : 'Se publica. No escribas la dirección de una casa.'}>
                      {(p) => <input {...p} required className="pub-input" value={formZone} onChange={(e) => setFormZone(e.target.value)} />}
                    </Field>
                    <Field label="Fecha">
                      {(p) => <input {...p} type="date" required max={today()} className="pub-input" value={formSeen} onChange={(e) => setFormSeen(e.target.value)} />}
                    </Field>
                  </section>

                  <section className="pub-stack" style={{ gap: 'var(--pub-s5)' }}>
                    <h3 className="pub-h2">Solo para el equipo</h3>
                    <p className="pub-prose">Esto se guarda cifrado y no se publica.</p>
                    <Field
                      label="Un detalle secreto (recomendado)"
                      hint={
                        formKind === 'pet'
                          ? 'Sirve para descubrir reclamos falsos. Por ejemplo: número de microchip, veterinaria o una seña escondida.'
                          : 'Sirve para descubrir reclamos falsos. Por ejemplo: un apodo familiar o una seña que no se ve. No pongas datos médicos, direcciones ni documentos.'
                      }
                    >
                      {(p) => <textarea {...p} className="pub-input" style={{ minHeight: '6rem' }} value={formSecret} onChange={(e) => setFormSecret(e.target.value)} />}
                    </Field>
                    <Field label="Tu nombre">
                      {(p) => <input {...p} required minLength={3} autoComplete="name" className="pub-input" value={formReporterName} onChange={(e) => setFormReporterName(e.target.value)} />}
                    </Field>
                    <Field label="Tu teléfono o correo">
                      {(p) => <input {...p} required minLength={6} className="pub-input" value={formReporterContact} onChange={(e) => setFormReporterContact(e.target.value)} />}
                    </Field>
                    <div className="pub-stack">
                      {formKind === 'person' && formIsMinor && (
                        <Check required checked={formGuardianAuth} onChange={(e) => setFormGuardianAuth(e.target.checked)} label="Confirmo que soy representante legal o autoridad autorizada para reportar a este menor." />
                      )}
                      <Check required checked={formConsent} onChange={(e) => setFormConsent(e.target.checked)} label="Autorizo el tratamiento privado de estos datos únicamente para ayudar a la reunificación conforme a la LOPDP Ecuador." />
                    </div>
                  </section>

                  <div className="pub-stack">
                    <LegalLine />
                    <div role="alert"><FieldError id="reu-form-error">{formError}</FieldError></div>
                    <div>
                      <Button type="submit" busy={formSubmitting}>{formSubmitting ? 'Enviando…' : 'Enviar para revisión'}</Button>
                    </div>
                  </div>
                </>
              )}
            </form>
          </>
        )}

        {view === 'claim' && claimTarget && (
          <>
            {back('case', 'Volver al reporte')}
            <form className="pub-stack" style={{ gap: 'var(--pub-s5)' }} onSubmit={handleSubmitClaim}>
              <div className="pub-stack">
                <h2 className="pub-h1" tabIndex={-1}>Pide una verificación</h2>
                <p>Sobre {shownName(claimTarget)}, reporte {claimTarget.case_code}.</p>
                <p className="pub-prose">
                  {claimTarget.is_minor
                    ? 'Es menor de edad: ninguna entrega se hace por mensajes. Un revisor coordina solo a través de la Dinapen o la autoridad competente, con cédula y en persona.'
                    : 'No compartimos el teléfono ni la dirección de quien hizo el reporte. Cuéntanos algo que solo tú sepas para que una persona del equipo compruebe tu vínculo.'}
                </p>
              </div>
              <SelectField label="¿Qué relación tienes?" value={claimRelation} onChange={(e) => setClaimRelation(e.target.value)}>
{RELATIONS.map((o) => <option key={o} value={o}>{o}</option>)}
</SelectField>
              <Field
                label="Un detalle que solo tú sabes"
                hint={
                  claimTarget.subject_kind === 'pet'
                    ? 'Por ejemplo: número de microchip, veterinaria, una seña escondida o lo que dice la placa.'
                    : 'Por ejemplo: un apodo familiar o una seña que no se ve. No pongas datos médicos, direcciones ni documentos.'
                }
              >
                {(p) => <textarea {...p} required minLength={10} maxLength={600} className="pub-input" value={claimProof} onChange={(e) => setClaimProof(e.target.value)} />}
              </Field>
              <Field label="Tu nombre completo">
                {(p) => <input {...p} required minLength={3} autoComplete="name" className="pub-input" value={claimName} onChange={(e) => setClaimName(e.target.value)} />}
              </Field>
              <Field label="Tu teléfono o correo">
                {(p) => <input {...p} required minLength={6} className="pub-input" value={claimContact} onChange={(e) => setClaimContact(e.target.value)} />}
              </Field>
              <div className="pub-stack">
                <Check required checked={claimIdAgreed} onChange={(e) => setClaimIdAgreed(e.target.checked)} label="Acepto presentar mi documento de identidad en persona (y respaldo legal si corresponde) antes de cualquier entrega." />
                <Check required checked={claimConsent} onChange={(e) => setClaimConsent(e.target.checked)} label="Autorizo el uso confidencial de esta información solo para verificar mi solicitud (LOPDP Ecuador)." />
              </div>
              <LegalLine />
              <div role="alert"><FieldError id="reu-claim-error">{claimError}</FieldError></div>
              <div><Button type="submit" busy={claimSubmitting}>{claimSubmitting ? 'Enviando…' : 'Enviar solicitud'}</Button></div>
            </form>
          </>
        )}

        {view === 'done' && done && (
          <>
            <div className="pub-stack" role="status">
              <h2 className="pub-h1" tabIndex={-1}>{done.kind === 'case' ? 'Guardamos tu reporte' : 'Guardamos tu solicitud'}</h2>
              <p>Anota este código. Te sirve para identificarlo:</p>
              <p className="pub-code" style={{ fontSize: 'min(2.25rem, 7vw)' }}>{done.code}</p>
              <p className="pub-prose">
                {done.kind === 'case'
                  ? 'Una persona del equipo lo revisa. Si es de un menor de edad, no se publica. Tu contacto y el detalle secreto no se publican.'
                  : 'Una persona del equipo compara tu detalle con el del reporte. No publicamos tu contacto.'}{' '}
                No sabemos cuánto tardará. Si hay peligro, llama al 911.
              </p>
            </div>
            <div className="pub-row">
              <Button onClick={() => { openUnfiltered('status'); setLookup(done.code); setLookedUp(done.code); }}>Ver cómo va</Button>
              <button type="button" className="pub-link" onClick={() => go('start')}>Volver al inicio</button>
            </div>
          </>
        )}

        {view === 'status' && (
          <>
            {back('start', 'Volver')}
            <h2 className="pub-h1" tabIndex={-1}>Cómo va mi reporte</h2>
            <form className="pub-stack" onSubmit={(e) => { e.preventDefault(); setLookedUp(lookup); }}>
              <Field label="Código" hint="Es el que te dimos al enviar tu reporte o solicitud. Empieza con REU o VER.">
                {(p) => <input {...p} required autoCapitalize="characters" autoComplete="off" className="pub-input" value={lookup} onChange={(e) => setLookup(e.target.value)} />}
              </Field>
              <div><Button type="submit">Ver estado</Button></div>
            </form>
            <div aria-live="polite">
              {code && loading && <Skeleton rows={1} />}
              {code && !loading && loadError && <LoadError what="el estado" onRetry={loadData} />}
              {code && !loading && !loadError && foundCase && (
                <div className="pub-stack">
                  <h3 className="pub-h2">{shownName(foundCase)}</h3>
                  <CaseState status={foundCase.status} />
                  <p>{CASE_NEXT[foundCase.status]}</p>
                  {isPublic(foundCase) && (
                    <div><button type="button" className="pub-link" onClick={() => openCase(foundCase.id, 'status')}>Abrir el reporte</button></div>
                  )}
                </div>
              )}
              {code && !loading && !loadError && foundClaim && (
                <div className="pub-stack">
                  <h3 className="pub-h2">Solicitud sobre {foundClaim.case_display_name.replace(DEMO, '')}</h3>
                  <ClaimState status={foundClaim.status} />
                  {foundClaim.reviewer_note && <p>{foundClaim.reviewer_note}</p>}
                  {foundClaim.is_minor && <p>La entrega se hace solo con la Dinapen o la autoridad competente.</p>}
                </div>
              )}
              {code && !loading && !loadError && !foundCase && !foundClaim && (
                <p>No encontramos ese código entre los reportes publicados. Puede estar en revisión, o ser privado por tratarse de un menor de edad. Revisa también las letras y los números.</p>
              )}
            </div>
          </>
        )}

        {view === 'team' && canModerate && (
          <>
            {back('start', 'Volver')}
            <div className="pub-stack">
              <h2 className="pub-h1" tabIndex={-1}>Revisión del equipo</h2>
              <p>{pendingTotal === 0 ? 'No hay nada por revisar.' : pendingTotal === 1 ? 'Hay 1 cosa por revisar.' : `Hay ${pendingTotal} cosas por revisar.`}</p>
            </div>
            {loadError && <LoadError what="la revisión" onRetry={loadData} />}
            {loading && cases.length === 0 && <Skeleton />}

            <section className="pub-stack">
              <h3 className="pub-h2">Solicitudes de entrega</h3>
              {claims.length === 0 ? (
                <p className="pub-soft">Aún no hay solicitudes.</p>
              ) : (
                <ul className="pub-list">
                  {[...claims].sort((a, b) => Number(b.status === 'pending_verification') - Number(a.status === 'pending_verification')).map((clm) => (
                    <li className="pub-item" key={clm.id} style={{ paddingBlock: 'var(--pub-s4)' }}>
                      <div className="pub-stack" style={{ gap: 'var(--pub-s2)' }}>
                        <h4 className="pub-item__title">{clm.case_display_name.replace(DEMO, '')}</h4>
                        <ClaimState status={clm.status} />
                        <p className="pub-item__meta">
                          Dice ser: {clm.relationship_type}. Solicitud {clm.claim_code}, reporte {clm.case_code}, {dayText(clm.created_at)}
                          {clm.is_minor ? ' Requiere Dinapen o autoridad.' : ''}
                        </p>
                        {clm.reviewer_note && <p>{clm.reviewer_note}</p>}
                        {(clm.status === 'pending_verification' || clm.status === 'more_proof_needed') && (
                          <form
                            className="pub-stack"
                            onSubmit={(e) => { e.preventDefault(); void handleReviewClaim(clm.id, 'authorize_supervised', new FormData(e.currentTarget)); }}
                          >
                            {clm.is_minor && (
                              <fieldset className="pub-stack" style={{ gap: 'var(--pub-s2)' }}>
                                <legend className="pub-label">Comprobaciones en persona</legend>
                                <Check required name="identity" label="Verifiqué la identidad con un documento." />
                                <Check required name="relationship" label="Comprobé el vínculo familiar." />
                                <Check required name="authority" label="La Dinapen o la autoridad competente está presente." />
                              </fieldset>
                            )}
                            <div className="pub-item__actions">
                              <Button type="submit" compact>Autorizar encuentro supervisado</Button>
                              {clm.status === 'pending_verification' && (
                                <Button compact variant="quiet" onClick={() => handleReviewClaim(clm.id, 'more_proof_needed')}>Pedir más pruebas</Button>
                              )}
                              <button type="button" className="pub-link" onClick={() => handleReviewClaim(clm.id, 'reject')}>Rechazar</button>
                            </div>
                          </form>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="pub-stack">
              <h3 className="pub-h2">Reportes nuevos</h3>
              {pendingCases.length === 0 ? (
                <p className="pub-soft">Ninguno por revisar.</p>
              ) : (
                <ul className="pub-list">{pendingCases.map((c) => caseRow(c, 'team'))}</ul>
              )}
            </section>

            <section className="pub-stack">
              <h3 className="pub-h2">Reportes que se parecen</h3>
              {matches.length === 0 ? (
                <p className="pub-soft">Aún no hay. Abre un reporte y elige «Buscar otros reportes que se parezcan».</p>
              ) : (
                <ul className="pub-list">{matches.map((m) => matchBlock(m, true))}</ul>
              )}
            </section>

            <More summary={<>Todos los reportes ({cases.length})</>}>
              <ul className="pub-list">{cases.map((c) => caseRow(c, 'team'))}</ul>
            </More>
            {summary && <p className="pub-soft">{summary.reunited} reunidos de {summary.total_cases} reportes.</p>}
          </>
        )}
      </div>
    </div>
  );
}
