import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ExternalLink,
  LocateFixed,
  RefreshCw,
  Route as RouteIcon,
  Search,
} from 'lucide-react';
import HumanitarianMapDeck from './HumanitarianMapDeck';
import IntelligenceReportsSection from './IntelligenceReportsSection';
import MapDetailModal, { type MapModalSubject } from './MapDetailModal';
import OperationalWorkflowsDeck from './OperationalWorkflowsDeck';
import QrPosterModal from './QrPosterModal';
import TacticalTooltip from './TacticalTooltip';
import RichDetailPopover from './RichDetailPopover';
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
  VERIFIED_SAMPLE_CENTERS,
  sortCentersByHierarchy,
  type DonorOriginOption,
  type IntelligenceReportItem,
  type OfficialBulletinItem,
  type PendingCenterRequest,
  type PreviewCenter,
  type PreviewNeed,
} from '../types/sitedeck';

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
  const [viewMode, setViewMode] = useState<'spatial' | 'table'>('spatial');
  const [tableSort, setTableSort] = useState<{
    key: 'hierarchy' | 'name' | 'location' | 'status' | 'urgency' | 'hours';
    dir: 'asc' | 'desc';
  }>({ key: 'hierarchy', dir: 'asc' });
  const [autoSync, setAutoSync] = useState(true);
  const [lastSyncText, setLastSyncText] = useState(() =>
    new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );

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
  const [selectedCenter, setSelectedCenter] = useState<PreviewCenter | null>(() => {
    const initial = sortCentersByHierarchy([...OFFICIAL_MTDH_CENTERS, ...OFFICIAL_ASAMBLEA_CENTERS]);
    return initial[0] ?? null;
  });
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
    'Tengo agua embotellada y pañales en la costa, ¿dónde urge más?'
  );
  const [matchLoading, setMatchLoading] = useState(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<{
    model: string;
    latency_ms: number;
    result: { answer: string; recommended_slugs: string[]; practical_tip: string };
  } | null>(null);

  useEffect(() => {
    if (!autoSync) return;
    const id = window.setInterval(() => {
      setLastSyncText(
        new Date().toLocaleTimeString('es-EC', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }, 30000);
    return () => window.clearInterval(id);
  }, [autoSync]);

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

  useEffect(() => {
    fetch('/api/public/centers')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { centers?: PreviewCenter[] } | null) => {
        if (d?.centers?.length) {
          setCenters(
            sortCentersByHierarchy(d.centers.map((c) => ({ ...c, public_phone: undefined })))
          );
        }
      })
      .catch(() => {
        // Offline keeps sanitized bundled snapshot / Workbox cache
      });

    fetch('/api/v1/infrastructure')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { reports?: InfrastructureReport[] } | null) => {
        if (d?.reports) setLocalInfra(d.reports);
      })
      .catch(() => {
        // Offline gracefully
      });
  }, []);

  useEffect(() => {
    if (!externalFocusRequest) return;
    const found = centers.find((c) => c.slug === externalFocusRequest.slug);
    if (found) {
      setSelectedCenter(found);
      setViewMode('spatial');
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
      if (
        selectedUrgency &&
        !c.needs.some((n) => n.urgency === selectedUrgency)
      ) {
        return false;
      }
      if (
        selectedCategory &&
        !c.needs.some((n) => n.category === selectedCategory && n.urgency !== 'cubierta')
      ) {
        return false;
      }
      if (searchText.trim()) {
        const q = searchText.toLowerCase();
        const blob = `${c.name} ${c.province} ${c.canton} ${c.address_line} ${c.needs
          .map((n) => n.item_name)
          .join(' ')}`.toLowerCase();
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

  const totalCritical = useMemo(
    () =>
      filteredCenters.reduce(
        (acc, c) => acc + c.needs.filter((n) => n.urgency === 'critica').length,
        0
      ),
    [filteredCenters]
  );

  const pendingReportsCount = useMemo(
    () => reports.filter((r) => r.status === 'pending_review').length,
    [reports]
  );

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
          label: 'Mi ubicación GPS actual',
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setOriginId('gps');
        setGpsStatus(null);
      },
      () => {
        setGpsStatus('Permiso de ubicación denegado; usando punto de partida seleccionado.');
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
        headers: { 'Content-Type': 'application/json' },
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
        : req.entity_type === 'empresa'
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

  const statusTone = (status: PreviewCenter['operational_status']) => {
    if (status === 'activo') return 'text-emerald-700 font-semibold';
    if (status === 'saturado') return 'text-amber-700 font-semibold';
    return 'text-red-700 font-semibold';
  };

  const urgencyTone = (urgency: PreviewNeed['urgency']) => {
    if (urgency === 'critica') return 'text-red-700 font-semibold';
    if (urgency === 'alta') return 'text-amber-700 font-semibold';
    if (urgency === 'cubierta') return 'text-emerald-700 font-medium';
    return 'text-stone-700 font-medium';
  };

  return (
    <div className="space-y-6">
      {/* Live Sync Bar & Operational Scope */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-stone-200 pb-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
            <span>SiteDeck Espacial con Google Maps Platform + Routes API</span>
            <span aria-hidden="true">·</span>
            <span>Complementaria al ECU 911</span>
            <span aria-hidden="true">·</span>
            <span>Solo centros verificados</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-950 text-balance">
            Mapa Interactivo, Rutas de Entrega e Inteligencia Territorial en Tiempo Real
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 shrink-0">
          <span className="font-mono tabular-nums">Sync {lastSyncText}</span>
          <button
            type="button"
            onClick={() => setAutoSync((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white font-medium text-stone-800 hover:bg-stone-100 whitespace-nowrap cursor-pointer"
          >
            {autoSync ? 'Auto-sync: 30s' : 'Auto-sync: Pausado'}
          </button>
          <button
            type="button"
            onClick={() =>
              setLastSyncText(
                new Date().toLocaleTimeString('es-EC', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Strip with Tactical Extra-Data Tooltips */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-stone-500">
            <span>Centros verificados</span>
            <TacticalTooltip
              label="Detalles de política de verificación"
              title="Solo Centros Verificados en Portal Público"
              summary="Únicamente centros aprobados por super_admin aparecen en Google Maps, GeoJSON y .lnd. Los documentos de respaldo nunca se exponen."
              specCode="verification_status = 'verified'"
              guardrail="Caché APCu L1 + Redis L2 (45s) con invalidación inmediata al aprobar."
            />
          </div>
          <div className="mt-1 text-2xl font-bold text-stone-950 tabular-nums">
            {filteredCenters.length}
          </div>
          <div className="mt-1 text-xs text-stone-500">Validación documental previa</div>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-stone-500">
            <span>Operativos ahora</span>
            <TacticalTooltip
              label="Detalles de estado operativo"
              title="Control de Saturación en Tiempo Real"
              summary="El center_admin cambia entre activo, saturado o cerrado_temporal; el color del pin del mapa y webhooks se actualizan al instante."
              specCode="PATCH /api/center/profile"
            />
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
            {filteredCenters.filter((c) => c.operational_status === 'activo').length}
          </div>
          <div className="mt-1 text-xs text-stone-500">Recepción abierta</div>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-stone-500">
            <span>Necesidades críticas</span>
            <TacticalTooltip
              label="Detalles de ingesta de inventario"
              title="Sincronización Desde Campo, ERP o Sheets"
              summary="Se alimenta por notas de WhatsApp/radio procesadas con Gemini o sincronización masiva Bearer SHA-256."
              specCode="POST /api/v1/center/needs/bulk"
              guardrail="Dispara webhook firmado need.critical_created."
            />
          </div>
          <div className="mt-1 text-2xl font-bold text-red-700 tabular-nums">{totalCritical}</div>
          <div className="mt-1 text-xs text-stone-500">Insumos prioritarios</div>
        </div>
        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-stone-500">
            <span>Reportes y enlaces RSS</span>
            <TacticalTooltip
              label="Detalles de moderación RSS y social"
              title="Cola de Moderación Territorial"
              summary="Todo enlace de X, Facebook, Telegram, TikTok o RSS entra en pending_review tras pasar UrlGuard anti-SSRF y espera validación de official_media."
              specCode="UrlGuard + LIBXML_NONET"
              align="right"
            />
          </div>
          <div className="mt-1 text-2xl font-bold text-stone-950 tabular-nums">
            {reports.length}{' '}
            <span className="text-xs font-medium text-amber-700">
              ({pendingReportsCount} en cola)
            </span>
          </div>
          <div className="mt-1 text-xs text-stone-500">Lente activo: {activeRole}</div>
        </div>
      </div>

      {/* Unified Practical Search + Live AI Matcher + Donor Route Origin */}
      <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-5">
            <label
              htmlFor="sitedeck-ai-input"
              className="block text-xs font-semibold text-stone-700 mb-1.5"
            >
              Consulta ciudadana IA (empareja tu donación con centros verificados)
            </label>
            <div className="flex gap-2">
              <input
                id="sitedeck-ai-input"
                type="text"
                value={donorQuery}
                onChange={(e) => setDonorQuery(e.target.value)}
                placeholder="Ej: Tengo agua y pañales en Quito o Manabí..."
                className="flex-1 min-w-0 rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
              <button
                type="button"
                onClick={handleCitizenMatch}
                disabled={matchLoading}
                className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {matchLoading ? 'Buscando...' : 'Preguntar a IA'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="sitedeck-search" className="block text-xs text-stone-500 mb-1">
              Filtro instantáneo
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" aria-hidden="true" />
              <input
                id="sitedeck-search"
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Cantón o insumo"
                className="w-full rounded-lg border border-stone-300 pl-8 pr-3 py-2 text-xs bg-white"
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="sitedeck-province" className="block text-xs text-stone-500 mb-1">
              Provincia
            </label>
            <select
              id="sitedeck-province"
              value={selectedProvince}
              onChange={(e) => onSelectProvince(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs bg-white"
            >
              <option value="">Todas las provincias</option>
              {provinces.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label htmlFor="sitedeck-origin" className="block text-xs text-stone-500 mb-1">
              Punto de partida (Rutas de entrega)
            </label>
            <div className="flex gap-1.5">
              <select
                id="sitedeck-origin"
                value={originId}
                onChange={(e) => setOriginId(e.target.value)}
                className="flex-1 min-w-0 rounded-lg border border-stone-300 px-2.5 py-2 text-xs bg-white"
              >
                {customGpsOrigin && <option value="gps">{customGpsOrigin.label}</option>}
                {DONOR_ORIGINS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleUseMyLocation}
                title="Usar mi ubicación GPS actual"
                aria-label="Usar mi ubicación GPS actual"
                className="px-2.5 py-2 rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 cursor-pointer shrink-0"
              >
                <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {gpsStatus && <div className="text-xs text-stone-600">{gpsStatus}</div>}

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-hairline)] text-xs">
          <span className="text-[var(--ink-muted)] font-medium mr-1">Etiquetas rápidas:</span>
          {([
            { id: '', label: 'Todo sector' },
            { id: 'publico', label: 'Público / GAD' },
            { id: 'privado', label: 'Empresa' },
            { id: 'ong', label: 'ONG' },
            { id: 'ciudadano', label: 'Ciudadano' },
          ] as const).map((s) => (
            <button
              key={s.id || 'all-sector'}
              type="button"
              onClick={() => setSelectedSector(s.id)}
              className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                selectedSector === s.id ? 'chip-soft-active' : 'chip-soft'
              }`}
            >
              {s.label}
            </button>
          ))}
          <select
            aria-label="Filtrar por nivel de urgencia"
            value={selectedUrgency}
            onChange={(e) => setSelectedUrgency(e.target.value)}
            className="nb-input px-2.5 py-1 text-xs ml-auto"
          >
            <option value="">Urgencia: todas</option>
            <option value="critica">Crítica</option>
            <option value="alta">Alta</option>
            <option value="media">Media</option>
          </select>
          <button
            type="button"
            onClick={() => setOnlyActive((v) => !v)}
            className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              onlyActive ? 'chip-soft-active' : 'chip-soft'
            }`}
          >
            {onlyActive ? 'Solo activos ✓' : 'Solo activos'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-lg">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id || 'all'}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                  selectedCategory === cat.id
                    ? 'bg-white text-stone-950 shadow-sm'
                    : 'text-stone-600 hover:text-stone-950'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('spatial')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                viewMode === 'spatial'
                  ? 'bg-white text-stone-950 shadow-sm'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              Mapa Google + Directorio
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-stone-950 shadow-sm'
                  : 'text-stone-600 hover:text-stone-950'
              }`}
            >
              Tabla completa
            </button>
          </div>
        </div>

        {matchError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {matchError}
          </div>
        )}

        {matchResult && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-800 font-mono">
              <span>{matchResult.model}</span>
              <span className="tabular-nums">{matchResult.latency_ms} ms</span>
            </div>
            <p className="font-medium leading-relaxed">{matchResult.result.answer}</p>
            <p className="text-emerald-800">{matchResult.result.practical_tip}</p>
            {matchResult.result.recommended_slugs?.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {matchResult.result.recommended_slugs.map((slug) => {
                  const found = centers.find((c) => c.slug === slug);
                  if (!found) return null;
                  return (
                    <div key={slug} className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCenter(found);
                          setModalSubject({ kind: 'center', center: found });
                        }}
                        className="px-2.5 py-1 rounded-md bg-white border border-emerald-300 text-emerald-900 font-semibold hover:bg-emerald-100 cursor-pointer"
                      >
                        Abrir ficha: {found.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRequestRoute(found)}
                        className="px-2.5 py-1 rounded-md bg-emerald-700 text-white font-semibold hover:bg-emerald-800 cursor-pointer"
                      >
                        Trazar ruta
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Spatial Intelligence Split View OR High-Density Data Table */}
      {viewMode === 'spatial' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7">
            <HumanitarianMapDeck
              centers={filteredCenters}
              infrastructureReports={filteredInfra}
              selectedCenter={selectedCenter}
              hoveredSlug={hoveredSlug}
              donorOrigin={donorOrigin}
              routeTargetSlug={routeTargetSlug}
              quotaExceeded={quotaExceeded}
              onSelectCenter={(c) => setSelectedCenter(c)}
              onOpenDrawer={(c) => setModalSubject({ kind: 'center', center: c })}
              onOpenInfraReport={(r) => setModalSubject({ kind: 'infra', report: r })}
              onRequestRoute={handleRequestRoute}
              onClearRoute={handleClearRoute}
              onRouteMetricsChange={setRouteMetrics}
            />
          </div>

          <div className="lg:col-span-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div>
                <h3 className="text-sm font-bold text-[var(--ink-primary)]">
                  Centros Verificados ({filteredCenters.length})
                </h3>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  1.º Público / Estado · 2.º Empresas · 3.º ONG y ciudadanía
                </p>
              </div>
              <a
                href={MTDH_2026_PDF_URL}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] font-medium text-[var(--accent-ink)] underline underline-offset-2 inline-flex items-center gap-1 whitespace-nowrap"
              >
                PDF MTDH 2026
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>

            {filteredCenters.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-6 text-xs text-stone-500">
                No hay centros verificados que coincidan con el filtro actual.
              </div>
            ) : (
              <div className="space-y-3 max-h-[545px] overflow-y-auto pr-1">
                {filteredCenters.map((center) => {
                  const isSelected = selectedCenter?.slug === center.slug;
                  const isRouted = routeTargetSlug === center.slug && routeMetrics?.centerSlug === center.slug;

                  return (
                    <article
                      key={center.slug}
                      onMouseEnter={() => setHoveredSlug(center.slug)}
                      onMouseLeave={() => setHoveredSlug(null)}
                      onClick={() => setSelectedCenter(center)}
                      className={`bg-white rounded-xl p-4 border transition-colors cursor-pointer space-y-2.5 ${
                        isSelected
                          ? 'border-stone-900 ring-1 ring-stone-900'
                          : 'border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              center.sector === 'publico'
                                ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                                : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                            }`}
                          >
                            {(SECTOR_PRIORITY_ORDER[center.sector] ?? 3) + 1}.º {ENTITY_SECTOR_LABELS[center.sector]}
                          </span>
                          <span>
                            {center.province} · {center.canton}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className={statusTone(center.operational_status)}>
                            {center.operational_status.replace(/_/g, ' ')}
                          </span>
                          <RichDetailPopover
                            label={`Datos completos de ${center.name}`}
                            title={center.name}
                            media={center.media}
                            photos={center.photos}
                            align="right"
                            fields={[
                              { label: 'Provincia', value: center.province },
                              { label: 'Cantón', value: center.canton },
                              { label: 'Verificación', value: center.verification_tier || 'oficial' },
                              { label: 'Fuente', value: center.source_label || center.official_source_url || '' },
                              { label: 'Actualización', value: center.last_confirmed_at || '' },
                              {
                                label: 'Necesidades',
                                value: center.needs.map((n) => `${n.item_name} (${n.urgency})`).join('; '),
                              },
                            ]}
                          />
                        </span>
                      </div>

                      <div>
                        <h4 className="text-sm font-bold text-[var(--ink-primary)]">{center.name}</h4>
                        <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                          {center.address_line} · {center.operating_hours}
                        </p>
                        {center.official_source_url && (
                          <a
                            href={center.official_source_url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-ink)] underline underline-offset-2"
                          >
                            {center.source_label || 'Ver PDF oficial MTDH 2026'}
                            <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      <div className="pt-2 border-t border-stone-100 space-y-1">
                        {center.needs.slice(0, 2).map((n) => (
                          <div
                            key={`${center.slug}-${n.item_name}`}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-stone-800 truncate">{n.item_name}</span>
                            <span className="shrink-0 font-mono tabular-nums text-stone-500">
                              <span className={urgencyTone(n.urgency)}>{n.urgency}</span> ·{' '}
                              {n.quantity_needed}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stone-100 text-xs">
                        {isRouted && routeMetrics ? (
                          <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                            {routeMetrics.distanceKm} km · ~{routeMetrics.durationMinutes} min
                          </span>
                        ) : (
                          <span className="text-stone-400">Listo para despacho</span>
                        )}

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRequestRoute(center);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-stone-300 bg-white text-stone-800 font-semibold hover:bg-stone-100 cursor-pointer"
                          >
                            <RouteIcon className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                            <span>Ruta</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedCenter(center);
                              setModalSubject({ kind: 'center', center });
                            }}
                            className="px-2.5 py-1 rounded-md bg-stone-900 text-white font-semibold hover:bg-stone-800 cursor-pointer"
                          >
                            Abrir ficha
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="surface-panel overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <p className="text-[var(--ink-secondary)]">
              <strong className="text-[var(--ink-primary)]">Orden de prelación:</strong>{' '}
              1.º Público / Estado (53 MTDH + 21 Casas Legislativas Asamblea) → 2.º Empresas registradas → 3.º ONG y ciudadanía.
            </p>
            <a
              href={MTDH_2026_PDF_URL}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[var(--accent-ink)] underline underline-offset-2 inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
            >
              Ver PDF oficial MTDH 2026
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[820px]">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)] font-semibold">
                  {(
                    [
                      { key: 'hierarchy', label: 'Jerarquía / Sector' },
                      { key: 'name', label: 'Entidad / Punto' },
                      { key: 'location', label: 'Provincia / Cantón' },
                      { key: 'status', label: 'Estado' },
                      { key: 'urgency', label: 'Urgencia principal' },
                      { key: 'hours', label: 'Horario' },
                    ] as const
                  ).map((col) => (
                    <th key={col.key} className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleTableSort(col.key)}
                        className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        <span>{col.label}</span>
                        <ArrowUpDown
                          className={`w-3 h-3 ${
                            tableSort.key === col.key
                              ? 'text-[var(--accent-ink)]'
                              : 'opacity-45'
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </th>
                  ))}
                  <th className="py-3 px-4 text-right whitespace-nowrap">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {sortedTableCenters.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 px-4 text-center text-[var(--ink-muted)]">
                      No hay centros que coincidan con el filtro actual.
                    </td>
                  </tr>
                ) : (
                  sortedTableCenters.map((c) => {
                    const rankNum = (SECTOR_PRIORITY_ORDER[c.sector] ?? 3) + 1;
                    return (
                      <tr key={c.slug} className="hover:bg-[var(--surface-subtle)]/70 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                c.sector === 'publico'
                                  ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                                  : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                              }`}
                            >
                              {rankNum}.º {ENTITY_SECTOR_LABELS[c.sector]}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[var(--ink-primary)]">{c.name}</p>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-[var(--ink-muted)]">
                            <span className="truncate max-w-[300px]">{c.address_line}</span>
                            {c.official_source_url && (
                              <a
                                href={c.official_source_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[var(--accent-ink)] underline underline-offset-2 inline-flex items-center gap-0.5 whitespace-nowrap"
                              >
                                {c.source_label || 'PDF oficial'}
                                <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[var(--ink-secondary)] whitespace-nowrap">
                          {c.province} · {c.canton}
                        </td>
                        <td className={`py-3 px-4 whitespace-nowrap ${statusTone(c.operational_status)}`}>
                          {c.operational_status.replace(/_/g, ' ')}
                        </td>
                        <td className={`py-3 px-4 ${urgencyTone(c.needs[0]?.urgency || 'media')}`}>
                          {c.needs[0]?.item_name} ({c.needs[0]?.urgency || 'media'})
                        </td>
                        <td className="py-3 px-4 text-[var(--ink-secondary)] whitespace-nowrap">
                          {c.operating_hours}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleRequestRoute(c)}
                              className="nb-btn px-2.5 py-1 text-[11px] cursor-pointer"
                            >
                              Ruta
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCenter(c);
                                setModalSubject({ kind: 'center', center: c });
                              }}
                              className="nb-btn nb-btn-primary px-2.5 py-1 text-[11px] cursor-pointer"
                            >
                              Ficha
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Interactive Analytics & Live Citizen / Social / RSS Intelligence Stream */}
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
      />

      {/* Interactive RBAC Operations Console, 3-Step Registration Stepper & Official Bulletins */}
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
      />

      <MapDetailModal
        subject={modalSubject}
        activeRole={activeRole}
        donorOrigin={donorOrigin}
        onClose={() => setModalSubject(null)}
        onRequestRoute={handleRequestRoute}
        onOpenQrPoster={(c) => setQrPosterCenter(c)}
      />

      <QrPosterModal center={qrPosterCenter} onClose={() => setQrPosterCenter(null)} />
    </div>
  );
}
