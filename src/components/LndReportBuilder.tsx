import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  EMERGENCY_ALERT_LABELS,
  EMERGENCY_CATEGORIES,
  EMERGENCY_CATEGORY_LABELS,
  EMERGENCY_STATUS_LABELS,
  ENTITY_SECTOR_LABELS,
  NEED_CATEGORIES,
  NEED_CATEGORY_LABEL,
  type EmergencyTypeId,
  type EntitySector,
  type PreviewCenter,
  type RegisteredEmergency,
} from '../types/sitedeck';
import { copyTextWithToast, pushToast } from '../lib/toastBus';

interface LndReportBuilderProps {
  centers: PreviewCenter[];
  onOpenVerification?: () => void;
}

type ReportScope = 'centers' | 'needs' | 'provinces' | 'emergencies';
type OutputFormat = 'readable' | 'lnd' | 'json' | 'geojson' | 'markdown' | 'csv';
type PaquidermusMode = 'search' | 'context' | 'recall';

type SelectableField =
  | 'name'
  | 'slug'
  | 'sector'
  | 'province'
  | 'canton'
  | 'address_line'
  | 'coords'
  | 'entity_type'
  | 'operational_status'
  | 'operating_hours'
  | 'emergency_types'
  | 'accepted_types'
  | 'needs'
  | 'anchor_hash';

const FIELD_OPTIONS: { id: SelectableField; label: string; group: 'identidad' | 'ubicacion' | 'operacion' }[] = [
  { id: 'name', label: 'Nombre de la entidad', group: 'identidad' },
  { id: 'slug', label: 'Identificador (slug)', group: 'identidad' },
  { id: 'sector', label: 'Sector (público/privado/ONG)', group: 'identidad' },
  { id: 'entity_type', label: 'Tipo de entidad', group: 'identidad' },
  { id: 'province', label: 'Provincia', group: 'ubicacion' },
  { id: 'canton', label: 'Cantón', group: 'ubicacion' },
  { id: 'address_line', label: 'Dirección', group: 'ubicacion' },
  { id: 'coords', label: 'Coordenadas GPS', group: 'ubicacion' },
  { id: 'operational_status', label: 'Estado operativo', group: 'operacion' },
  { id: 'operating_hours', label: 'Horario de atención', group: 'operacion' },
  { id: 'emergency_types', label: 'Emergencias que atiende', group: 'operacion' },
  { id: 'accepted_types', label: 'Tipos de donación aceptados', group: 'operacion' },
  { id: 'needs', label: 'Necesidades activas', group: 'operacion' },
  { id: 'anchor_hash', label: 'Hash verificable (.lnd)', group: 'operacion' },
];

interface ReportPreset {
  id: string;
  label: string;
  description: string;
  scope: ReportScope;
  province: string;
  emergencyType: EmergencyTypeId | '';
  sector: EntitySector | '';
  status: string;
  urgency: string;
  category: string;
  fields: SelectableField[];
  format: OutputFormat;
  mcpQuery?: string;
}

const REPORT_PRESETS: ReportPreset[] = [
  {
    id: 'active-entities',
    label: 'Entidades activas',
    description: 'Directorio verificado actualmente operativo para recepción',
    scope: 'centers',
    province: '',
    emergencyType: '',
    sector: '',
    status: 'activo',
    urgency: '',
    category: '',
    fields: ['name', 'sector', 'province', 'canton', 'operating_hours', 'accepted_types', 'needs'],
    format: 'readable',
  },
  {
    id: 'priority-needs',
    label: 'Necesidades críticas',
    description: 'Solo insumos marcados con urgencia crítica en entidades verificadas',
    scope: 'needs',
    province: '',
    emergencyType: '',
    sector: '',
    status: 'activo',
    urgency: 'critica',
    category: '',
    fields: ['name', 'province', 'canton', 'operating_hours', 'needs', 'anchor_hash'],
    format: 'readable',
  },
  {
    id: 'validated-emergencies',
    label: 'Emergencias validadas',
    description: 'Registro dinámico de eventos confirmados con fuentes oficiales',
    scope: 'emergencies',
    province: '',
    emergencyType: '',
    sector: '',
    status: '',
    urgency: '',
    category: '',
    fields: ['name', 'province', 'operational_status', 'anchor_hash'],
    format: 'readable',
  },
  {
    id: 'lnd-audit',
    label: 'Feed verificable .lnd',
    description: 'Bloques LANDDY 1.1 listos para Paquidermus MCP y QGIS/GeoJSON',
    scope: 'centers',
    province: '',
    emergencyType: '',
    sector: '',
    status: 'activo',
    urgency: '',
    category: '',
    fields: [
      'name',
      'slug',
      'sector',
      'province',
      'canton',
      'address_line',
      'coords',
      'operational_status',
      'operating_hours',
      'accepted_types',
      'needs',
      'anchor_hash',
    ],
    format: 'lnd',
  },
];

function shortHash(input: string): string {
  // Deterministic lightweight client hash (FNV-1a 64-bit style hex) strictly for local preview anchors
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(4, '0')
  ).slice(0, 12);
}

function csvCell(val: unknown): string {
  const s = String(val ?? '');
  return `"${s.replaceAll('"', '""')}"`;
}

function urgencyLabel(urgency: string): string {
  if (urgency === 'critica') return 'Crítica';
  if (urgency === 'alta') return 'Alta';
  if (urgency === 'media') return 'Media';
  return 'Cubierta';
}

