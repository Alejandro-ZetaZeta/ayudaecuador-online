import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Paperclip, Plus } from 'lucide-react';
import type { TacticalRoleId } from '../data/tacticalCatalog';
import { ECUADOR_PROVINCES } from '../types/sitedeck';
import { place } from './centerWords';
import {
  Actions, Button, Dialog, Empty, Facts, Fields, List, LoadError, More, Notice, Page, Row, Section, SelectField, Skeleton, Status, TextField,
  type Tone,
} from './ui/admin';
import { curatorAuthHeaders } from '../lib/curatorSession';
import ConsentCheck from './ui/ConsentCheck';

type EntityStatus = 'pendiente' | 'en_revision' | 'verificado' | 'rechazado' | 'suspendido';
type GovSector = 'publico' | 'privado' | 'ong' | 'ciudadano';

interface EntityDoc {
  doc_type: 'ruc' | 'nombramiento' | 'acta_constitucion' | 'carta_aval' | 'cedula_gestor' | 'otro';
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
}

interface EntityApp {
  id: string;
  code: string;
  name: string;
  sector: GovSector;
  ruc_masked: string;
  province: string;
  canton: string;
  address_line: string;
  representative_display: string;
  documents: EntityDoc[];
  status: EntityStatus;
  assigned_manager_code: string | null;
  assigned_manager_label: string | null;
  review_note: string | null;
  reviewed_by_role: string | null;
  created_at: string;
}

interface AuditEntry {
  seq: number;
  id: string;
  timestamp: string;
  actor_role: string;
  actor_label: string;
  ip_masked: string;
  user_agent: string;
  action: string;
  target_type: string;
  target_id: string;
  note: string;
  entry_hash: string;
}

const STATUS_LABELS: Record<EntityStatus, string> = {
  pendiente: 'Pendiente',
  en_revision: 'En revisión',
  verificado: 'Verificado',
  rechazado: 'Rechazado',
  suspendido: 'Suspendido',
};

const STATUS_TONE: Record<EntityStatus, Tone> = {
  pendiente: 'warn', en_revision: 'info', verificado: 'success', rechazado: 'neutral', suspendido: 'danger',
};

const DOC_LABELS: Record<EntityDoc['doc_type'], string> = {
  ruc: 'RUC',
  acta_constitucion: 'Acta de constitución',
  nombramiento: 'Nombramiento',
  carta_aval: 'Carta aval del municipio o la parroquia',
  cedula_gestor: 'Identidad de quien gestiona',
  otro: 'Otro',
};

const SECTOR_LABELS: Record<GovSector, string> = {
  publico: 'Pública (municipio, prefectura)',
  privado: 'Empresa',
  ong: 'Fundación u ONG',
  ciudadano: 'Voluntarios o parroquia',
};

const ADMIN_ROLES = new Set<TacticalRoleId>(['super_admin', 'coordinator', 'official_media']);

