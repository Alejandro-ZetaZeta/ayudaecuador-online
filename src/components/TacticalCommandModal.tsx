import { useEffect, useMemo, useRef, useState } from 'react';
import {
  INTEGRATION_CONNECTORS,
  TACTICAL_ROLES,
  type IntegrationConnectorSpec,
  type TacticalRoleId,
} from '../data/tacticalCatalog';
import type { PreviewCenter } from '../types/sitedeck';
import { CENTER_STATUS } from './centerWords';
import { Actions, Button, Dialog, Empty, Facts, More, OutLink, Section, Status, TextField } from './ui/admin';

interface TacticalCommandModalProps {
  open: boolean;
  /** Secciones del panel, para saltar a una. */
  views: { label: string; hash: string }[];
  onClose: () => void;
  centers: PreviewCenter[];
  activeRole: TacticalRoleId;
  onSelectRole: (role: TacticalRoleId) => void;
  onFocusCenter: (center: PreviewCenter, openDrawer: boolean) => void;
  onSelectProvince: (province: string) => void;
  onNavigateSection: (
    section:
      | 'sitedeck'
      | 'reunification'
      | 'ai'
      | 'integrations'
      | 'playbook'
      | 'folders'
      | 'schema'
      | 'routes'
      | 'plan'
  ) => void;
  onInspectConnector: (connector: IntegrationConnectorSpec) => void;
  onOpenPrivacy: () => void;
}

