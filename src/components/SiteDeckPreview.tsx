import FederatedPhoto from './FederatedPhoto';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, LocateFixed } from 'lucide-react';
import HumanitarianMapDeck from './HumanitarianMapDeck';
import IntelligenceReportsSection from './IntelligenceReportsSection';
import { CENTER_STATUS, URGENCY_WORDS } from './centerWords';
import MapDetailModal, { type MapModalSubject } from './MapDetailModal';
import OperationalWorkflowsDeck from './OperationalWorkflowsDeck';
import QrPosterModal from './QrPosterModal';
import {
  Actions, Button, Check, Choices, Empty, Facts, List, More, Notice, OutLink, Page, Row, Section, SelectField, Status, Tabs,
  TextField, Toolbar, type Tone,
} from './ui/admin';
import type { InfrastructureReport } from './InfrastructureReportsPanel';
import type { TacticalRoleId } from '../data/tacticalCatalog';
import { OFFICIAL_ASAMBLEA_CENTERS } from '../data/officialAsambleaCenters';
import { MTDH_2026_PDF_URL, OFFICIAL_MTDH_CENTERS } from '../data/officialMtdhCenters';
import {
  DONOR_ORIGINS,
  ENTITY_SECTOR_LABELS,
  INITIAL_BULLETINS,
  INITIAL_INTELLIGENCE_REPORTS,
  INITIAL_PENDING_REQUESTS,
  SECTOR_PRIORITY_ORDER,
  matchesCenterNeeds,
  sortCentersByHierarchy,
  type DonorOriginOption,
  type IntelligenceReportItem,
  type OfficialBulletinItem,
  type PendingCenterRequest,
  type PreviewCenter,
  type PreviewNeed,
} from '../types/sitedeck';
import { curatorAuthHeaders } from '../lib/curatorSession';

interface SiteDeckPreviewProps {
  quotaExceeded: boolean;
  onOpenPrivacy: () => void;
  selectedProvince: string;
  onSelectProvince: (province: string) => void;
  activeRole: TacticalRoleId;
  infrastructureReports?: InfrastructureReport[];
  externalFocusRequest?: { slug: string; openDrawer: boolean; nonce: number } | null;
  onCountsChange?: (counts: {
    centers: PreviewCenter[];
    pendingCenters: number;
    pendingReports: number;
  }) => void;
}

interface RouteMetricsState {
  centerSlug: string;
  originLabel: string;
  distanceKm: number;
  durationMinutes: number;
}

const CATEGORIES: { id: string; label: string }[] = [
  { id: '', label: 'Todo' },
  { id: 'agua', label: 'Agua' },
  { id: 'alimentos', label: 'Alimentos' },
  { id: 'medicina', label: 'Medicina' },
  { id: 'albergue', label: 'Albergue' },
  { id: 'saneamiento', label: 'Saneamiento' },
  { id: 'ropa', label: 'Ropa' },
  { id: 'rescate', label: 'Rescate' },
  { id: 'energia', label: 'Energía' },
  { id: 'conectividad', label: 'Conectividad' },
  { id: 'logistica', label: 'Logística' },
  { id: 'voluntarios', label: 'Voluntarios' },
  { id: 'salud_mental', label: 'Salud mental' },
  { id: 'veterinaria', label: 'Mascotas' },
];