async function hashFileSha256(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default function GovernanceHub({ activeRole }: { activeRole: TacticalRoleId }) {
  const [formOpen, setFormOpen] = useState(false);
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading');
  const [formNotice, setFormNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [entities, setEntities] = useState<EntityApp[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [chainValid, setChainValid] = useState<{ valid: boolean; total: number; head_hash: string } | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [managerDrafts, setManagerDrafts] = useState<Record<string, string>>({});

  // Registration form
  const [name, setName] = useState('');
  const [sector, setSector] = useState<GovSector>('ong');
  const [rucOrId, setRucOrId] = useState('');
  const [province, setProvince] = useState('');
  const [canton, setCanton] = useState('');
  const [address, setAddress] = useState('');
  const [repName, setRepName] = useState('');
  const [privateContact, setPrivateContact] = useState('');
  const [consent, setConsent] = useState(false);
  const [docs, setDocs] = useState<EntityDoc[]>([]);
  const [docType, setDocType] = useState<EntityDoc['doc_type']>('ruc');
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = ADMIN_ROLES.has(activeRole);

  const loadAll = useCallback(async () => {
    try {
      const [entRes, audRes] = await Promise.all([
        fetch('/api/v1/governance/entities'),
        fetch('/api/v1/audit?limit=60'),
      ]);
      if (entRes.ok) {
        const d = (await entRes.json()) as { entities?: EntityApp[] };
        setEntities(d.entities || []);
      }
      if (audRes.ok) {
        const d = (await audRes.json()) as {
          chain?: { valid: boolean; total: number; head_hash: string };
          entries?: AuditEntry[];
        };
        if (d.chain) setChainValid(d.chain);
        setAuditEntries(d.entries || []);
      }
      setLoad(entRes.ok ? 'ready' : 'error');
    } catch {
      setLoad((prev) => (prev === 'ready' ? prev : 'error'));
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const sha256 = await hashFileSha256(file);
      setDocs((prev) => [
        ...prev.slice(0, 5),
        {
          doc_type: docType,
          file_name: file.name,
          mime_type: file.type || 'application/octet-stream',
          size_bytes: file.size,
          sha256,
        },
      ]);
      setFormNotice(null);
    } catch {
      setFormNotice({ ok: false, text: 'No pudimos leer el archivo. Prueba con otro.' });
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormNotice(null);
    try {
      const key = `ent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await fetch('/api/v1/governance/entities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify({
          name,
          sector,
          ruc_or_id: rucOrId,
          province,
          canton: canton || province,
          address_line: address,
          representative_name: repName,
          private_contact: privateContact,
          documents: docs,
          lopdp_consent_accepted: consent,
        }),
      });
      const d = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setFormNotice({ ok: false, text: d.error || 'No se pudo registrar la entidad.' });
      } else {
        setFormOpen(false);
        setNotice({ ok: true, text: d.message || 'Solicitud enviada. Queda pendiente de revisión.' });
        setName('');
        setRucOrId('');
        setCanton('');
        setAddress('');
        setRepName('');
        setPrivateContact('');
        setDocs([]);
        setConsent(false);
        void loadAll();
      }
    } catch {
      setFormNotice({ ok: false, text: 'Sin conexión para enviar la solicitud en este momento.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (id: string, nextStatus: EntityStatus) => {
    const res = await fetch(`/api/v1/governance/entities/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        status: nextStatus,
        note: `Revisión operativa -> ${STATUS_LABELS[nextStatus]}.`,
      }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      setNotice({ ok: false, text: d.error || 'No autorizado para cambiar este estado.' });
      return;
    }
    setNotice({ ok: true, text: `Estado: ${STATUS_LABELS[nextStatus].toLowerCase()}.` });
    void loadAll();
  };

  const handleAssignManager = async (id: string) => {
    const label = (managerDrafts[id] || '').trim();
    if (label.length < 3) {
      setNotice({ ok: false, text: 'Escribe el nombre de quien va a gestionar el centro.' });
      return;
    }
    const res = await fetch(`/api/v1/governance/entities/${encodeURIComponent(id)}/assign-manager`, {
      method: 'POST',
      headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ manager_label: label }),
    });
    const d = (await res.json()) as { error?: string };
    if (!res.ok) {
      setNotice({ ok: false, text: d.error || 'Solo las entidades verificadas pueden tener gestor.' });
      return;
    }
    setManagerDrafts((prev) => ({ ...prev, [id]: '' }));
    setNotice({ ok: true, text: 'Gestor asignado.' });
    void loadAll();
  };

  return (
    <Page>
      {notice && <Notice tone={notice.ok ? 'success' : 'danger'} title={notice.text} live="status" />}
      <Section
        hint="Una entidad necesita documentos y aprobación antes de operar un centro o recibir donaciones."
        actions={<Button icon={Plus} onClick={() => { setFormNotice(null); setFormOpen(true); }}>Registrar entidad</Button>}
      >
        {load === 'loading' && <Skeleton rows={3} />}
        {load === 'error' && <LoadError what="las entidades" onRetry={() => { setLoad('loading'); void loadAll(); }} />}
        {load === 'ready' && entities.length === 0 && <Empty title="No hay solicitudes de entidades">Las nuevas solicitudes aparecerán aquí para revisarlas.</Empty>}
        {entities.length > 0 && !isAdmin && <p className="pub-soft">Solo puedes leer. Aprueban los coordinadores, los medios acreditados y el súper administrador.</p>}
        {entities.length > 0 && (
          <List label="Entidades">
            {entities.map((ent) => (
              <Row
                key={ent.id}
                title={ent.name}
                meta={`${SECTOR_LABELS[ent.sector]}. ${place(ent.canton, ent.province)}`}
                aside={<Status tone={STATUS_TONE[ent.status]}>{STATUS_LABELS[ent.status]}</Status>}
              >
                <Facts items={[
                  ['Responsable', ent.representative_display],
                  ['Dirección', ent.address_line],
                  ['RUC o cédula', ent.ruc_masked],
                  ['Documentos', ent.documents.map((d) => `${DOC_LABELS[d.doc_type]}: ${d.file_name}`).join('. ') || 'No adjuntó ninguno'],
                  ['Gestor', ent.assigned_manager_code && `${ent.assigned_manager_label} (${ent.assigned_manager_code})`],
                  ['Nota de revisión', ent.review_note],
                  ['Código', ent.code],
                ]} />
                {isAdmin && (
                  <Actions>
                    {(ent.status === 'pendiente' || ent.status === 'en_revision' || ent.status === 'suspendido') && <Button compact onClick={() => void handleStatusChange(ent.id, 'verificado')}>Aprobar</Button>}
                    {ent.status === 'pendiente' && <Button variant="quiet" compact onClick={() => void handleStatusChange(ent.id, 'en_revision')}>Pasar a revisión</Button>}
                    {ent.status !== 'rechazado' && ent.status !== 'verificado' && <Button variant="quiet" compact onClick={() => void handleStatusChange(ent.id, 'rechazado')}>Rechazar</Button>}
                    {ent.status === 'verificado' && <Button variant="quiet" compact onClick={() => void handleStatusChange(ent.id, 'suspendido')}>Suspender</Button>}
                  </Actions>
                )}
                {isAdmin && ent.status === 'verificado' && (
                  <div className="adm-bar">
                    <TextField label="Asignar gestor del centro" value={managerDrafts[ent.id] || ''} onChange={(e) => setManagerDrafts((prev) => ({ ...prev, [ent.id]: e.target.value }))} />
                    <Button variant="quiet" onClick={() => void handleAssignManager(ent.id)}>Asignar</Button>
                  </div>
                )}
              </Row>
            ))}
          </List>
        )}
      </Section>

      <div>
        <More summary={`Registro de cambios${chainValid ? ` (${chainValid.total})` : ''}`}>
          {chainValid && (chainValid.valid
            ? <p><Status tone="success">Nadie ha alterado el registro</Status></p>
            : <Notice tone="danger" title="El registro no cuadra: alguna entrada fue alterada" />)}
          {auditEntries.length === 0 ? <p>{chainValid ? 'Todavía no hay cambios registrados.' : 'Entra con tu credencial para ver los cambios.'}</p> : (
            <List label="Cambios">
              {auditEntries.map((entry) => (
                <Row
                  key={entry.id}
                  title={entry.note}
                  meta={`${entry.actor_label}. ${new Date(entry.timestamp).toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Guayaquil' })}`}
                >
                  <Facts items={[
                    ['Acción', entry.action], ['Sobre', entry.target_id], ['Rol', entry.actor_role], ['IP (oculta en parte)', entry.ip_masked],
                    ['Entrada', entry.id], ['Huella', <span className="break-all">{entry.entry_hash}</span>],
                  ]} />
                </Row>
              ))}
            </List>
          )}
        </More>
      </div>

      <Dialog open={formOpen} onClose={() => setFormOpen(false)} title="Registrar una entidad" width="44rem">
        <form onSubmit={handleSubmit} className="adm-section">
          <Fields two>
            <div className="adm-wide"><TextField label="Nombre de la entidad" required value={name} onChange={(e) => setName(e.target.value)} /></div>
            <SelectField label="Tipo" value={sector} onChange={(e) => setSector(e.target.value as GovSector)}>
              {(Object.keys(SECTOR_LABELS) as GovSector[]).map((k) => <option key={k} value={k}>{SECTOR_LABELS[k]}</option>)}
            </SelectField>
            <TextField label="RUC o cédula" hint="Se guarda oculto en parte." required inputMode="numeric" value={rucOrId} onChange={(e) => setRucOrId(e.target.value)} />
            <SelectField label="Provincia" required value={province} onChange={(e) => setProvince(e.target.value)}>
              <option value="">Elige una</option>
              {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
            </SelectField>
            <TextField label="Cantón (opcional)" value={canton} onChange={(e) => setCanton(e.target.value)} />
            <div className="adm-wide"><TextField label="Dirección del centro" hint="Con una referencia y el horario." required value={address} onChange={(e) => setAddress(e.target.value)} /></div>
            <TextField label="Persona responsable" required value={repName} onChange={(e) => setRepName(e.target.value)} />
            <TextField label="Contacto" hint="Privado: se guarda cifrado y no se publica." required value={privateContact} onChange={(e) => setPrivateContact(e.target.value)} />
          </Fields>
          <h3 className="pub-h3">Documentos</h3>
          <p className="pub-soft">El archivo no se sube: se queda en tu equipo. Aquí solo se guarda su nombre y su huella digital, para comprobarlo después.</p>
          <div className="adm-bar">
            <SelectField label="Tipo de documento" value={docType} onChange={(e) => setDocType(e.target.value as EntityDoc['doc_type'])}>
              {(['ruc', 'acta_constitucion', 'nombramiento', 'carta_aval', 'cedula_gestor'] as const).map((d) => <option key={d} value={d}>{DOC_LABELS[d]}</option>)}
            </SelectField>
            <label className="pub-btn pub-btn--quiet">
              <Paperclip size={22} aria-hidden="true" /> Elegir archivo
              <input type="file" accept=".pdf,image/*" onChange={handleFilePick} className="pub-sr" />
            </label>
          </div>
          {docs.length > 0 && (
            <List label="Documentos elegidos">
              {docs.map((d, i) => <Row key={`${d.sha256}-${i}`} title={DOC_LABELS[d.doc_type]} meta={d.file_name} />)}
            </List>
          )}
          {formNotice && <Notice tone={formNotice.ok ? 'success' : 'danger'} title={formNotice.text} live="alert" />}
          <ConsentCheck use="comprobar la entidad y contactarla" checked={consent} onChange={setConsent} />
          <Actions><Button type="submit" busy={submitting}>{submitting ? 'Enviando…' : 'Enviar solicitud'}</Button></Actions>
        </form>
      </Dialog>
    </Page>
  );
}