function statusLabel(status: string): string {
  if (status === 'activo') return 'Activo';
  if (status === 'saturado') return 'Saturado';
  return 'Cerrado temporal';
}

interface PaquidermusHit {
  path?: string;
  id?: string;
  ref?: string;
  anchor?: string;
  type?: string;
  title?: string;
  content?: string;
  excerpt?: string;
  score?: number;
}

export default function LndReportBuilder({ centers, onOpenVerification }: LndReportBuilderProps) {
  const [scope, setScope] = useState<ReportScope>('centers');
  const [selectedFields, setSelectedFields] = useState<SelectableField[]>([
    'name',
    'province',
    'canton',
    'operational_status',
    'operating_hours',
    'needs',
    'anchor_hash',
  ]);
  const [provinceFilter, setProvinceFilter] = useState('');
  const [emergencyFilter, setEmergencyFilter] = useState<EmergencyTypeId | ''>('');
  const [sectorFilter, setSectorFilter] = useState<EntitySector | ''>('');
  const [statusFilter, setStatusFilter] = useState('');
  const [urgencyFilter, setUrgencyFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [format, setFormat] = useState<OutputFormat>('readable');
  const [validatedEmergencies, setValidatedEmergencies] = useState<RegisteredEmergency[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/v1/emergencies?only_active=true')
      .then((r) => r.json())
      .then((json) => {
        if (active && Array.isArray(json.emergencies)) {
          setValidatedEmergencies(json.emergencies);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Optional live Paquidermus MCP query
  const [mcpQuery, setMcpQuery] = useState('');
  const [mcpMode, setMcpMode] = useState<PaquidermusMode>('search');
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [mcpHits, setMcpHits] = useState<PaquidermusHit[] | null>(null);
  const [mcpMeta, setMcpMeta] = useState<{ namespace?: string; mode?: string } | null>(null);

  const [syncLoading, setSyncLoading] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const filteredEmergencies = useMemo(() => {
    return validatedEmergencies.filter((em) => {
      if (emergencyFilter && em.category !== emergencyFilter) return false;
      if (provinceFilter && !em.provinces.includes(provinceFilter)) return false;
      return true;
    });
  }, [validatedEmergencies, emergencyFilter, provinceFilter]);

  const provinces = useMemo(
    () => Array.from(new Set(centers.map((c) => c.province))).sort(),
    [centers]
  );

  const toggleField = (field: SelectableField) => {
    setSelectedFields((prev) => {
      if (prev.includes(field)) {
        return prev.length > 1 ? prev.filter((f) => f !== field) : prev;
      }
      return [...prev, field];
    });
  };

  const applyPreset = (preset: ReportPreset) => {
    setScope(preset.scope);
    setProvinceFilter(preset.province);
    setEmergencyFilter(preset.emergencyType);
    setSectorFilter(preset.sector);
    setStatusFilter(preset.status);
    setUrgencyFilter(preset.urgency);
    setCategoryFilter(preset.category);
    setSelectedFields(preset.fields);
    setFormat(preset.format);
    setMcpQuery(preset.mcpQuery || '');
    setMcpHits(null);
    setMcpError(null);
  };

  const filteredCenters = useMemo(() => {
    return centers.filter((c) => {
      if (provinceFilter && c.province !== provinceFilter) return false;
      if (emergencyFilter && !c.emergency_types.includes(emergencyFilter)) return false;
      if (sectorFilter && c.sector !== sectorFilter) return false;
      if (statusFilter && c.operational_status !== statusFilter) return false;
      if (
        urgencyFilter &&
        !c.needs.some((n) => n.urgency === urgencyFilter)
      ) {
        return false;
      }
      if (
        categoryFilter &&
        !c.needs.some((n) => n.category === categoryFilter && n.urgency !== 'cubierta')
      ) {
        return false;
      }
      return true;
    });
  }, [centers, provinceFilter, emergencyFilter, sectorFilter, statusFilter, urgencyFilter, categoryFilter]);

  const flatNeeds = useMemo(() => {
    return filteredCenters.flatMap((c) =>
      c.needs
        .filter((n) => {
          if (urgencyFilter && n.urgency !== urgencyFilter) return false;
          if (categoryFilter && n.category !== categoryFilter) return false;
          if (!urgencyFilter && n.urgency === 'cubierta') return false;
          return true;
        })
        .map((n) => ({
          center: c,
          need: n,
          anchor: `${c.slug}#${shortHash(`${c.slug}|${n.item_name}|${n.urgency}`)}`,
        }))
    );
  }, [filteredCenters, urgencyFilter, categoryFilter]);

  const provinceStats = useMemo(() => {
    const map = new Map<
      string,
      {
        province: string;
        centers: number;
        active: number;
        saturated: number;
        criticalNeeds: number;
        highNeeds: number;
        totalActiveNeeds: number;
      }
    >();
    for (const c of filteredCenters) {
      const curr = map.get(c.province) || {
        province: c.province,
        centers: 0,
        active: 0,
        saturated: 0,
        criticalNeeds: 0,
        highNeeds: 0,
        totalActiveNeeds: 0,
      };
      curr.centers += 1;
      if (c.operational_status === 'activo') curr.active += 1;
      if (c.operational_status === 'saturado') curr.saturated += 1;
      for (const n of c.needs) {
        if (n.urgency === 'cubierta') continue;
        curr.totalActiveNeeds += 1;
        if (n.urgency === 'critica') curr.criticalNeeds += 1;
        if (n.urgency === 'alta') curr.highNeeds += 1;
      }
      map.set(c.province, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.criticalNeeds - a.criticalNeeds);
  }, [filteredCenters]);

  const hasField = (f: SelectableField) => selectedFields.includes(f);

  // Declarative GraphQL-style query preview reflecting the user's selections
  const queryPreview = useMemo(() => {
    const args: string[] = [];
    if (provinceFilter) args.push(`province: "${provinceFilter}"`);
    if (emergencyFilter) args.push(`emergencyType: "${emergencyFilter}"`);
    if (sectorFilter) args.push(`sector: "${sectorFilter}"`);
    if (statusFilter) args.push(`status: "${statusFilter}"`);
    if (urgencyFilter) args.push(`urgency: "${urgencyFilter}"`);
    if (categoryFilter) args.push(`category: "${categoryFilter}"`);
    if (mcpQuery.trim()) args.push(`paquidermusQuery: "${mcpQuery.trim()}"`);

    const argStr = args.length ? `(${args.join(', ')})` : '';
    const fieldsBlock =
      scope === 'provinces'
        ? ['province', 'centersCount', 'activeCount', 'saturatedCount', 'criticalNeeds', 'totalActiveNeeds']
        : selectedFields.map((f) => {
            if (f === 'needs') return 'needs { category item_name urgency quantity_needed }';
            if (f === 'coords') return 'coords { latitude longitude }';
            return f;
          });

    return [
      `query InformeAyudaEcuador {`,
      `  ${scope}${argStr} {`,
      ...fieldsBlock.map((line) => `    ${line}`),
      `  }`,
      `}`,
    ].join('\n');
  }, [scope, selectedFields, provinceFilter, emergencyFilter, sectorFilter, statusFilter, urgencyFilter, categoryFilter, mcpQuery]);

  // Structured serialized outputs
  const serializedOutput = useMemo(() => {
    const now = new Date().toISOString();

    if (format === 'lnd') {
      const lines = [
        '# Informe a la medida — ayudaecuador.online',
        '',
        `// profile: lnd-1.1 · scope: ${scope} · generated_at: ${now} · pii_redacted: true`,
        '',
        '---',
        '',
        '@source ayudaecuador-online',
        'title: ayudaecuador.online — Reporte filtrado de centros verificados',
        'type: referencia',
        'url: https://app.ayudaecuador.online/api/v1/public/centers.lnd',
        '@@',
        '',
      ];

      if (scope === 'emergencies') {
        for (const em of filteredEmergencies) {
          lines.push(`@claim ${em.code.toLowerCase()}`);
          lines.push(`text: ${em.title} (${em.provinces.join(', ')}) — ${EMERGENCY_ALERT_LABELS[em.alert_level]}.`);
          lines.push('certainty: Verified');
          lines.push(`source: ${em.sources[0]?.url || em.issuing_org}`);
          lines.push(`category: ${em.category}`);
          lines.push(`status: ${em.status}`);
          lines.push(`event_date: ${em.event_date}`);
          lines.push(`issuing_org: ${em.issuing_org}`);
          lines.push(`summary: ${em.summary}`);
          lines.push('@@');
          lines.push('');
        }
      } else if (scope === 'provinces') {
        for (const row of provinceStats) {
          lines.push(`@stat provincia-${row.province.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`);
          lines.push(`province: ${row.province}`);
          lines.push(`centers: ${row.centers}`);
          lines.push(`active: ${row.active}`);
          lines.push(`saturated: ${row.saturated}`);
          lines.push(`critical_needs: ${row.criticalNeeds}`);
          lines.push(`total_active_needs: ${row.totalActiveNeeds}`);
          lines.push('source: ayudaecuador-online');
          lines.push('@@');
          lines.push('');
        }
      } else {
        for (const c of filteredCenters) {
          const activeNeeds = c.needs.filter((n) => {
            if (urgencyFilter && n.urgency !== urgencyFilter) return false;
            if (categoryFilter && n.category !== categoryFilter) return false;
            return n.urgency !== 'cubierta';
          });
          const needsStr = activeNeeds
            .map((n) => `[${n.urgency}|${n.category}] ${n.item_name} (${n.quantity_needed})`)
            .join('; ');
          const hash = shortHash(`${c.slug}|${c.operational_status}|${needsStr}`);

          lines.push(`@claim ${c.slug}`);
          lines.push(`text: ${c.name} (${c.province} / ${c.canton}) — ${statusLabel(c.operational_status)}.`);
          lines.push('certainty: Verified');
          lines.push('source: ayudaecuador-online');
          if (hasField('slug')) lines.push(`slug: ${c.slug}`);
          if (hasField('sector')) lines.push(`sector: ${c.sector}`);
          if (hasField('entity_type')) lines.push(`entity_type: ${c.entity_type}`);
          if (hasField('province')) lines.push(`province: ${c.province}`);
          if (hasField('canton')) lines.push(`canton: ${c.canton}`);
          if (hasField('address_line')) lines.push(`address: ${c.address_line}`);
          if (hasField('coords')) lines.push(`coords: ${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)}`);
          if (hasField('operational_status')) lines.push(`operational_status: ${c.operational_status}`);
          if (hasField('operating_hours')) lines.push(`hours: ${c.operating_hours}`);
          if (hasField('emergency_types')) lines.push(`emergency_types: ${c.emergency_types.join(', ')}`);
          if (hasField('accepted_types')) lines.push(`accepted_types: ${c.accepted_types.join(', ')}`);
          if (hasField('needs')) lines.push(`needs: ${needsStr || 'Sin necesidades filtradas'}`);
          if (hasField('anchor_hash')) lines.push(`hash: ${hash}`);
          lines.push('@@');
          lines.push('');
        }
      }
      return lines.join('\n');
    }

    if (format === 'geojson') {
      return JSON.stringify(
        {
          type: 'FeatureCollection',
          name: `ayudaecuador_informe_${scope}`,
          generated_at: now,
          features: filteredCenters.map((c) => ({
            type: 'Feature',
            id: c.slug,
            geometry: { type: 'Point', coordinates: [c.longitude, c.latitude] },
            properties: {
              ...(hasField('name') ? { name: c.name } : {}),
              ...(hasField('slug') ? { slug: c.slug } : {}),
              ...(hasField('sector') ? { sector: c.sector } : {}),
              ...(hasField('province') ? { province: c.province } : {}),
              ...(hasField('canton') ? { canton: c.canton } : {}),
              ...(hasField('address_line') ? { address_line: c.address_line } : {}),
              ...(hasField('entity_type') ? { entity_type: c.entity_type } : {}),
              ...(hasField('operational_status') ? { operational_status: c.operational_status } : {}),
              ...(hasField('operating_hours') ? { operating_hours: c.operating_hours } : {}),
              ...(hasField('emergency_types') ? { emergency_types: c.emergency_types } : {}),
              ...(hasField('accepted_types') ? { accepted_types: c.accepted_types } : {}),
              ...(hasField('needs')
                ? { needs: c.needs.filter((n) => n.urgency !== 'cubierta') }
                : {}),
              ...(hasField('anchor_hash')
                ? { anchor_hash: shortHash(`${c.slug}|${c.operational_status}`) }
                : {}),
            },
          })),
        },
        null,
        2
      );
    }

    if (format === 'json') {
      if (scope === 'provinces') {
        return JSON.stringify({ scope, generated_at: now, data: provinceStats }, null, 2);
      }
      if (scope === 'needs') {
        return JSON.stringify(
          {
            scope,
            generated_at: now,
            data: flatNeeds.map(({ center, need, anchor }) => ({
              ...(hasField('name') ? { center_name: center.name } : {}),
              ...(hasField('slug') ? { center_slug: center.slug } : {}),
              ...(hasField('province') ? { province: center.province } : {}),
              ...(hasField('canton') ? { canton: center.canton } : {}),
              ...(hasField('address_line') ? { address_line: center.address_line } : {}),
              ...(hasField('operating_hours') ? { operating_hours: center.operating_hours } : {}),
              item: need,
              ...(hasField('anchor_hash') ? { anchor } : {}),
            })),
          },
          null,
          2
        );
      }
      return JSON.stringify(
        {
          scope,
          generated_at: now,
          data: filteredCenters.map((c) => {
            const obj: Record<string, unknown> = {};
            if (hasField('name')) obj.name = c.name;
            if (hasField('slug')) obj.slug = c.slug;
            if (hasField('sector')) obj.sector = c.sector;
            if (hasField('entity_type')) obj.entity_type = c.entity_type;
            if (hasField('province')) obj.province = c.province;
            if (hasField('canton')) obj.canton = c.canton;
            if (hasField('address_line')) obj.address_line = c.address_line;
            if (hasField('coords')) obj.coords = { latitude: c.latitude, longitude: c.longitude };
            if (hasField('operational_status')) obj.operational_status = c.operational_status;
            if (hasField('operating_hours')) obj.operating_hours = c.operating_hours;
            if (hasField('emergency_types')) obj.emergency_types = c.emergency_types;
            if (hasField('accepted_types')) obj.accepted_types = c.accepted_types;
            if (hasField('needs')) obj.needs = c.needs.filter((n) => n.urgency !== 'cubierta');
            if (hasField('anchor_hash')) obj.anchor_hash = shortHash(`${c.slug}|${c.operational_status}`);
            return obj;
          }),
        },
        null,
        2
      );
    }

    if (format === 'markdown') {
      const header = [
        `# Informe ayudaecuador.online`,
        `Generado: ${new Date().toLocaleString('es-EC', { timeZone: 'America/Guayaquil' })} · Solo centros verificados (sin PII)`,
        '',
      ];
      if (scope === 'provinces') {
        header.push('| Provincia | Centros | Activos | Saturados | Urgencia crítica | Total insumos |');
        header.push('| :--- | ---: | ---: | ---: | ---: | ---: |');
        for (const r of provinceStats) {
          header.push(`| ${r.province} | ${r.centers} | ${r.active} | ${r.saturated} | ${r.criticalNeeds} | ${r.totalActiveNeeds} |`);
        }
      } else if (scope === 'needs') {
        header.push('| Insumo | Categoría | Urgencia | Cantidad | Centro | Cantón |');
        header.push('| :--- | :--- | :--- | :--- | :--- | :--- |');
        for (const { center, need } of flatNeeds) {
          header.push(`| ${need.item_name} | ${need.category} | ${urgencyLabel(need.urgency)} | ${need.quantity_needed} | ${center.name} | ${center.canton} |`);
        }
      } else {
        for (const c of filteredCenters) {
          header.push(`## ${c.name}`);
          header.push(`- Ubicación: ${c.province} / ${c.canton} — ${c.address_line}`);
          header.push(`- Estado: ${statusLabel(c.operational_status)} · Horario: ${c.operating_hours}`);
          if (hasField('needs')) {
            const active = c.needs.filter((n) => n.urgency !== 'cubierta');
            if (active.length) {
              header.push(`- Necesidades: ${active.map((n) => `${n.item_name} (${urgencyLabel(n.urgency)}, ${n.quantity_needed})`).join('; ')}`);
            }
          }
          header.push('');
        }
      }
      return header.join('\n');
    }

    if (format === 'csv') {
      if (scope === 'provinces') {
        const rows = [['provincia', 'centros', 'activos', 'saturados', 'necesidades_criticas', 'necesidades_activas'].join(',')];
        for (const r of provinceStats) {
          rows.push([r.province, r.centers, r.active, r.saturated, r.criticalNeeds, r.totalActiveNeeds].map(csvCell).join(','));
        }
        return rows.join('\n');
      }
      if (scope === 'needs') {
        const rows = [['centro', 'provincia', 'canton', 'categoria', 'insumo', 'urgencia', 'cantidad', 'horario'].join(',')];
        for (const { center, need } of flatNeeds) {
          rows.push([center.name, center.province, center.canton, need.category, need.item_name, need.urgency, need.quantity_needed, center.operating_hours].map(csvCell).join(','));
        }
        return rows.join('\n');
      }
      const cols = selectedFields;
      const rows = [cols.join(',')];
      for (const c of filteredCenters) {
        const vals = cols.map((f) => {
          if (f === 'coords') return `${c.latitude.toFixed(6)},${c.longitude.toFixed(6)}`;
          if (f === 'emergency_types') return c.emergency_types.join('; ');
          if (f === 'accepted_types') return c.accepted_types.join('; ');
          if (f === 'needs') return c.needs.filter((n) => n.urgency !== 'cubierta').map((n) => `${n.item_name} (${n.urgency})`).join('; ');
          if (f === 'anchor_hash') return shortHash(`${c.slug}|${c.operational_status}`);
          return c[f as keyof PreviewCenter] ?? '';
        });
        rows.push(vals.map(csvCell).join(','));
      }
      return rows.join('\n');
    }

    return '';
  }, [format, scope, filteredCenters, flatNeeds, provinceStats, selectedFields, urgencyFilter, categoryFilter]);

  const handleRunPaquidermus = async () => {
    const q = mcpQuery.trim();
    if (q.length < 2) {
      setMcpError('Escribe al menos 2 caracteres para consultar en Paquidermus Index.');
      return;
    }
    setMcpLoading(true);
    setMcpError(null);
    setMcpHits(null);
    try {
      const res = await fetch('/api/integrations/paquidermus/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, mode: mcpMode, limit: 8 }),
      });
      const json = await res.json();
      if (!res.ok || !json.connected) {
        throw new Error(json.error || 'No se pudo consultar Paquidermus Index en este momento.');
      }
      const resultObj = json.result as { results?: PaquidermusHit[]; blocks?: PaquidermusHit[] } | PaquidermusHit[] | null;
      const hits: PaquidermusHit[] = Array.isArray(resultObj)
        ? resultObj
        : Array.isArray(resultObj?.results)
          ? resultObj.results
          : Array.isArray(resultObj?.blocks)
            ? resultObj.blocks
            : [];
      setMcpHits(hits);
      setMcpMeta({ namespace: json.namespace, mode: json.mode });
      pushToast({
        title: hits.length > 0 ? 'Respondió Paquidermus' : 'Paquidermus no devolvió bloques',
        detail: `${hits.length} resultado${hits.length === 1 ? '' : 's'} en modo ${json.mode || mcpMode}.`,
        tone: hits.length > 0 ? 'success' : 'warning',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error consultando el índice.';
      setMcpError(message);
      pushToast({ title: 'Error al consultar Paquidermus', detail: message, tone: 'error' });
    } finally {
      setMcpLoading(false);
    }
  };

  const handleSyncIndex = async () => {
    setSyncLoading(true);
    setSyncMessage(null);
    try {
      const res = await fetch('/api/integrations/paquidermus/sync', { method: 'POST' });
      const json = await res.json();
      if (!res.ok || !json.connected) {
        throw new Error(json.error || 'Paquidermus no respondió al sincronizar.');
      }
      const files = Array.isArray(json.indexed_files) ? json.indexed_files.join(', ') : 'centers.lnd';
      const message = `Índice sincronizado (${json.bytes_sent} bytes, ${files}) en ${json.namespace}.`;
      setSyncMessage(message);
      pushToast({ title: 'Sincronización con Paquidermus lista', detail: message, tone: 'success' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo sincronizar el índice.';
      setSyncMessage(message);
      pushToast({ title: 'No se pudo sincronizar Paquidermus', detail: message, tone: 'error' });
    } finally {
      setSyncLoading(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyTextWithToast(text, key === 'query' ? 'Consulta copiada' : 'Salida copiada');
    if (!ok) return;
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleDownload = () => {
    const extMap: Record<OutputFormat, { ext: string; mime: string }> = {
      readable: { ext: 'md', mime: 'text/markdown;charset=utf-8' },
      lnd: { ext: 'lnd', mime: 'text/plain;charset=utf-8' },
      json: { ext: 'json', mime: 'application/json;charset=utf-8' },
      geojson: { ext: 'geojson', mime: 'application/geo+json;charset=utf-8' },
      markdown: { ext: 'md', mime: 'text/markdown;charset=utf-8' },
      csv: { ext: 'csv', mime: 'text/csv;charset=utf-8' },
    };
    const meta = extMap[format];
    const content = format === 'readable' ? JSON.stringify(filteredCenters, null, 2) : serializedOutput;
    const blob = new Blob([content], { type: meta.mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `informe-ayudaecuador-${scope}.${meta.ext}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    pushToast({ title: 'Informe exportado', detail: link.download, tone: 'success' });
  };

  const resetFilters = () => {
    setProvinceFilter('');
    setEmergencyFilter('');
    setSectorFilter('');
    setStatusFilter('');
    setUrgencyFilter('');
    setCategoryFilter('');
    setMcpQuery('');
    setMcpHits(null);
    setMcpError(null);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-emerald-700 mb-2">
            LANDDY .lnd 1.1 · Paquidermus Index MCP · Sin datos personales
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Constructor de informes a la medida
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
            Elige exactamente qué datos necesitas, filtra por provincia o urgencia y obtén un informe listo para leer, compartir o consumir por agentes IA y herramientas GIS.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleSyncIndex}
            disabled={syncLoading}
            className="nb-btn px-4 py-2 text-xs inline-flex items-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncLoading ? 'animate-spin' : ''}`} />
            {syncLoading ? 'Sincronizando...' : 'Sincronizar índice'}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="nb-btn nb-btn-primary px-4 py-2 text-xs inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar informe
          </button>
        </div>
      </div>

      {syncMessage && (
        <div className="text-xs text-slate-700 bg-slate-100 border border-slate-200 rounded-lg px-4 py-2.5">
          {syncMessage}
        </div>
      )}

      {/* Neutral structural presets — never guess or hardcode stale crises */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {REPORT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => applyPreset(preset)}
            className="text-left p-4 rounded-xl bg-white border border-slate-200 hover:border-emerald-600 transition-colors cursor-pointer"
          >
            <p className="text-sm font-semibold text-slate-900">{preset.label}</p>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">{preset.description}</p>
          </button>
        ))}
      </div>

      {/* Main Split Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Visual Query Composer */}
        <aside className="lg:col-span-4 surface-panel p-5 space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <SlidersHorizontal className="w-4 h-4 text-emerald-700" />
              <span>Configurar consulta</span>
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Limpiar
            </button>
          </div>

          {/* Scope selector */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-600">Tipo de informe</p>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'centers', label: 'Centros' },
                { id: 'needs', label: 'Insumos' },
                { id: 'provinces', label: 'Provincias' },
                { id: 'emergencies', label: `Emergencias (${validatedEmergencies.length})` },
              ] as const).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScope(item.id)}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    scope === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Filters */}
          <div className="space-y-3 border-t border-slate-100 pt-5">
            <p className="text-xs font-medium text-slate-600">Filtros</p>
            <div className="space-y-2.5">
              <select
                value={emergencyFilter}
                onChange={(e) => setEmergencyFilter(e.target.value as EmergencyTypeId | '')}
                aria-label="Filtrar por tipo de evento"
                className="nb-input w-full px-3 py-2 text-xs"
              >
                <option value="">Tipo de evento: todos</option>
                {EMERGENCY_CATEGORIES.map((em) => (
                  <option key={em.id} value={em.id}>{em.shortLabel}</option>
                ))}
              </select>

              <select
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value as EntitySector | '')}
                aria-label="Filtrar por sector"
                className="nb-input w-full px-3 py-2 text-xs"
              >
                <option value="">Todos los sectores</option>
                {(Object.keys(ENTITY_SECTOR_LABELS) as EntitySector[]).map((sec) => (
                  <option key={sec} value={sec}>{ENTITY_SECTOR_LABELS[sec]}</option>
                ))}
              </select>

              <select
                value={provinceFilter}
                onChange={(e) => setProvinceFilter(e.target.value)}
                aria-label="Filtrar por provincia"
                className="nb-input w-full px-3 py-2 text-sm"
              >
                <option value="">Todas las provincias</option>
                {provinces.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filtrar por estado"
                  className="nb-input w-full px-3 py-2 text-xs"
                >
                  <option value="">Estado: todos</option>
                  <option value="activo">Activo</option>
                  <option value="saturado">Saturado</option>
                  <option value="cerrado_temporal">Cerrado</option>
                </select>

                <select
                  value={urgencyFilter}
                  onChange={(e) => setUrgencyFilter(e.target.value)}
                  aria-label="Filtrar por urgencia"
                  className="nb-input w-full px-3 py-2 text-xs"
                >
                  <option value="">Urgencia: todas</option>
                  <option value="critica">Crítica</option>
                  <option value="alta">Alta</option>
                  <option value="media">Media</option>
                </select>
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filtrar por categoría"
                className="nb-input w-full px-3 py-2 text-xs"
              >
                <option value="">Categoría: todas</option>
                {NEED_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* GraphQL-style field toggles */}
          {scope !== 'provinces' && (
            <div className="space-y-2.5 border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-600">Campos a incluir</p>
                <span className="text-xs text-slate-400 tabular-nums">{selectedFields.length} seleccionados</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {FIELD_OPTIONS.map((opt) => {
                  const active = selectedFields.includes(opt.id);
                  return (
                    <label
                      key={opt.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md hover:bg-slate-50 cursor-pointer text-xs"
                    >
                      <span className="flex items-center gap-2 text-slate-700">
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleField(opt.id)}
                          className="accent-emerald-700 rounded"
                        />
                        <span>{opt.label}</span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">{opt.id}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional live Paquidermus Index MCP search */}
          <div className="space-y-2.5 border-t border-slate-100 pt-5">
            <p className="text-xs font-medium text-slate-600">Consulta verificable en Paquidermus</p>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'search', label: 'Búsqueda' },
                { id: 'context', label: 'Contexto' },
                { id: 'recall', label: 'Recall' },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMcpMode(m.id)}
                  className={`flex-1 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    mcpMode === m.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={mcpQuery}
                onChange={(e) => setMcpQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRunPaquidermus();
                }}
                placeholder="Ej: agua Portoviejo"
                className="nb-input flex-1 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={handleRunPaquidermus}
                disabled={mcpLoading}
                className="nb-btn nb-btn-primary px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
              >
                <Search className="w-3.5 h-3.5" />
                {mcpLoading ? '...' : 'Buscar'}
              </button>
            </div>
            {mcpError && <p className="text-xs text-red-700">{mcpError}</p>}
          </div>
        </aside>

        {/* Right: Query preview + Output studio */}
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Declarative GraphQL-style query preview */}
          <div className="rounded-xl bg-slate-900 text-slate-100 p-4">
            <div className="flex items-center justify-between gap-4 mb-3">
              <span className="text-xs font-medium text-slate-400">
                Consulta declarativa · {filteredCenters.length} centros · {flatNeeds.length} insumos activos
              </span>
              <button
                type="button"
                onClick={() => handleCopy('query', queryPreview)}
                className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'query' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'query' ? 'Copiado' : 'Copiar consulta'}
              </button>
            </div>
            <pre className="font-mono text-xs leading-relaxed text-emerald-300 overflow-x-auto">
              {queryPreview}
            </pre>
          </div>

          {/* Live Paquidermus MCP Citations (when executed) */}
          {mcpHits !== null && (
            <div className="surface-panel p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-900">
                  Citas verificadas desde Paquidermus Index
                </p>
                <span className="text-xs text-slate-500 tabular-nums">
                  {mcpMeta?.namespace || 'ayudaecuador'} · {mcpMeta?.mode || mcpMode} · {mcpHits.length} resultados
                </span>
              </div>
              {mcpHits.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No se encontraron bloques para esa consulta. Prueba con otra palabra clave o sincroniza el índice.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {mcpHits.map((hit, idx) => (
                    <div key={`${hit.anchor || hit.id || idx}`} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <p className="text-sm font-medium text-slate-900">
                        {hit.title || hit.id || hit.ref || 'Bloque verificado'}
                      </p>
                      {(hit.excerpt || hit.content) && (
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {hit.excerpt || hit.content}
                        </p>
                      )}
                      <p className="font-mono text-[11px] text-slate-400 break-all">
                        {hit.anchor || hit.ref || hit.path}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Output Format Switcher + Viewer */}
          <div className="surface-panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
              <div className="flex flex-wrap items-center gap-1">
                {([
                  { id: 'readable', label: 'Vista legible' },
                  { id: 'lnd', label: 'LANDDY .lnd' },
                  { id: 'json', label: 'JSON' },
                  { id: 'geojson', label: 'GeoJSON' },
                  { id: 'markdown', label: 'Markdown' },
                  { id: 'csv', label: 'CSV' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFormat(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      format === tab.id
                        ? 'bg-white text-slate-900 border border-slate-200 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {format !== 'readable' && (
                <button
                  type="button"
                  onClick={() => handleCopy('output', serializedOutput)}
                  className="text-xs font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'output' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'output' ? 'Copiado' : 'Copiar salida'}
                </button>
              )}
            </div>

            {format === 'readable' ? (
              <div className="p-5 overflow-x-auto">
                {scope === 'emergencies' ? (
                  filteredEmergencies.length === 0 ? (
                    <div className="py-10 text-center space-y-3">
                      <p className="text-sm font-medium text-slate-800">
                        No hay emergencias activas validadas registradas todavía.
                      </p>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Este constructor no inventa ni precarga emergencias antiguas. Regístralas con su fuente oficial en la mesa de Verificación para incluirlas aquí.
                      </p>
                      {onOpenVerification && (
                        <button
                          type="button"
                          onClick={onOpenVerification}
                          className="nb-btn nb-btn-primary px-4 py-2 text-xs cursor-pointer"
                        >
                          Ir a Verificación y emergencias
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {filteredEmergencies.map((em) => (
                        <div key={em.id} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                            <span className="font-semibold text-emerald-700">
                              {EMERGENCY_STATUS_LABELS[em.status]} · {EMERGENCY_ALERT_LABELS[em.alert_level]}
                            </span>
                            <span className="font-mono text-slate-400">{em.code} · {em.event_date}</span>
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900">{em.title}</h3>
                          <p className="text-xs text-slate-500">
                            {EMERGENCY_CATEGORY_LABELS[em.category]} · {em.provinces.join(', ')} · {em.issuing_org}
                          </p>
                          <p className="text-xs text-slate-600 leading-relaxed">{em.summary}</p>
                          <div className="flex flex-wrap gap-3 text-xs pt-0.5">
                            {em.sources.map((src, i) => (
                              <a
                                key={`${em.id}-s-${i}`}
                                href={src.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-emerald-700 underline underline-offset-2 inline-flex items-center gap-1"
                              >
                                {src.label}
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : scope === 'provinces' ? (
                  provinceStats.length === 0 ? (
                    <EmptyReportState onReset={resetFilters} />
                  ) : (
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                          <th className="py-2.5 pr-4">Provincia</th>
                          <th className="py-2.5 px-3 text-right">Centros</th>
                          <th className="py-2.5 px-3 text-right">Activos</th>
                          <th className="py-2.5 px-3 text-right">Saturados</th>
                          <th className="py-2.5 px-3 text-right">Críticas</th>
                          <th className="py-2.5 pl-3 text-right">Total insumos</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {provinceStats.map((r) => (
                          <tr key={r.province} className="hover:bg-slate-50">
                            <td className="py-2.5 pr-4 font-medium text-slate-900">{r.province}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">{r.centers}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700">{r.active}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-amber-700">{r.saturated}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-red-700">{r.criticalNeeds}</td>
                            <td className="py-2.5 pl-3 text-right tabular-nums text-slate-700">{r.totalActiveNeeds}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )
                ) : scope === 'needs' ? (
                  flatNeeds.length === 0 ? (
                    <EmptyReportState onReset={resetFilters} />
                  ) : (
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                          <th className="py-2.5 pr-4">Insumo</th>
                          <th className="py-2.5 px-3">Urgencia</th>
                          <th className="py-2.5 px-3">Cantidad</th>
                          {hasField('name') && <th className="py-2.5 px-3">Centro</th>}
                          {hasField('canton') && <th className="py-2.5 pl-3">Ubicación</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {flatNeeds.map(({ center, need, anchor }) => (
                          <tr key={anchor} className="hover:bg-slate-50">
                            <td className="py-2.5 pr-4">
                              <p className="font-medium text-slate-900">{need.item_name}</p>
                              <p className="text-xs text-slate-500 capitalize">{need.category}</p>
                            </td>
                            <td className={`py-2.5 px-3 text-xs font-semibold whitespace-nowrap ${
                              need.urgency === 'critica' ? 'text-red-700' : need.urgency === 'alta' ? 'text-amber-700' : 'text-slate-600'
                            }`}>
                              {urgencyLabel(need.urgency)}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-700 tabular-nums whitespace-nowrap">{need.quantity_needed}</td>
                            {hasField('name') && <td className="py-2.5 px-3 text-xs text-slate-700">{center.name}</td>}
                            {hasField('canton') && (
                              <td className="py-2.5 pl-3 text-xs text-slate-500 whitespace-nowrap">
                                {center.province} / {center.canton}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )
                ) : filteredCenters.length === 0 ? (
                  <EmptyReportState onReset={resetFilters} />
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredCenters.map((c) => {
                      const activeNeeds = c.needs.filter((n) => n.urgency !== 'cubierta');
                      const hash = shortHash(`${c.slug}|${c.operational_status}`);
                      return (
                        <div key={c.slug} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h3 className="text-sm font-semibold text-slate-900">
                              {hasField('name') ? c.name : c.slug}
                            </h3>
                            {hasField('operational_status') && (
                              <span className={`text-xs font-medium ${
                                c.operational_status === 'activo'
                                  ? 'text-emerald-700'
                                  : c.operational_status === 'saturado'
                                    ? 'text-amber-700'
                                    : 'text-slate-500'
                              }`}>
                                {statusLabel(c.operational_status)}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">
                            {[
                              hasField('province') && hasField('canton')
                                ? `${c.province} / ${c.canton}`
                                : hasField('province')
                                  ? c.province
                                  : hasField('canton')
                                    ? c.canton
                                    : null,
                              hasField('address_line') ? c.address_line : null,
                              hasField('operating_hours') ? c.operating_hours : null,
                              hasField('sector') ? ENTITY_SECTOR_LABELS[c.sector] : null,
                              hasField('entity_type') ? c.entity_type : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          {hasField('accepted_types') && (
                            <p className="text-xs text-slate-500">
                              <span className="font-medium text-slate-700">Acepta:</span>{' '}
                              {c.accepted_types.map((t) => NEED_CATEGORY_LABEL[t] || t).join(', ')}
                            </p>
                          )}
                          {hasField('needs') && activeNeeds.length > 0 && (
                            <p className="text-xs text-slate-700 leading-relaxed">
                              {activeNeeds
                                .map((n) => `${n.item_name} (${urgencyLabel(n.urgency)}, ${n.quantity_needed})`)
                                .join(' · ')}
                            </p>
                          )}
                          {(hasField('coords') || hasField('anchor_hash')) && (
                            <p className="font-mono text-[11px] text-slate-400">
                              {[
                                hasField('coords') ? `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}` : null,
                                hasField('anchor_hash') ? `h:${hash}` : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <pre className="p-5 font-mono text-xs leading-relaxed text-slate-800 bg-white overflow-x-auto max-h-[540px] overflow-y-auto">
                {serializedOutput}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function EmptyReportState({ onReset }: { onReset: () => void }) {
  return (
    <div className="py-10 text-center space-y-3">
      <p className="text-sm text-slate-600">No hay registros que coincidan con los filtros actuales.</p>
      <button type="button" onClick={onReset} className="nb-btn px-4 py-2 text-xs cursor-pointer">
        Restablecer filtros
      </button>
    </div>
  );
}
