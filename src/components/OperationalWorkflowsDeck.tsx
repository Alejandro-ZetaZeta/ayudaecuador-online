import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Megaphone,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import type {
  OfficialBulletinItem,
  PendingCenterRequest,
  PreviewCenter,
  PreviewNeed,
} from '../types/sitedeck';

interface OperationalWorkflowsDeckProps {
  centers: PreviewCenter[];
  pendingRequests: PendingCenterRequest[];
  bulletins: OfficialBulletinItem[];
  onSubmitPendingRequest: (req: PendingCenterRequest) => void;
  onUpdatePendingRequest: (id: string, patch: Partial<PendingCenterRequest>) => void;
  onApproveCenter: (req: PendingCenterRequest) => void;
  onRejectCenter: (id: string) => void;
  onPublishBulletin: (bulletin: OfficialBulletinItem) => void;
  onUpdateCenterStatus: (slug: string, status: PreviewCenter['operational_status']) => void;
  onAddCenterNeeds: (slug: string, needs: PreviewNeed[]) => void;
  onOpenPrivacy: () => void;
}

const PROVINCE_CENTROID_DEFAULTS: Record<string, { canton: string; lat: number; lng: number }> = {
  Manabí: { canton: 'Manta', lat: -0.9621, lng: -80.7127 },
  Guayas: { canton: 'Samborondón', lat: -1.9612, lng: -79.7254 },
  Pichincha: { canton: 'Cayambe', lat: 0.0439, lng: -78.1452 },
  Cotopaxi: { canton: 'Salcedo', lat: -1.0455, lng: -78.5906 },
  Esmeraldas: { canton: 'Atacames', lat: 0.8692, lng: -79.8453 },
  Azuay: { canton: 'Gualaceo', lat: -2.8924, lng: -78.7782 },
};

