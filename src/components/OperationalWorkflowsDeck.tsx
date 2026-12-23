import { useState } from 'react';
import type {
  OfficialBulletinItem,
  PendingCenterRequest,
  PreviewCenter,
  PreviewNeed,
} from '../types/sitedeck';
import { CENTER_STATUS } from './centerWords';
import {
  Actions, Button, Check, Choices, Empty, Facts, Fields, List, More, Notice, OutLink, Page, Row, Section, SelectField, Status,
  TextAreaField, TextField,
} from './ui/admin';
import { curatorAuthHeaders } from '../lib/curatorSession';

interface OperationalWorkflowsDeckProps {
  /** La IA solo responde al equipo. */
  canUseAi: boolean;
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
  canUseAi,
}: OperationalWorkflowsDeckProps) {
  const [view, setView] = useState<'cola' | 'registrar' | 'centro' | 'avisos'>('cola');

  // 3-Step Registration State
  const [applyStep, setApplyStep] = useState<1 | 2 | 3>(1);
  const [regName, setRegName] = useState('');
  const [regType, setRegType] = useState('ong');
  const [regRuc, setRegRuc] = useState('');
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
  const [regHours, setRegHours] = useState('');
  const [regLat, setRegLat] = useState('-0.9621');
  const [regLng, setRegLng] = useState('-80.7127');
  const [regEvidence, setRegEvidence] = useState('');
  const [regConsent, setRegConsent] = useState(false);
  const [regNotice, setRegNotice] = useState<string | null>(null);

  // super_admin async state
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rbacMessage, setRbacMessage] = useState<string | null>(null);

  // official_media bulletin state
  const [mediaTier, setMediaTier] = useState<'nacional' | 'provincial' | 'cantonal'>('provincial');
  const [mediaScope, setMediaScope] = useState('Manabí');
  const [mediaOrg, setMediaOrg] = useState('');
  const [bulSeverity, setBulSeverity] = useState<'informativo' | 'alerta' | 'urgente'>('alerta');
  const [bulTitle, setBulTitle] = useState('');
  const [bulBody, setBulBody] = useState('');

  // center_admin / coordinator state
  const [managedSlug, setManagedSlug] = useState(centers[0]?.slug || '');
  const [coordNote, setCoordNote] = useState('');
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
      setRegNotice('Falta aceptar el uso de datos personales.');
      setApplyStep(3);
      return;
    }
    const lat = Number(regLat);
    const lng = Number(regLng);
    if (!regName.trim() || !regRuc.trim() || !regAddress.trim() || Number.isNaN(lat) || Number.isNaN(lng)) {
      setRegNotice('Completa el nombre, el RUC o la cédula, la dirección y el punto en el mapa.');
      return;
    }
    if (lat < -5.2 || lat > 1.6 || lng < -92 || lng > -75) {
      setRegNotice('El punto tiene que estar dentro de Ecuador.');
      return;
    }

    const newReq: PendingCenterRequest = {
      id: `req-${Date.now()}`,
      name: regName.trim(),
      entity_type: regType,
      ruc_or_id: regRuc.replace(/\D+/g, ''),
      province: regProvince,
      canton: regCanton.trim() || regProvince,
      address_line: regAddress.trim(),
      operating_hours: regHours.trim() || 'Por confirmar',
      latitude: lat,
      longitude: lng,
      representative_name: regRepName.trim() || 'Sin indicar',
      evidence_note: regEvidence.trim(),
      submitted_at: 'Recién enviada',
    };

    onSubmitPendingRequest(newReq);
    setRegName('');
    setRegAddress('');
    setRegRepName('');
    setRegConsent(false);
    setApplyStep(1);
    setRegNotice(null);
    setRegRuc('');
    setRegEvidence('');
    setRegIdCheck(null);
    setRbacMessage('La solicitud ya está en la lista por aprobar.');
    setView('cola');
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
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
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
        setRbacMessage(data.error || 'La IA no pudo revisar la solicitud.');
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
      setRbacMessage('No hay conexión con la IA.');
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
      organization: mediaOrg.trim() || 'Sin indicar',
      severity: bulSeverity,
      title: bulTitle.trim(),
      body: bulBody.trim(),
      published_at: 'Ahora mismo',
    });
    setBulTitle('');
    setBulBody('');
    setRbacMessage(`Agregamos el aviso para ${scopeLabel}.`);
  };

  const handleCoordinatorExtractAndApply = async () => {
    if (!managedCenter) return;
    setCoordLoading(true);
    setCoordResultMsg(null);
    try {
      const res = await fetch('/api/ai/extract-needs', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ rawText: coordNote }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCoordResultMsg(data.error || 'La IA no pudo leer la nota.');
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
        `Agregamos ${needs.length} necesidades a ${managedCenter.name}. Revísalas en su ficha.`
      );
    } catch {
      setCoordResultMsg('No hay conexión con la IA.');
    } finally {
      setCoordLoading(false);
    }
  };

  const goView = (next: typeof view) => {
    setView(next);
    setRbacMessage(null);
    setRegNotice(null);
  };

  return (
    <Page>
      <Section hint="Estos cambios se ven solo en esta pantalla. Todavía no se guardan en el servidor.">
        <Choices
          label="Qué quieres hacer"
          options={[
            { id: 'cola', label: `Por aprobar (${pendingRequests.length})` },
            { id: 'registrar', label: 'Registrar un centro' },
            { id: 'centro', label: 'Actualizar un centro' },
            { id: 'avisos', label: `Avisos (${bulletins.length})` },
          ]}
          value={view}
          onChange={goView}
        />
        {rbacMessage && <Notice tone="info" title={rbacMessage} live="status" />}
      </Section>

      {view === 'cola' && (pendingRequests.length === 0 ? (
        <Empty title="No hay solicitudes por aprobar" action={<Button variant="quiet" onClick={() => goView('registrar')}>Registrar un centro</Button>} />
      ) : (
        <List label="Solicitudes por aprobar">
          {pendingRequests.map((req) => (
            <Row key={req.id} title={req.name} meta={`${req.address_line}. ${req.canton}, ${req.province}`} aside={req.submitted_at} defaultOpen={pendingRequests.length === 1}>
              <Facts
                items={[
                  ['RUC o cédula', req.ruc_or_id],
                  ['Representante', req.representative_name],
                  ['Horario', req.operating_hours],
                  ['Respaldo', req.evidence_note],
                  ['Revisión del RUC', req.sri_check && <><Status tone={req.sri_check.valid ? 'success' : 'danger'}>{req.sri_check.valid ? 'Número válido' : 'Número no válido'}</Status> {req.sri_check.reason}</>],
                  ['Opinión de la IA', req.ai_triage && `${req.ai_triage.geo_coherence} ${req.ai_triage.audit_note_draft}`],
                ]}
              />
              <Actions>
                <Button
                  onClick={() => {
                    onApproveCenter(req);
                    setRbacMessage(`Aprobaste ${req.name}.`);
                  }}
                >
                  Aprobar
                </Button>
                <Button variant="quiet" onClick={() => onRejectCenter(req.id)}>Rechazar</Button>
                <button type="button" className="pub-link" disabled={busyId === req.id} onClick={() => handleAdminSriCheck(req)}>Comprobar el RUC</button>
                {canUseAi && <button type="button" className="pub-link" disabled={busyId === req.id} onClick={() => handleAdminGeminiTriage(req)}>{busyId === req.id ? 'Revisando…' : 'Pedir opinión a la IA'}</button>}
              </Actions>
            </Row>
          ))}
        </List>
      ))}

      {view === 'registrar' && (
        <Section title={`Paso ${applyStep} de 3: ${['la entidad', 'dónde queda', 'respaldo y permiso'][applyStep - 1]}`}>
          <form onSubmit={handleSubmitRegistration}>
            <Fields two>
              {regNotice && <div className="adm-wide"><Notice tone="warn" title={regNotice} live="alert" /></div>}
              {applyStep === 1 && (
                <>
                  <div className="adm-wide"><TextField label="Nombre del centro o la entidad" required value={regName} onChange={(e) => setRegName(e.target.value)} /></div>
                  <SelectField label="Tipo" value={regType} onChange={(e) => setRegType(e.target.value)}>
                    <option value="ong">ONG o fundación</option>
                    <option value="municipio">Municipio</option>
                    <option value="iglesia">Iglesia o parroquia</option>
                    <option value="universidad">Universidad</option>
                    <option value="colectivo_ciudadano">Grupo ciudadano</option>
                    <option value="empresa_privada">Empresa</option>
                  </SelectField>
                  <TextField label="Persona responsable" value={regRepName} onChange={(e) => setRegRepName(e.target.value)} />
                  <TextField
                    label="RUC o cédula"
                    inputMode="numeric"
                    required
                    value={regRuc}
                    error={regIdCheck && !regIdCheck.valid ? regIdCheck.reason : undefined}
                    onChange={(e) => {
                      setRegRuc(e.target.value);
                      setRegIdCheck(null);
                    }}
                  />
                  <div className="self-end">
                    <Button variant="quiet" busy={regCheckingId} onClick={() => !regCheckingId && regRuc.trim() && handleValidateRegId()}>{regCheckingId ? 'Comprobando…' : 'Comprobar'}</Button>
                    {regIdCheck?.valid && <> <Status tone="success">Número válido{regIdCheck.province_name && `, de ${regIdCheck.province_name}`}</Status></>}
                  </div>
                </>
              )}
              {applyStep === 2 && (
                <>
                  <SelectField label="Provincia" value={regProvince} onChange={(e) => handleProvincePick(e.target.value)}>
                    {Object.keys(PROVINCE_CENTROID_DEFAULTS).map((p) => <option key={p} value={p}>{p}</option>)}
                  </SelectField>
                  <TextField label="Cantón" value={regCanton} onChange={(e) => setRegCanton(e.target.value)} />
                  <div className="adm-wide"><TextField label="Dirección y referencia" required value={regAddress} onChange={(e) => setRegAddress(e.target.value)} /></div>
                  <div className="adm-wide"><TextField label="Horario" placeholder="Lunes a viernes, de 8:00 a 17:00" value={regHours} onChange={(e) => setRegHours(e.target.value)} /></div>
                  <TextField label="Latitud" hint="Empieza en el cantón. Corrígela con el punto exacto." inputMode="decimal" value={regLat} onChange={(e) => setRegLat(e.target.value)} />
                  <TextField label="Longitud" hint="La copias de Google Maps." inputMode="decimal" value={regLng} onChange={(e) => setRegLng(e.target.value)} />
                </>
              )}
              {applyStep === 3 && (
                <>
                  <div className="adm-wide"><TextAreaField label="Qué documentos lo respaldan" hint="Por ejemplo: carta firmada, RUC activo, foto de la bodega." value={regEvidence} onChange={(e) => setRegEvidence(e.target.value)} /></div>
                  <div className="adm-wide">
                    <Check
                      checked={regConsent}
                      onChange={(e) => setRegConsent(e.target.checked)}
                      label="Autorizo, según la LOPDP del Ecuador, el cifrado AES-256 y la verificación del RUC o la cédula y de los datos de contacto del representante. Nunca se publican."
                    />
                    <button type="button" className="pub-link" onClick={onOpenPrivacy}>Leer la política de privacidad</button>
                  </div>
                </>
              )}
              <div className="adm-wide adm-actions">
                {applyStep < 3
                  ? <Button key="next" onClick={() => setApplyStep((applyStep + 1) as 2 | 3)}>Continuar</Button>
                  : <Button key="send" type="submit">Enviar solicitud</Button>}
                {applyStep > 1 && <Button variant="quiet" onClick={() => setApplyStep((applyStep - 1) as 1 | 2)}>Atrás</Button>}
              </div>
            </Fields>
          </form>
        </Section>
      )}

      {view === 'centro' && managedCenter && (
        <Section>
          <Fields>
            <SelectField label="Centro" value={managedCenter.slug} onChange={(e) => setManagedSlug(e.target.value)}>
              {centers.map((c) => <option key={c.slug} value={c.slug}>{c.name} ({c.canton})</option>)}
            </SelectField>
            <div className="pub-field">
              <p className="pub-label">Cómo está ahora</p>
              <Choices
                label="Estado del centro"
                options={(['activo', 'saturado', 'cerrado_temporal'] as const).map((id) => ({ id, label: CENTER_STATUS[id][0] }))}
                value={managedCenter.operational_status as 'activo'}
                onChange={(next) => onUpdateCenterStatus(managedCenter.slug, next)}
              />
            </div>
            <TextAreaField
              label="Qué necesita"
              hint="Pega el mensaje de WhatsApp o de radio. La IA lo convierte en una lista."
              value={coordNote}
              onChange={(e) => setCoordNote(e.target.value)}
            />
            <div><Button busy={coordLoading} onClick={() => !coordLoading && coordNote.trim() && handleCoordinatorExtractAndApply()}>{coordLoading ? 'Leyendo…' : 'Agregar a la lista'}</Button></div>
            {coordResultMsg && <p role="status">{coordResultMsg}</p>}
          </Fields>
        </Section>
      )}

      {view === 'avisos' && (
        <>
          <Section>
            {bulletins.length === 0 ? <Empty title="Todavía no hay avisos" /> : (
              <List label="Avisos">
                {bulletins.map((b) => (
                  <Row
                    key={b.id}
                    title={b.title}
                    meta={`${b.scope_label} · ${b.organization} · ${b.published_at}`}
                    aside={<Status tone={b.severity === 'urgente' ? 'danger' : b.severity === 'alerta' ? 'warn' : 'info'}>{b.severity === 'urgente' ? 'Urgente' : b.severity === 'alerta' ? 'Alerta' : 'Informativo'}</Status>}
                  >
                    <p className="pub-prose">{b.body}</p>
                  </Row>
                ))}
              </List>
            )}
          </Section>
          <Section title="Escribir un aviso">
            <form onSubmit={handlePublishOfficialBulletin}>
              <Fields two>
                <div className="adm-wide"><TextField label="Título" required minLength={5} value={bulTitle} onChange={(e) => setBulTitle(e.target.value)} /></div>
                <div className="adm-wide"><TextAreaField label="Mensaje" required minLength={10} value={bulBody} onChange={(e) => setBulBody(e.target.value)} /></div>
                <SelectField label="Para quién" value={mediaTier} onChange={(e) => setMediaTier(e.target.value as typeof mediaTier)}>
                  <option value="nacional">Todo Ecuador</option>
                  <option value="provincial">Una provincia</option>
                  <option value="cantonal">Un cantón</option>
                </SelectField>
                {mediaTier !== 'nacional' && <TextField label={mediaTier === 'provincial' ? 'Provincia' : 'Cantón'} value={mediaScope} onChange={(e) => setMediaScope(e.target.value)} />}
                <SelectField label="Importancia" value={bulSeverity} onChange={(e) => setBulSeverity(e.target.value as typeof bulSeverity)}>
                  <option value="informativo">Informativo</option>
                  <option value="alerta">Alerta</option>
                  <option value="urgente">Urgente</option>
                </SelectField>
                <TextField label="Quién lo firma" value={mediaOrg} onChange={(e) => setMediaOrg(e.target.value)} />
                <div className="adm-wide"><Button type="submit">Agregar aviso</Button></div>
              </Fields>
            </form>
          </Section>
        </>
      )}

      <More summary="Datos abiertos de los centros">
        <Actions>
          <OutLink href="/api/public/centers">JSON</OutLink>
          <OutLink href="/api/v1/public/centers.geojson">GeoJSON</OutLink>
          <OutLink href="/api/v1/public/centers.lnd">.lnd</OutLink>
          <OutLink href="/api/v1/openapi.json">OpenAPI</OutLink>
        </Actions>
      </More>
    </Page>
  );
}