export default function SiteDeckPreview({
  quotaExceeded,
  onOpenPrivacy,
  selectedProvince,
  onSelectProvince,
  activeRole,
  infrastructureReports = [],
  externalFocusRequest,
  onCountsChange,
}: SiteDeckPreviewProps) {
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedSector, setSelectedSector] = useState('');
  const [selectedUrgency, setSelectedUrgency] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [viewMode, setViewMode] = useState<'spatial' | 'list' | 'table'>(() => (window.matchMedia('(min-width: 1024px)').matches ? 'spatial' : 'list'));
  const [tableSort, setTableSort] = useState<{
    key: 'hierarchy' | 'name' | 'location' | 'status' | 'urgency' | 'hours';
    dir: 'asc' | 'desc';
  }>({ key: 'hierarchy', dir: 'asc' });
  const [tab, setTab] = useState<'centros' | 'solicitudes' | 'ciudadania'>('centros');
  const [limit, setLimit] = useState(20);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [wide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);

  // Live Spatial Catalog & Operational Workflows State (public-first hierarchy)
  const [centers, setCenters] = useState<PreviewCenter[]>(() =>
    sortCentersByHierarchy([...OFFICIAL_MTDH_CENTERS, ...OFFICIAL_ASAMBLEA_CENTERS])
  );
  const [localInfra, setLocalInfra] = useState<InfrastructureReport[]>(infrastructureReports);
  const [pendingRequests, setPendingRequests] = useState<PendingCenterRequest[]>(
    INITIAL_PENDING_REQUESTS
  );
  const [bulletins, setBulletins] = useState<OfficialBulletinItem[]>(INITIAL_BULLETINS);

  // Map & Route State
  const [selectedCenter, setSelectedCenter] = useState<PreviewCenter | null>(null);
  const [modalSubject, setModalSubject] = useState<MapModalSubject | null>(null);
  const [qrPosterCenter, setQrPosterCenter] = useState<PreviewCenter | null>(null);
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const [originId, setOriginId] = useState<string>('quito');
  const [customGpsOrigin, setCustomGpsOrigin] = useState<DonorOriginOption | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [routeTargetSlug, setRouteTargetSlug] = useState<string | null>(null);
  const [routeMetrics, setRouteMetrics] = useState<RouteMetricsState | null>(null);

  // Interactive Intelligence Reports Stream
  const [reports, setReports] = useState<IntelligenceReportItem[]>(INITIAL_INTELLIGENCE_REPORTS);

  // Live Gemini Citizen Matcher
  const [donorQuery, setDonorQuery] = useState(
    ''
  );
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<{
    model: string;
    latency_ms: number;
    result: { answer: string; recommended_slugs: string[]; practical_tip: string };
  } | null>(null);

  useEffect(() => {
    onCountsChange?.({
      centers,
      pendingCenters: pendingRequests.length,
      pendingReports: reports.filter((r) => r.status === 'pending_review').length,
    });
  }, [centers, pendingRequests, reports, onCountsChange]);

  useEffect(() => {
    setLocalInfra(infrastructureReports);
  }, [infrastructureReports]);

  /** Trae los datos del servidor. Los centros agregados en esta sesión se conservan. */
  const refresh = useCallback(async () => {
    setRefreshing(true);
    const [c, i] = await Promise.allSettled([
      fetch('/api/public/centers').then((r) => (r.ok ? r.json() : Promise.reject(new Error()))),
      fetch('/api/v1/infrastructure').then((r) => (r.ok ? r.json() : Promise.reject(new Error()))),
    ]);
    if (c.status === 'fulfilled' && c.value.centers?.length) {
      const fresh = (c.value.centers as PreviewCenter[]).map((x) => ({ ...x, public_phone: undefined }));
      const known = new Set(fresh.map((x) => x.slug));
      setCenters((prev) => sortCentersByHierarchy([...fresh, ...prev.filter((x) => !known.has(x.slug))]));
    }
    if (i.status === 'fulfilled' && i.value.reports) setLocalInfra(i.value.reports);
    setRefreshNote(
      c.status === 'fulfilled'
        ? `Actualizado a las ${new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })}`
        : 'Sin conexión: ves la última copia guardada'
    );
    setRefreshing(false);
  }, []);
  useEffect(() => void refresh(), [refresh]);

  useEffect(() => {
    if (!externalFocusRequest) return;
    const found = centers.find((c) => c.slug === externalFocusRequest.slug);
    if (found) {
      setSelectedCenter(found);
      setTab('centros');
      if (externalFocusRequest.openDrawer) {
        setModalSubject({ kind: 'center', center: found });
      }
    }
  }, [externalFocusRequest, centers]);

  const donorOrigin = useMemo<DonorOriginOption>(() => {
    if (originId === 'gps' && customGpsOrigin) return customGpsOrigin;
    return DONOR_ORIGINS.find((o) => o.id === originId) || DONOR_ORIGINS[0];
  }, [originId, customGpsOrigin]);

  const provinces = useMemo(
    () => Array.from(new Set(centers.map((c) => c.province))).sort(),
    [centers]
  );

  const filteredCenters = useMemo(() => {
    const filtered = centers.filter((c) => {
      if (selectedProvince && c.province !== selectedProvince) return false;
      if (selectedSector && c.sector !== selectedSector) return false;
      if (onlyActive && c.operational_status !== 'activo') return false;
      if (!matchesCenterNeeds(c, selectedCategory, selectedUrgency)) return false;
      if (searchText.trim()) {
        const q = searchText.toLowerCase();
        const blob = `${c.name} ${c.province} ${c.canton} ${c.address_line} ${c.needs
          .map((n) => n.item_name)
          .join(' ')} ${c.accepted_items?.join(' ') ?? ''}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
    return sortCentersByHierarchy(filtered);
  }, [centers, selectedProvince, selectedSector, selectedUrgency, onlyActive, selectedCategory, searchText]);

  const sortedTableCenters = useMemo(() => {
    const urgencyRank = (u?: PreviewNeed['urgency']) =>
      u === 'critica' ? 0 : u === 'alta' ? 1 : u === 'media' ? 2 : 3;
    const statusRank = (s: PreviewCenter['operational_status']) =>
      s === 'activo' ? 0 : s === 'saturado' ? 1 : 2;
    const copy = [...filteredCenters];
    copy.sort((a, b) => {
      let cmp = 0;
      if (tableSort.key === 'hierarchy') {
        cmp = (SECTOR_PRIORITY_ORDER[a.sector] ?? 9) - (SECTOR_PRIORITY_ORDER[b.sector] ?? 9);
        if (cmp === 0) cmp = (a.official_source_url ? 0 : 1) - (b.official_source_url ? 0 : 1);
        if (cmp === 0) cmp = a.province.localeCompare(b.province, 'es');
      } else if (tableSort.key === 'name') {
        cmp = a.name.localeCompare(b.name, 'es');
      } else if (tableSort.key === 'location') {
        cmp = `${a.province} ${a.canton}`.localeCompare(`${b.province} ${b.canton}`, 'es');
      } else if (tableSort.key === 'status') {
        cmp = statusRank(a.operational_status) - statusRank(b.operational_status);
      } else if (tableSort.key === 'urgency') {
        cmp = urgencyRank(a.needs[0]?.urgency) - urgencyRank(b.needs[0]?.urgency);
      } else if (tableSort.key === 'hours') {
        cmp = a.operating_hours.localeCompare(b.operating_hours, 'es');
      }
      return tableSort.dir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filteredCenters, tableSort]);

  const toggleTableSort = (key: typeof tableSort.key) => {
    setTableSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' }
    );
  };

  const filteredInfra = useMemo(() => {
    return localInfra.filter((r) => {
      if (selectedProvince && r.province !== selectedProvince) return false;
      if (selectedUrgency && r.urgency !== selectedUrgency) return false;
      return true;
    });
  }, [localInfra, selectedProvince, selectedUrgency]);

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Tu navegador no soporta geolocalización.');
      return;
    }
    setGpsStatus('Obteniendo ubicación...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCustomGpsOrigin({
          id: 'gps',
          label: 'Mi ubicación',
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setOriginId('gps');
        setGpsStatus(null);
      },
      () => {
        setGpsStatus('No diste permiso de ubicación. Elige una ciudad.');
      },
      { enableHighAccuracy: false, timeout: 7000 }
    );
  };

  const handleCitizenMatch = async () => {
    setMatchLoading(true);
    setMatchError(null);
    try {
      const res = await fetch('/api/ai/citizen-match', {
        method: 'POST',
        headers: curatorAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ query: donorQuery, centers }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMatchError(data.error || 'No se pudo consultar el asistente ciudadano.');
        return;
      }
      setMatchResult(data);
    } catch {
      setMatchError('Error de conexión con el servidor.');
    } finally {
      setMatchLoading(false);
    }
  };

  const handleRequestRoute = useCallback((center: PreviewCenter) => {
    setSelectedCenter(center);
    setRouteTargetSlug(center.slug);
    setViewMode('spatial');
  }, []);

  const handleClearRoute = useCallback(() => {
    setRouteTargetSlug(null);
    setRouteMetrics(null);
  }, []);

  const handleAddReport = useCallback((report: IntelligenceReportItem) => {
    setReports((prev) => [report, ...prev]);
  }, []);

  const handleUpdateReport = useCallback(
    (id: string, patch: Partial<IntelligenceReportItem>) => {
      setReports((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    },
    []
  );

  const handleSubmitPendingRequest = useCallback((req: PendingCenterRequest) => {
    setPendingRequests((prev) => [req, ...prev]);
  }, []);

  const handleUpdatePendingRequest = useCallback(
    (id: string, patch: Partial<PendingCenterRequest>) => {
      setPendingRequests((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    },
    []
  );

  const handleApproveCenter = useCallback((req: PendingCenterRequest) => {
    const slugBase = req.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 42);
    const sector =
      req.entity_type === 'municipio' || req.entity_type === 'universidad'
        ? 'publico'
        : req.entity_type.startsWith('empresa')
          ? 'privado'
          : req.entity_type === 'ong'
            ? 'ong'
            : 'ciudadano';
    const newCenter: PreviewCenter = {
      slug: `${slugBase || 'centro'}-${Date.now().toString().slice(-4)}`,
      name: req.name,
      entity_type: req.entity_type,
      sector,
      province: req.province,
      canton: req.canton,
      address_line: req.address_line,
      operating_hours: req.operating_hours,
      operational_status: 'activo',
      capacity_level: 'media',
      latitude: req.latitude,
      longitude: req.longitude,
      emergency_types: ['inundaciones'],
      accepted_types: ['agua', 'alimentos', 'medicina', 'saneamiento', 'ropa', 'logistica'],
      needs: [
        {
          category: 'agua',
          item_name: 'Agua embotellada y kits básicos de apertura',
          urgency: 'alta',
          quantity_needed: 'Por definir en recepción',
        },
      ],
      updates: [
        {
          type: 'Verificación',
          time: 'Ahora mismo',
          message: `Centro aprobado tras auditoría documental (RUC/ID ${req.ruc_or_id}).`,
        },
      ],
    };
    setPendingRequests((prev) => prev.filter((p) => p.id !== req.id));
    setCenters((prev) => sortCentersByHierarchy([newCenter, ...prev]));
    setSelectedCenter(newCenter);
    onSelectProvince('');
    setSelectedCategory('');
  }, [onSelectProvince]);

  const handleRejectCenter = useCallback((id: string) => {
    setPendingRequests((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handlePublishBulletin = useCallback((bulletin: OfficialBulletinItem) => {
    setBulletins((prev) => [bulletin, ...prev]);
  }, []);

  const handleUpdateCenterStatus = useCallback(
    (slug: string, status: PreviewCenter['operational_status']) => {
      setCenters((prev) =>
        prev.map((c) => (c.slug === slug ? { ...c, operational_status: status } : c))
      );
      setSelectedCenter((prev) =>
        prev && prev.slug === slug ? { ...prev, operational_status: status } : prev
      );
      setModalSubject((prev) =>
        prev && prev.kind === 'center' && prev.center.slug === slug
          ? { kind: 'center', center: { ...prev.center, operational_status: status } }
          : prev
      );
    },
    []
  );

  const handleAddCenterNeeds = useCallback((slug: string, needs: PreviewNeed[]) => {
    setCenters((prev) =>
      prev.map((c) => (c.slug === slug ? { ...c, needs: [...needs, ...c.needs] } : c))
    );
    setSelectedCenter((prev) =>
      prev && prev.slug === slug ? { ...prev, needs: [...needs, ...prev.needs] } : prev
    );
    setModalSubject((prev) =>
      prev && prev.kind === 'center' && prev.center.slug === slug
        ? { kind: 'center', center: { ...prev.center, needs: [...needs, ...prev.center.needs] } }
        : prev
    );
  }, []);

  const status = (c: PreviewCenter) => {
    const [label, tone] = CENTER_STATUS[c.operational_status] ?? [c.operational_status, 'neutral' as Tone];
    return <Status tone={tone}>{label}</Status>;
  };
  const openCard = (c: PreviewCenter) => {
    setSelectedCenter(c);
    setModalSubject({ kind: 'center', center: c });
  };

  const map = (
    <HumanitarianMapDeck
      centers={filteredCenters}
      infrastructureReports={filteredInfra}
      selectedCenter={selectedCenter}
      hoveredSlug={hoveredSlug}
      donorOrigin={donorOrigin}
      routeTargetSlug={routeTargetSlug}
      quotaExceeded={quotaExceeded}
      onSelectCenter={(c) => setSelectedCenter(c)}
      onOpenDrawer={openCard}
      onOpenInfraReport={(r) => setModalSubject({ kind: 'infra', report: r })}
      onRequestRoute={handleRequestRoute}
      onClearRoute={handleClearRoute}
      onRouteMetricsChange={setRouteMetrics}
    />
  );

  const list = (
    <div className="grid gap-4 min-w-0">
      <List label="Centros verificados">
        {filteredCenters.slice(0, limit).map((c) => (
          <Row
            key={c.slug}
            title={c.name}
            meta={`${c.canton}, ${c.province}`}
            aside={status(c)}
            open={selectedCenter?.slug === c.slug}
            onToggle={() => setSelectedCenter(selectedCenter?.slug === c.slug ? null : c)}
          >
            <Facts
              items={[
                ['Dirección', c.address_line],
                ['Horario', c.operating_hours],
                ['Necesita', c.needs.slice(0, 3).map((n) => `${n.item_name} (${URGENCY_WORDS[n.urgency] ?? n.urgency})`).join(', ')],
                !c.needs.length && ['Recibe', c.accepted_items?.join(', ') || 'Por confirmar'],
                ['Administra', ENTITY_SECTOR_LABELS[c.sector]],
                routeMetrics?.centerSlug === c.slug && ['Ruta', `${routeMetrics.distanceKm} km, unos ${routeMetrics.durationMinutes} minutos desde ${routeMetrics.originLabel}`],
              ]}
            />
            <div className="max-w-sm"><FederatedPhoto media={c.media} photos={c.photos} alt={c.name} /></div>
            <Actions>
              <Button variant="quiet" compact onClick={() => openCard(c)}>Abrir ficha</Button>
              <Button variant="quiet" compact onClick={() => handleRequestRoute(c)}>Ver ruta</Button>
              {c.official_source_url && <OutLink href={c.official_source_url} about={c.name}>Fuente oficial</OutLink>}
            </Actions>
          </Row>
        ))}
      </List>
      {filteredCenters.length > limit && (
        <div><Button variant="quiet" onClick={() => setLimit(limit + 20)}>Ver más ({filteredCenters.length - limit})</Button></div>
      )}
    </div>
  );

  return (
    <Page>
      <Tabs
        label="Centros y mapa"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'centros', label: 'Centros', count: centers.length },
          { id: 'solicitudes', label: 'Solicitudes y avisos', count: pendingRequests.length },
          { id: 'ciudadania', label: 'Lo que dice la gente' },
        ]}
      />

      {tab === 'centros' && (
        <Section>
          <Toolbar>
            <TextField type="search" label="Buscar" placeholder="Nombre, cantón o insumo" value={searchText} onChange={(e) => setSearchText(e.target.value)} />
            <SelectField label="Provincia" value={selectedProvince} onChange={(e) => onSelectProvince(e.target.value)}>
              <option value="">Todas</option>
              {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
            </SelectField>
            <SelectField label="Qué recibe" value={selectedCategory} onChange={(e) => setSelectedCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </SelectField>
          </Toolbar>
          <div>
            <More summary="Más filtros">
              <Toolbar>
                <SelectField label="Quién lo administra" value={selectedSector} onChange={(e) => setSelectedSector(e.target.value)}>
                  <option value="">Todos</option>
                  {(Object.keys(ENTITY_SECTOR_LABELS) as PreviewCenter['sector'][]).map((k) => <option key={k} value={k}>{ENTITY_SECTOR_LABELS[k]}</option>)}
                </SelectField>
                <SelectField label="Urgencia" value={selectedUrgency} onChange={(e) => setSelectedUrgency(e.target.value)}>
                  <option value="">Todas</option>
                  <option value="critica">Muy urgente</option>
                  <option value="alta">Urgente</option>
                  <option value="media">Hace falta</option>
                </SelectField>
                <Check label="Solo los abiertos" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} />
              </Toolbar>
              <Toolbar>
                <SelectField label="Calcular rutas desde" value={originId} onChange={(e) => setOriginId(e.target.value)}>
                  {customGpsOrigin && <option value="gps">{customGpsOrigin.label}</option>}
                  {DONOR_ORIGINS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </SelectField>
                <Button variant="quiet" icon={LocateFixed} onClick={handleUseMyLocation}>Usar mi ubicación</Button>
              </Toolbar>
              {gpsStatus && <p role="status">{gpsStatus}</p>}
            </More>
          </div>

          <div className="adm-section__head">
            <Choices
              label="Forma de ver los centros"
              options={[{ id: 'spatial', label: wide ? 'Lista y mapa' : 'Mapa' }, { id: 'list', label: 'Lista' }, { id: 'table', label: 'Tabla' }]}
              value={viewMode}
              onChange={setViewMode}
            />
            <Actions>
              {refreshNote && <span role="status" className="pub-hint">{refreshNote}</span>}
              <Button variant="quiet" compact busy={refreshing} onClick={() => !refreshing && void refresh()}>{refreshing ? 'Actualizando…' : 'Actualizar'}</Button>
            </Actions>
          </div>

          {filteredCenters.length === 0 ? (
            <Empty title="Ningún centro coincide con estos filtros">Quita un filtro o busca otra palabra.</Empty>
          ) : viewMode === 'table' ? (
            <table className="adm-table" aria-label="Centros verificados">
              <thead>
                <tr>
                  {([['name', 'Centro'], ['location', 'Lugar'], ['status', 'Estado'], ['urgency', 'Lo que más falta'], ['hours', 'Horario'], ['hierarchy', 'Administra']] as const).map(([key, label]) => (
                    <th key={key} scope="col" aria-sort={tableSort.key === key ? (tableSort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                      <button type="button" className="inline-flex items-center gap-1 text-left" onClick={() => toggleTableSort(key)}>
                        {label} <ArrowUpDown size={16} className={tableSort.key === key ? '' : 'opacity-40'} aria-hidden="true" />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedTableCenters.map((c) => (
                  <tr key={c.slug}>
                    <td><button type="button" className="pub-link text-left" onClick={() => openCard(c)}>{c.name}</button></td>
                    <td data-label="Lugar">{c.canton}, {c.province}</td>
                    <td data-label="Estado">{status(c)}</td>
                    <td data-label="Lo que más falta">{c.needs[0] ? `${c.needs[0].item_name} (${URGENCY_WORDS[c.needs[0].urgency] ?? c.needs[0].urgency})` : 'Por confirmar'}</td>
                    <td data-label="Horario">{c.operating_hours}</td>
                    <td data-label="Administra">{ENTITY_SECTOR_LABELS[c.sector]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : viewMode === 'list' ? list : wide ? (
            <div className="grid grid-cols-[minmax(0,25rem)_minmax(0,1fr)] gap-8 items-start">
              {list}
              <div className="sticky top-20">{map}</div>
            </div>
          ) : map}

          {activeRole !== 'public' && <More summary="Preguntar a la IA dónde llevar algo">
              <form onSubmit={(e) => { e.preventDefault(); if (!matchLoading && donorQuery.trim()) void handleCitizenMatch(); }}>
                <Toolbar>
                  <TextField label="Qué tienes y dónde estás" hint="Ejemplo: agua embotellada y pañales, en Manta" value={donorQuery} onChange={(e) => setDonorQuery(e.target.value)} error={matchError ?? undefined} />
                  <Button type="submit" busy={matchLoading}>{matchLoading ? 'Buscando…' : 'Preguntar'}</Button>
                </Toolbar>
              </form>
              {matchResult && (
                <Notice tone="info" title="Respuesta de la IA" live="status">
                  <p>{matchResult.result.answer}</p>
                  <p>{matchResult.result.practical_tip}</p>
                  <p className="pub-hint">Confírmala con el centro antes de salir. Modelo: {matchResult.model}.</p>
                  <Actions>
                    {matchResult.result.recommended_slugs?.map((slug) => {
                      const found = centers.find((c) => c.slug === slug);
                      return found && <Button key={slug} variant="quiet" compact onClick={() => openCard(found)}>{found.name}</Button>;
                    })}
                  </Actions>
                </Notice>
              )}
            </More>}
          <p className="pub-hint">
            Primero aparecen los centros del Estado, luego empresas y organizaciones.{' '}
            <OutLink href={MTDH_2026_PDF_URL}>Lista oficial del MTDH 2026 (PDF)</OutLink>
          </p>
        </Section>
      )}

      {tab === 'ciudadania' && (
        <IntelligenceReportsSection
          allCenters={centers}
          selectedCategory={selectedCategory}
          selectedProvince={selectedProvince}
          reports={reports}
          onToggleCategory={setSelectedCategory}
          onToggleProvince={onSelectProvince}
          onAddReport={handleAddReport}
          onUpdateReport={handleUpdateReport}
          onOpenPrivacy={onOpenPrivacy}
          canUseAi={activeRole !== 'public'}
        />
      )}

      {tab === 'solicitudes' && (
        <OperationalWorkflowsDeck
          centers={centers}
          pendingRequests={pendingRequests}
          bulletins={bulletins}
          onSubmitPendingRequest={handleSubmitPendingRequest}
          onUpdatePendingRequest={handleUpdatePendingRequest}
          onApproveCenter={handleApproveCenter}
          onRejectCenter={handleRejectCenter}
          onPublishBulletin={handlePublishBulletin}
          onUpdateCenterStatus={handleUpdateCenterStatus}
          onAddCenterNeeds={handleAddCenterNeeds}
          onOpenPrivacy={onOpenPrivacy}
          canUseAi={activeRole !== 'public'}
        />
      )}

      <MapDetailModal
        subject={modalSubject}
        activeRole={activeRole}
        donorOrigin={donorOrigin}
        onClose={() => setModalSubject(null)}
        onRequestRoute={(c) => {
          setModalSubject(null);
          handleRequestRoute(c);
        }}
        onOpenQrPoster={(c) => setQrPosterCenter(c)}
      />

      <QrPosterModal center={qrPosterCenter} onClose={() => setQrPosterCenter(null)} />
    </Page>
  );
}