export default function OperationalWorkflowsDeck({
  centers,
  pendingRequests,
  bulletins,
  onSubmitPendingRequest,
  onUpdatePendingRequest,
  onApproveCenter,
  onRejectCenter,
  onPublishBulletin,
  onUpdateCenterStatus,
  onAddCenterNeeds,
  onOpenPrivacy,
}: OperationalWorkflowsDeckProps) {
  const [activeTab, setActiveTab] = useState<'rbac' | 'apply' | 'bulletins'>('rbac');
  const [activeRole, setActiveRole] = useState<'super_admin' | 'official_media' | 'center_admin'>(
    'super_admin'
  );

  // 3-Step Registration State
  const [applyStep, setApplyStep] = useState<1 | 2 | 3>(1);
  const [regName, setRegName] = useState('');
  const [regType, setRegType] = useState('ong');
  const [regRuc, setRegRuc] = useState('1792468310001');
  const [regRepName, setRegRepName] = useState('');
  const [regIdCheck, setRegIdCheck] = useState<{
    valid: boolean;
    type: string;
    province_name: string | null;
    reason: string;
    source: string;
  } | null>(null);
  const [regCheckingId, setRegCheckingId] = useState(false);

  const [regProvince, setRegProvince] = useState('Manabí');
  const [regCanton, setRegCanton] = useState('Manta');
  const [regAddress, setRegAddress] = useState('');
  const [regHours, setRegHours] = useState('L-D 08h00 a 18h00');
  const [regLat, setRegLat] = useState('-0.9621');
  const [regLng, setRegLng] = useState('-80.7127');
  const [regEvidence, setRegEvidence] = useState(
    'Carta institucional firmada, registro RUC activo y foto de espacio de bodega.'
  );
  const [regConsent, setRegConsent] = useState(false);
  const [regNotice, setRegNotice] = useState<string | null>(null);

  // super_admin async state
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rbacMessage, setRbacMessage] = useState<string | null>(null);

  // official_media bulletin state
  const [mediaTier, setMediaTier] = useState<'nacional' | 'provincial' | 'cantonal'>('provincial');
  const [mediaScope, setMediaScope] = useState('Manabí');
  const [mediaOrg, setMediaOrg] = useState('Radio Oficial Manabí 94.5 FM');
  const [bulSeverity, setBulSeverity] = useState<'informativo' | 'alerta' | 'urgente'>('alerta');
  const [bulTitle, setBulTitle] = useState('');
  const [bulBody, setBulBody] = useState('');

  // center_admin / coordinator state
  const [managedSlug, setManagedSlug] = useState(centers[0]?.slug || '');
  const [coordNote, setCoordNote] = useState(
    'Turno tarde: necesitamos 60 bidones de agua 20L urgente y 25 kits de primeros auxilios. Ropa ya está cubierta.'
  );
  const [coordLoading, setCoordLoading] = useState(false);
  const [coordResultMsg, setCoordResultMsg] = useState<string | null>(null);

  const managedCenter = centers.find((c) => c.slug === managedSlug) || centers[0];

  const handleValidateRegId = async () => {
    setRegCheckingId(true);
    try {
      const res = await fetch('/api/public/validate-ecuador-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: regRuc }),
      });
      const data = await res.json();
      if (res.ok && data.local_validation) {
        setRegIdCheck({
          valid: Boolean(data.local_validation.valid),
          type: data.local_validation.type,
          province_name: data.local_validation.province_name,
          reason: data.local_validation.reason,
          source: data.source,
        });
      }
    } finally {
      setRegCheckingId(false);
    }
  };

  const handleProvincePick = (prov: string) => {
    setRegProvince(prov);
    const d = PROVINCE_CENTROID_DEFAULTS[prov];
    if (d) {
      setRegCanton(d.canton);
      setRegLat(String(d.lat));
      setRegLng(String(d.lng));
    }
  };

  const handleSubmitRegistration = (e: React.FormEvent) => {
    e.preventDefault();
    if (!regConsent) {
      setRegNotice('Debes aceptar el consentimiento informado LOPDP del Ecuador en el Paso 3.');
      setApplyStep(3);
      return;
    }
    const lat = Number(regLat);
    const lng = Number(regLng);
    if (!regName.trim() || !regAddress.trim() || Number.isNaN(lat) || Number.isNaN(lng)) {
      setRegNotice('Completa nombre, dirección y coordenadas válidas dentro de Ecuador.');
      return;
    }
    if (lat < -5.2 || lat > 1.6 || lng < -92 || lng > -75) {
      setRegNotice('Las coordenadas deben estar dentro de Ecuador continental o Galápagos.');
      return;
    }

    const newReq: PendingCenterRequest = {
      id: `req-${Date.now()}`,
      name: regName.trim(),
      entity_type: regType,
      ruc_or_id: regRuc.replace(/\D+/g, '') || '1792468310001',
      province: regProvince,
      canton: regCanton.trim() || regProvince,
      address_line: regAddress.trim(),
      operating_hours: regHours.trim() || 'L-D 08h00 a 18h00',
      latitude: lat,
      longitude: lng,
      representative_name: regRepName.trim() || 'Representante institucional',
      evidence_note: regEvidence.trim(),
      submitted_at: 'Recién enviado (LOPDP OK)',
    };

    onSubmitPendingRequest(newReq);
    setRegName('');
    setRegAddress('');
    setRegRepName('');
    setRegConsent(false);
    setApplyStep(1);
    setRegNotice('Postulación cifrada ingresada en cola de super_admin (status: pending). Cámbiala o apruébala en la Consola Operativa.');
    setActiveTab('rbac');
    setActiveRole('super_admin');
  };

  const handleAdminSriCheck = async (req: PendingCenterRequest) => {
    setBusyId(req.id);
    setRbacMessage(null);
    try {
      const res = await fetch('/api/public/validate-ecuador-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: req.ruc_or_id }),
      });
      const data = await res.json();
      if (res.ok && data.local_validation) {
        onUpdatePendingRequest(req.id, {
          sri_check: {
            valid: Boolean(data.local_validation.valid),
            type: data.local_validation.type,
            reason: data.local_validation.reason,
            source: data.source,
          },
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleAdminGeminiTriage = async (req: PendingCenterRequest) => {
    setBusyId(req.id);
    setRbacMessage(null);
    try {
      const res = await fetch('/api/ai/triage-entity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: req.name,
          entity_type: req.entity_type,
          ruc_or_id: req.ruc_or_id,
          province: req.province,
          canton: req.canton,
          address_line: req.address_line,
          latitude: req.latitude,
          longitude: req.longitude,
          evidence_text: req.evidence_note,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRbacMessage(data.error || 'No se pudo ejecutar el triaje IA.');
        return;
      }
      onUpdatePendingRequest(req.id, {
        ai_triage: {
          risk_level: data.result.risk_level,
          suggested_action: data.result.suggested_action,
          geo_coherence: data.result.geo_coherence,
          audit_note_draft: data.result.audit_note_draft,
          latency_ms: data.latency_ms,
        },
      });
    } catch {
      setRbacMessage('Error de conexión con Gemini API.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePublishOfficialBulletin = (e: React.FormEvent) => {
    e.preventDefault();
    if (bulTitle.trim().length < 5 || bulBody.trim().length < 10) return;

    const scopeLabel =
      mediaTier === 'nacional'
        ? 'Todo Ecuador'
        : mediaTier === 'provincial'
        ? mediaScope
        : `${mediaScope} (Cantonal)`;

    onPublishBulletin({
      id: `bul-${Date.now()}`,
      media_tier: mediaTier,
      scope_label: scopeLabel,
      organization: mediaOrg.trim() || 'Medio Oficial Verificado',
      severity: bulSeverity,
      title: bulTitle.trim(),
      body: bulBody.trim(),
      published_at: 'Ahora mismo',
    });
    setBulTitle('');
    setBulBody('');
    setRbacMessage(`Boletín publicado dentro de capa ${mediaTier} (${scopeLabel}).`);
  };

  const handleCoordinatorExtractAndApply = async () => {
    if (!managedCenter) return;
    setCoordLoading(true);
    setCoordResultMsg(null);
    try {
      const res = await fetch('/api/ai/extract-needs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: coordNote }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCoordResultMsg(data.error || 'No se pudo analizar la nota de campo.');
        return;
      }
      const needs: PreviewNeed[] = (data.result?.needs || []).map(
        (n: {
          category?: string;
          item_name?: string;
          urgency?: string;
          quantity_needed?: string;
        }) => ({
          category: ([
            'agua',
            'alimentos',
            'medicina',
            'ropa',
            'voluntarios',
            'logistica',
            'rescate',
            'energia',
            'albergue',
            'saneamiento',
            'salud_mental',
            'conectividad',
            'veterinaria',
          ].includes(String(n.category))
            ? n.category
            : 'logistica') as PreviewNeed['category'],
          item_name: String(n.item_name || 'Insumo prioritario'),
          urgency: (['critica', 'alta', 'media', 'cubierta'].includes(String(n.urgency))
            ? n.urgency
            : 'alta') as PreviewNeed['urgency'],
          quantity_needed: String(n.quantity_needed || 'Por confirmar'),
        })
      );
      if (needs.length > 0) {
        onAddCenterNeeds(managedCenter.slug, needs);
      }
      if (
        data.result?.suggested_operational_status &&
        ['activo', 'saturado', 'cerrado_temporal'].includes(data.result.suggested_operational_status)
      ) {
        onUpdateCenterStatus(managedCenter.slug, data.result.suggested_operational_status);
      }
      setCoordResultMsg(
        `Aplicados ${needs.length} ítems extraídos por Gemini a ${managedCenter.name}. Mapa y gráficos actualizados.`
      );
    } catch {
      setCoordResultMsg('Error de conexión con el extractor IA.');
    } finally {
      setCoordLoading(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        {/* Deck Header & Mode Switcher */}
        <div className="px-5 py-4 border-b border-stone-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="text-xs text-stone-500">
              Flujo completo Laravel + MariaDB · Validación Ecuador + Medios por Capas + Backoffice
            </div>
            <h3 className="text-base font-bold text-stone-950 mt-0.5">
              Consola Operativa RBAC, Postulación 3 Pasos y Boletines Oficiales
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('rbac')}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer whitespace-nowrap ${
                activeTab === 'rbac' ? 'bg-white text-stone-950 shadow-sm' : 'text-stone-600'
              }`}
            >
              Consola RBAC ({pendingRequests.length} pend.)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('apply')}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer whitespace-nowrap ${
                activeTab === 'apply' ? 'bg-white text-stone-950 shadow-sm' : 'text-stone-600'
              }`}
            >
              Postular Centro (3 Pasos)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bulletins')}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer whitespace-nowrap ${
                activeTab === 'bulletins' ? 'bg-white text-stone-950 shadow-sm' : 'text-stone-600'
              }`}
            >
              Boletines Oficiales ({bulletins.length})
            </button>
          </div>
        </div>

        {/* TAB 1: Interactive RBAC Console */}
        {activeTab === 'rbac' && (
          <div className="p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-100">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-stone-500 mr-1">Simular rol activo:</span>
                {(
                  [
                    { id: 'super_admin', label: 'super_admin (Auditar y Verificar)' },
                    { id: 'official_media', label: 'official_media (Capas)' },
                    { id: 'center_admin', label: 'center_admin / coordinator' },
                  ] as const
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveRole(r.id)}
                    className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer transition-colors ${
                      activeRole === r.id
                        ? 'border-stone-900 bg-stone-900 text-white'
                        : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              {rbacMessage && (
                <span className="text-xs font-medium text-emerald-800">{rbacMessage}</span>
              )}
            </div>

            {activeRole === 'super_admin' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-stone-900">
                    Bandeja de Postulaciones Pendientes ({pendingRequests.length})
                  </span>
                  <span className="text-stone-500">
                    Al aprobar, el centro aparece inmediatamente en el Mapa Google y feeds públicos
                  </span>
                </div>

                {pendingRequests.length === 0 ? (
                  <div className="p-5 rounded-lg border border-stone-200 bg-stone-50 text-xs text-stone-600">
                    Bandeja limpia. Usa la pestaña <strong>Postular Centro (3 Pasos)</strong> para crear una nueva solicitud de prueba.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pendingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="rounded-xl border border-stone-200 p-4 space-y-3 bg-stone-50/40"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="text-xs text-stone-500">
                              {req.province} · {req.canton} · {req.entity_type} · RUC/ID:{' '}
                              <span className="font-mono text-stone-900">{req.ruc_or_id}</span>
                            </div>
                            <h4 className="text-sm font-bold text-stone-950">{req.name}</h4>
                            <p className="text-xs text-stone-600 mt-0.5">
                              {req.address_line} · Rep: {req.representative_name} ({req.submitted_at})
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleAdminSriCheck(req)}
                              disabled={busyId === req.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:bg-stone-100 cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                              <span>Validar RUC/SRI</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdminGeminiTriage(req)}
                              disabled={busyId === req.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 cursor-pointer"
                            >
                              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{busyId === req.id ? 'Evaluando...' : 'IA Triaje'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onApproveCenter(req);
                                setRbacMessage(`Centro "${req.name}" verificado y publicado en el mapa.`);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Aprobar y Publicar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRejectCenter(req.id)}
                              className="px-2.5 py-1.5 rounded-md border border-stone-300 bg-white text-xs font-medium text-stone-600 hover:text-red-700 cursor-pointer"
                            >
                              Rechazar
                            </button>
                          </div>
                        </div>

                        <div className="text-xs text-stone-600">{req.evidence_note}</div>

                        {(req.sri_check || req.ai_triage) && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-stone-200 text-xs">
                            {req.sri_check && (
                              <div className="rounded-lg bg-white border border-stone-200 p-3 space-y-1">
                                <div className="font-semibold text-stone-900">
                                  Verificación RUC/ID ({req.sri_check.source})
                                </div>
                                <div
                                  className={
                                    req.sri_check.valid
                                      ? 'text-emerald-700 font-semibold'
                                      : 'text-red-700 font-semibold'
                                  }
                                >
                                  {req.sri_check.valid ? 'Estructura válida' : 'Inválido'} ·{' '}
                                  <span className="font-mono">{req.sri_check.type}</span>
                                </div>
                                <div className="text-stone-600">{req.sri_check.reason}</div>
                              </div>
                            )}
                            {req.ai_triage && (
                              <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-3 space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="font-semibold text-stone-900">
                                    Copiloto Gemini ({req.ai_triage.suggested_action})
                                  </span>
                                  <span className="font-mono text-stone-500 tabular-nums">
                                    {req.ai_triage.latency_ms} ms
                                  </span>
                                </div>
                                <div className="text-stone-700">{req.ai_triage.geo_coherence}</div>
                                <div className="text-stone-600">{req.ai_triage.audit_note_draft}</div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeRole === 'official_media' && (
              <form onSubmit={handlePublishOfficialBulletin} className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                <div className="lg:col-span-6 space-y-3">
                  <div className="font-bold text-stone-900">
                    Emitir Boletín Oficial con Alcance Acotado por Capa (media_tier)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label htmlFor="om-tier" className="block text-stone-600 mb-1">
                        Capa (media_tier)
                      </label>
                      <select
                        id="om-tier"
                        value={mediaTier}
                        onChange={(e) =>
                          setMediaTier(e.target.value as 'nacional' | 'provincial' | 'cantonal')
                        }
                        className="w-full rounded-lg border border-stone-300 px-2.5 py-2 bg-white"
                      >
                        <option value="nacional">nacional</option>
                        <option value="provincial">provincial</option>
                        <option value="cantonal">cantonal</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="om-scope" className="block text-stone-600 mb-1">
                        Jurisdicción asignada
                      </label>
                      <input
                        id="om-scope"
                        value={mediaTier === 'nacional' ? 'Todo Ecuador' : mediaScope}
                        disabled={mediaTier === 'nacional'}
                        onChange={(e) => setMediaScope(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 px-2.5 py-2 bg-white disabled:bg-stone-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="om-sev" className="block text-stone-600 mb-1">
                        Severidad
                      </label>
                      <select
                        id="om-sev"
                        value={bulSeverity}
                        onChange={(e) =>
                          setBulSeverity(e.target.value as 'informativo' | 'alerta' | 'urgente')
                        }
                        className="w-full rounded-lg border border-stone-300 px-2.5 py-2 bg-white"
                      >
                        <option value="informativo">informativo</option>
                        <option value="alerta">alerta</option>
                        <option value="urgente">urgente</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="om-org" className="block text-stone-600 mb-1">
                      Medio u organismo acreditado
                    </label>
                    <input
                      id="om-org"
                      value={mediaOrg}
                      onChange={(e) => setMediaOrg(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="om-title" className="block text-stone-600 mb-1">
                      Titular del boletín
                    </label>
                    <input
                      id="om-title"
                      required
                      minLength={5}
                      value={bulTitle}
                      onChange={(e) => setBulTitle(e.target.value)}
                      placeholder="Ej: Punto de acopio Portoviejo amplía horario hasta las 21h00"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="om-body" className="block text-stone-600 mb-1">
                      Cuerpo verificado
                    </label>
                    <textarea
                      id="om-body"
                      required
                      minLength={10}
                      rows={3}
                      value={bulBody}
                      onChange={(e) => setBulBody(e.target.value)}
                      placeholder="Instrucciones verificadas para donantes y transportistas solidarios..."
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 cursor-pointer"
                  >
                    <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Publicar Boletín en Capa {mediaTier}</span>
                  </button>
                </div>

                <div className="lg:col-span-6 space-y-2.5 border-t lg:border-t-0 lg:border-l border-stone-200 pt-4 lg:pt-0 lg:pl-5">
                  <div className="font-bold text-stone-900">
                    Boletines publicados recientemente ({bulletins.length})
                  </div>
                  <div className="divide-y divide-stone-100 max-h-[300px] overflow-y-auto">
                    {bulletins.map((b) => (
                      <div key={b.id} className="py-2.5 space-y-1">
                        <div className="text-stone-500">
                          <span className="font-mono font-semibold text-stone-800">{b.media_tier}</span>{' '}
                          · {b.scope_label} ·{' '}
                          <span
                            className={
                              b.severity === 'urgente'
                                ? 'text-red-700 font-semibold'
                                : b.severity === 'alerta'
                                ? 'text-amber-700 font-semibold'
                                : 'text-stone-700'
                            }
                          >
                            {b.severity}
                          </span>
                        </div>
                        <div className="font-bold text-stone-950">{b.title}</div>
                        <p className="text-stone-700 leading-relaxed">{b.body}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </form>
            )}

            {activeRole === 'center_admin' && managedCenter && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
                <div className="lg:col-span-5 space-y-3">
                  <label htmlFor="ca-center" className="block font-bold text-stone-900">
                    Centro verificado administrado (scope center_id)
                  </label>
                  <select
                    id="ca-center"
                    value={managedCenter.slug}
                    onChange={(e) => setManagedSlug(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white text-stone-900"
                  >
                    {centers.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name} ({c.canton})
                      </option>
                    ))}
                  </select>

                  <div className="space-y-1.5">
                    <div className="font-medium text-stone-700">
                      Cambiar estado operativo (actualiza pin del Mapa Google e invalida caché):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['activo', 'saturado', 'cerrado_temporal'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => onUpdateCenterStatus(managedCenter.slug, st)}
                          className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                            managedCenter.operational_status === st
                              ? 'border-stone-900 bg-stone-900 text-white'
                              : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 space-y-3 border-t lg:border-t-0 lg:border-l border-stone-200 pt-4 lg:pt-0 lg:pl-5">
                  <label htmlFor="ca-note" className="block font-bold text-stone-900">
                    Extractor IA de campo (WhatsApp / Radio → Inventario en vivo)
                  </label>
                  <textarea
                    id="ca-note"
                    rows={3}
                    value={coordNote}
                    onChange={(e) => setCoordNote(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white text-stone-900"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleCoordinatorExtractAndApply}
                      disabled={coordLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-900 text-white font-semibold hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {coordLoading ? 'Extrayendo con Gemini...' : 'Extraer y Aplicar al Mapa'}
                      </span>
                    </button>
                    {coordResultMsg && (
                      <span className="text-emerald-800 font-medium">{coordResultMsg}</span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Functional 3-Step Registration Stepper */}
        {activeTab === 'apply' && (
          <form onSubmit={handleSubmitRegistration} className="p-5 space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-2">
              {([
                { step: 1 as const, title: '1. Entidad y RUC/Cédula' },
                { step: 2 as const, title: '2. Ubicación en Ecuador' },
                { step: 3 as const, title: '3. Respaldo Privado' },
              ]).map((item) => (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setApplyStep(item.step)}
                  className={`py-2 px-3 rounded-lg text-left font-semibold cursor-pointer ${
                    applyStep === item.step
                      ? 'bg-stone-900 text-white'
                      : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                  }`}
                >
                  {item.title}
                </button>
              ))}
            </div>

            {regNotice && (
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-900">
                {regNotice}
              </div>
            )}

            {applyStep === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="reg-name" className="block font-medium text-stone-700 mb-1">
                    Nombre oficial del centro o entidad
                  </label>
                  <input
                    id="reg-name"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Ej: Casa Comunal La Pradera · Manta"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="reg-type" className="block font-medium text-stone-700 mb-1">
                    Tipo de organización
                  </label>
                  <select
                    id="reg-type"
                    value={regType}
                    onChange={(e) => setRegType(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                  >
                    <option value="ong">ONG / Fundación</option>
                    <option value="municipio">Municipio / GAD</option>
                    <option value="iglesia">Iglesia / Parroquia</option>
                    <option value="universidad">Universidad</option>
                    <option value="colectivo_ciudadano">Colectivo Ciudadano</option>
                    <option value="empresa_privada">Empresa Privada</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-rep" className="block font-medium text-stone-700 mb-1">
                    Representante responsable
                  </label>
                  <input
                    id="reg-rep"
                    value={regRepName}
                    onChange={(e) => setRegRepName(e.target.value)}
                    placeholder="Nombre y apellido"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="reg-ruc" className="block font-medium text-stone-700 mb-1">
                    RUC (13 dígitos) o Cédula ecuatoriana (10 dígitos)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      id="reg-ruc"
                      required
                      value={regRuc}
                      onChange={(e) => {
                        setRegRuc(e.target.value);
                        setRegIdCheck(null);
                      }}
                      className="flex-1 min-w-[200px] rounded-lg border border-stone-300 px-3 py-2 font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleValidateRegId}
                      disabled={regCheckingId}
                      className="px-3 py-2 rounded-lg border border-stone-300 bg-stone-50 font-semibold text-stone-800 hover:bg-stone-100 cursor-pointer"
                    >
                      {regCheckingId ? 'Verificando...' : 'Verificar RUC / Cédula'}
                    </button>
                  </div>
                  {regIdCheck && (
                    <div
                      className={`mt-2 p-2.5 rounded-lg border ${
                        regIdCheck.valid
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-red-200 bg-red-50 text-red-900'
                      }`}
                    >
                      <strong>{regIdCheck.valid ? 'Válido' : 'Inválido'}</strong> ·{' '}
                      <span className="font-mono">{regIdCheck.type}</span>
                      {regIdCheck.province_name ? ` · Provincia origen: ${regIdCheck.province_name}` : ''} —{' '}
                      {regIdCheck.reason}
                    </div>
                  )}
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setApplyStep(2)}
                    className="px-4 py-2 rounded-lg bg-stone-900 text-white font-semibold cursor-pointer"
                  >
                    Continuar a Ubicación
                  </button>
                </div>
              </div>
            )}

            {applyStep === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="reg-prov" className="block font-medium text-stone-700 mb-1">
                    Provincia
                  </label>
                  <select
                    id="reg-prov"
                    value={regProvince}
                    onChange={(e) => handleProvincePick(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 bg-white"
                  >
                    {Object.keys(PROVINCE_CENTROID_DEFAULTS).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-canton" className="block font-medium text-stone-700 mb-1">
                    Cantón
                  </label>
                  <input
                    id="reg-canton"
                    value={regCanton}
                    onChange={(e) => setRegCanton(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="reg-addr" className="block font-medium text-stone-700 mb-1">
                    Dirección exacta y referencias
                  </label>
                  <input
                    id="reg-addr"
                    required
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    placeholder="Av. Principal y transversal"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="reg-lat" className="block font-medium text-stone-700 mb-1">
                    Latitud (Ecuador)
                  </label>
                  <input
                    id="reg-lat"
                    value={regLat}
                    onChange={(e) => setRegLat(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="reg-lng" className="block font-medium text-stone-700 mb-1">
                    Longitud (Ecuador)
                  </label>
                  <input
                    id="reg-lng"
                    value={regLng}
                    onChange={(e) => setRegLng(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="reg-hours" className="block font-medium text-stone-700 mb-1">
                    Horario de atención
                  </label>
                  <input
                    id="reg-hours"
                    value={regHours}
                    onChange={(e) => setRegHours(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2 flex justify-between">
                  <button
                    type="button"
                    onClick={() => setApplyStep(1)}
                    className="px-4 py-2 rounded-lg border border-stone-300 font-semibold cursor-pointer"
                  >
                    Atrás
                  </button>
                  <button
                    type="button"
                    onClick={() => setApplyStep(3)}
                    className="px-4 py-2 rounded-lg bg-stone-900 text-white font-semibold cursor-pointer"
                  >
                    Continuar a Respaldo
                  </button>
                </div>
              </div>
            )}

            {applyStep === 3 && (
              <div className="space-y-3">
                <div className="border border-dashed border-stone-300 rounded-xl p-4 bg-stone-50 space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-stone-900">
                    <FileCheck2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                    <span>Respaldo institucional (bóveda cifrada private_docs en Laravel)</span>
                  </div>
                  <textarea
                    rows={2}
                    value={regEvidence}
                    onChange={(e) => setRegEvidence(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2"
                  />
                </div>
                <label className="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3 text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regConsent}
                    onChange={(e) => setRegConsent(e.target.checked)}
                    className="mt-0.5 rounded border-stone-300 text-emerald-700"
                  />
                  <span>
                    Autorizo bajo la{' '}
                    <button
                      type="button"
                      onClick={onOpenPrivacy}
                      className="font-semibold text-emerald-800 underline cursor-pointer"
                    >
                      LOPDP del Ecuador
                    </button>{' '}
                    el cifrado AES-256 y verificación del RUC/cédula y datos de contacto del representante (nunca expuestos en feeds públicos).
                  </span>
                </label>
                <div className="flex justify-between">
                  <button
                    type="button"
                    onClick={() => setApplyStep(2)}
                    className="px-4 py-2 rounded-lg border border-stone-300 font-semibold cursor-pointer"
                  >
                    Atrás
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-lg bg-emerald-700 text-white font-bold hover:bg-emerald-800 cursor-pointer"
                  >
                    Enviar Postulación a Cola super_admin
                  </button>
                </div>
              </div>
            )}
          </form>
        )}

        {/* TAB 3: Official Bulletins Feed */}
        {activeTab === 'bulletins' && (
          <div className="p-5 divide-y divide-stone-100 text-xs">
            {bulletins.map((b) => (
              <div key={b.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-stone-500">
                  <span>
                    <strong className="font-mono text-stone-900">{b.media_tier}</strong> · {b.scope_label} ·{' '}
                    {b.organization}
                  </span>
                  <span>
                    <span
                      className={
                        b.severity === 'urgente'
                          ? 'text-red-700 font-semibold'
                          : b.severity === 'alerta'
                          ? 'text-amber-700 font-semibold'
                          : 'text-stone-700'
                      }
                    >
                      {b.severity}
                    </span>{' '}
                    · {b.published_at}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-stone-950">{b.title}</h4>
                <p className="text-stone-700 leading-relaxed">{b.body}</p>
              </div>
            ))}
          </div>
        )}

        {/* Live Open Feeds Strip */}
        <div className="px-5 py-3 bg-stone-50 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600">
          <span className="font-medium text-stone-800">Endpoints abiertos activos en este servidor:</span>
          <div className="flex flex-wrap items-center gap-3 font-mono">
            <a
              href="/api/public/centers"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-stone-950 underline"
            >
              <span>/api/public/centers</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            <a
              href="/api/v1/public/centers.geojson"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-stone-950 underline"
            >
              <span>centers.geojson</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            <a
              href="/api/v1/public/centers.lnd"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-stone-950 underline"
            >
              <span>centers.lnd</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-stone-950 underline"
            >
              <span>openapi.json</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