const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export default function TacticalCommandModal({
  open,
  views,
  onClose,
  centers,
  activeRole,
  onSelectRole,
  onFocusCenter,
  onSelectProvince,
  onNavigateSection,
  onInspectConnector,
  onOpenPrivacy,
}: TacticalCommandModalProps) {
  const [query, setQuery] = useState('');
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const timer = window.setTimeout(() => formRef.current?.querySelector('input')?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  const provinces = useMemo(
    () => Array.from(new Set(centers.map((c) => c.province))).sort(),
    [centers]
  );

  const q = plain(query.trim());

  const matchedCenters = useMemo(() => {
    if (!q) return [];
    return centers.filter((c) =>
      plain(`${c.name} ${c.province} ${c.canton} ${c.needs.map((n) => n.item_name).join(' ')} ${c.accepted_items?.join(' ') ?? ''}`).includes(q)
    );
  }, [centers, q]);

  const matchedRoles = useMemo(() => {
    if (!q) return TACTICAL_ROLES;
    return TACTICAL_ROLES.filter((r) =>
      plain(`${r.id} ${r.title} ${r.scopeLock} ${r.actions.map((a) => `${a.label} ${a.endpoint}`).join(' ')}`).includes(q)
    );
  }, [q]);

  const matchedConnectors = useMemo(() => {
    if (!q) return INTEGRATION_CONNECTORS;
    return INTEGRATION_CONNECTORS.filter((c) =>
      plain(`${c.name} ${c.protocol} ${c.endpoint} ${c.summary}`).includes(q)
    );
  }, [q]);

  const matchedViews = views.filter((v) => plain(v.label).includes(q));
  const matchedProvinces = q ? provinces.filter((p) => plain(p).includes(q)) : provinces;
  const shownCenters = matchedCenters.slice(0, 8);

  const goView = (hash: string) => { onClose(); window.location.hash = hash; };
  const goCenter = (c: PreviewCenter) => { onFocusCenter(c, true); onNavigateSection('sitedeck'); onClose(); };
  const goProvince = (p: string) => { onSelectProvince(p); onNavigateSection('sitedeck'); onClose(); };

  const roles = (
    <ul className="adm-list" aria-label="Roles">
      {matchedRoles.map((role) => (
        <li key={role.id} className="adm-row">
          <button type="button" className="adm-row__head" onClick={() => { onSelectRole(role.id); onNavigateSection('playbook'); onClose(); }}>
            <span className="adm-row__text"><span className="adm-row__title">{role.title}</span><span className="adm-row__meta">{role.actions.length} acciones. {role.id}</span></span>
            {activeRole === role.id && <span className="adm-row__aside"><Status tone="info">En uso</Status></span>}
          </button>
        </li>
      ))}
    </ul>
  );
  const connectors = (
    <ul className="adm-list" aria-label="Conectores">
      {matchedConnectors.map((conn) => (
        <li key={conn.id} className="adm-row">
          <button type="button" className="adm-row__head" onClick={() => { onInspectConnector(conn); onClose(); }}>
            <span className="adm-row__text"><span className="adm-row__title">{conn.name}</span><span className="adm-row__meta break-all">{conn.endpoint}</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
  const nothing = q && !matchedViews.length && !matchedCenters.length && !matchedProvinces.length && !matchedRoles.length && !matchedConnectors.length;

  return (
    <Dialog open={open} onClose={onClose} title="Buscar" width="44rem">
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          if (!q) return;
          if (matchedViews[0]) goView(matchedViews[0].hash);
          else if (matchedCenters[0]) goCenter(matchedCenters[0]);
          else if (matchedProvinces[0]) goProvince(matchedProvinces[0]);
        }}
      >
        <TextField label="Centro, ciudad, artículo o sección" type="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      </form>

      {nothing && <Empty title="Nada coincide">Prueba con una ciudad o el nombre de un centro.</Empty>}

      {matchedCenters.length > 0 && (
        <Section title={`Centros (${matchedCenters.length})`}>
          <ul className="adm-list">
            {shownCenters.map((c) => (
              <li key={c.slug} className="adm-row">
                <button type="button" className="adm-row__head" onClick={() => goCenter(c)}>
                  <span className="adm-row__text"><span className="adm-row__title">{c.name}</span><span className="adm-row__meta">{c.canton}, {c.province}</span></span>
                  <span className="adm-row__aside"><Status tone={CENTER_STATUS[c.operational_status][1]}>{CENTER_STATUS[c.operational_status][0]}</Status></span>
                </button>
              </li>
            ))}
          </ul>
          {matchedCenters.length > shownCenters.length && <p className="pub-soft">Escribe más para acercarte al que buscas.</p>}
        </Section>
      )}

      {matchedProvinces.length > 0 && (
        <Section title="Centros por provincia">
          <div className="adm-choices">
            {!q && <button type="button" className="adm-choice" onClick={() => goProvince('')}>Todo el país</button>}
            {matchedProvinces.map((p) => <button key={p} type="button" className="adm-choice" onClick={() => goProvince(p)}>{p}</button>)}
          </div>
        </Section>
      )}

      {matchedViews.length > 0 && (
        <Section title="Secciones">
          <div className="adm-choices">
            {matchedViews.map((v) => <button key={v.hash} type="button" className="adm-choice" onClick={() => goView(v.hash)}>{v.label}</button>)}
          </div>
        </Section>
      )}

      {q ? (
        <>
          {matchedRoles.length > 0 && <Section title="Roles">{roles}</Section>}
          {matchedConnectors.length > 0 && <Section title="Conectores">{connectors}</Section>}
        </>
      ) : (
        <div>
          <More summary="Ver el panel con otro rol">{roles}</More>
          <More summary="Conectores">{connectors}</More>
          <More summary="Documentación y reglas de seguridad">
            <p>Los manuales están en la carpeta <code>/docs/</code> del repositorio, con licencia <OutLink href="https://github.com/the-shop/mitnc">MITNC-1.0</OutLink>.</p>
            <Facts items={[
              ['DOCUMENTACION_COLABORADORES.md', 'Guía para ciudadanos, periodistas y desarrolladores'],
              ['INTEGRACIONES_Y_CONECTORES.md', 'Recetas para n8n, Sheets, QGIS, CAP-XML, SRI MCP y Paquidermus .lnd'],
              ['ROLES_ACCIONES_AGENTICAS.md', 'Alcance de cada rol, condiciones previas y revisión humana obligatoria'],
              ['/api/v1/agent-playbook.json', 'Contrato vivo que puede consultar cualquier agente MCP'],
            ]} />
            <ul className="grid gap-2 list-disc pl-6">
              <li>Ningún agente de IA ni conector aprueba centros automáticamente.</li>
              <li>Toda dirección externa pasa por UrlGuard (HTTPS 443 y control DNS contra SSRF).</li>
              <li>Los feeds públicos jamás exponen RUC, cédulas, correos ni IPs.</li>
              <li>Cifrado AES-256 en Laravel para datos identificativos y purga a los 90 días.</li>
              <li>Bitácora inmutable audit_logs con triggers SQL.</li>
            </ul>
            <Actions>
              <Button variant="quiet" compact onClick={() => { onNavigateSection('playbook'); onClose(); }}>Acciones por rol</Button>
              <Button variant="quiet" compact onClick={() => { onNavigateSection('integrations'); onClose(); }}>Conectores</Button>
              <button type="button" className="pub-link" onClick={() => { onClose(); onOpenPrivacy(); }}>Privacidad y derechos ARCO+</button>
            </Actions>
          </More>
        </div>
      )}
    </Dialog>
  );
}
