import { useEffect, useMemo, useState } from 'react';
import { Button, Choices, Empty, Fields, List, Row, SelectField, TextField } from './ui/admin';
import { ECUADOR_PROVINCES, type NeedCategory, type PreviewCenter } from '../types/sitedeck';

export type HelpModeId = 'donate' | 'volunteer' | 'compute' | 'verify';

interface SemanticHit {
  kind: 'center' | 'source' | 'activity';
  id: string;
  title: string;
  subtitle: string;
  province: string;
  sector_or_tier: string;
  score: number;
  matched_terms: string[];
  expanded_concepts: string[];
  href_hash?: string;
}

interface QuickHelpCompassProps {
  centers: PreviewCenter[];
  onGoDonate: (province: string) => void;
  onGoVolunteer: (province: string, openWorkerTab?: boolean) => void;
  onGoVerify: () => void;
  onGoInfra: () => void;
  onFocusCenter: (slug: string) => void;
  onSelectProvinceFilter: (province: string) => void;
}

const HELP_MODES: Array<{
  id: HelpModeId;
  label: string;
  hint: string;
  resources: Array<{ id: string; label: string; category?: NeedCategory }>;
}> = [
  {
    id: 'donate',
    label: 'Donar insumos',
    hint: 'Aportes físicos verificables',
    resources: [
      { id: 'agua', label: 'Agua', category: 'agua' },
      { id: 'alimentos', label: 'Alimentos / víveres', category: 'alimentos' },
      { id: 'medicina', label: 'Medicinas / higiene', category: 'medicina' },
      { id: 'ropa', label: 'Ropa y cobijas', category: 'ropa' },
      { id: 'veterinaria', label: 'Mascotas / alimento', category: 'veterinaria' },
    ],
  },
  {
    id: 'volunteer',
    label: 'Ir en persona',
    hint: 'Turnos, logística y campo',
    resources: [
      { id: 'logistica', label: 'Logística y acopio', category: 'logistica' },
      { id: 'transporte', label: 'Vehículo 4x4', category: 'logistica' },
      { id: 'rescate', label: 'Apoyo a brigada', category: 'rescate' },
      { id: 'salud', label: 'Primeros auxilios', category: 'medicina' },
    ],
  },
  {
    id: 'compute',
    label: 'Ayudar desde casa',
    hint: 'Verificación remota con autoría',
    resources: [
      { id: 'fuentes', label: 'Revisar fuentes' },
      { id: 'extract', label: 'Extraer texto de avisos' },
      { id: 'duplicados', label: 'Detectar duplicados' },
      { id: 'offline', label: 'Guardar datos sin conexión' },
    ],
  },
  {
    id: 'verify',
    label: 'Reportar o verificar',
    hint: 'Vías, daños o rumores',
    resources: [
      { id: 'infra', label: 'Vía cerrada / puente / daño' },
      { id: 'noticia', label: 'Enlace o foto de redes' },
      { id: 'emergencia', label: 'Fuente oficial nueva' },
    ],
  },
];

export default function QuickHelpCompass({
  centers,
  onGoDonate,
  onGoVolunteer,
  onGoVerify,
  onGoInfra,
  onFocusCenter,
  onSelectProvinceFilter,
}: QuickHelpCompassProps) {
  const [mode, setMode] = useState<HelpModeId>('donate');
  const [resourceId, setResourceId] = useState<string>('agua');
  const [province, setProvince] = useState<string>('');
  const [smartQuery, setSmartQuery] = useState<string>('');
  const [searchHits, setSearchHits] = useState<SemanticHit[]>([]);
  const [searching, setSearching] = useState(false);

  const activeModeSpec = HELP_MODES.find((m) => m.id === mode) || HELP_MODES[0];

  const handleSelectMode = (nextMode: HelpModeId) => {
    setMode(nextMode);
    const nextSpec = HELP_MODES.find((m) => m.id === nextMode);
    if (nextSpec?.resources[0]) {
      setResourceId(nextSpec.resources[0].id);
    }
  };

  // Debounced in-process semantic search (zvec / ontology-inspired)
  useEffect(() => {
    const trimmed = smartQuery.trim();
    if (trimmed.length < 2) {
      setSearchHits([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({ q: trimmed, limit: '5' });
        if (province) params.set('province', province);
        const res = await fetch(`/api/v1/search/semantic?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as {
            hits?: SemanticHit[];
          };
          setSearchHits(Array.isArray(data.hits) ? data.hits : []);
        }
      } catch {
        setSearchHits([]);
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [smartQuery, province]);

  // Instant zero-latency matching over live verified centers (State/MTDH priority first)
  const matchedCenters = useMemo(() => {
    const selectedResource = activeModeSpec.resources.find((r) => r.id === resourceId);
    const needCategory = selectedResource?.category;

    const pool = centers.filter((c) => {
      if (province && c.province !== province) return false;
      if (needCategory && (mode === 'donate' || mode === 'volunteer')) {
        const hasNeed = c.needs.some((n) => n.category === needCategory && n.urgency !== 'cubierta');
        if (hasNeed) return true;
        // Keep official state points reachable even if their general catalog doesn't list the exact tag
        return c.sector === 'publico';
      }
      return true;
    });

    const scored = pool.map((c) => {
      let score = c.sector === 'publico' ? 40 : c.sector === 'privado' ? 20 : c.sector === 'ong' ? 15 : 5;
      if (needCategory) {
        if (c.needs.some((n) => n.category === needCategory && n.urgency === 'critica')) score += 30;
        else if (c.needs.some((n) => n.category === needCategory && n.urgency === 'alta')) score += 20;
        else if (c.needs.some((n) => n.category === needCategory)) score += 10;
      }
      if (c.operational_status === 'activo') score += 5;
      return { center: c, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 3).map((x) => x.center);
  }, [centers, province, mode, resourceId, activeModeSpec]);

  const handlePrimaryAction = () => {
    if (province) onSelectProvinceFilter(province);
    if (mode === 'donate') {
      onGoDonate(province);
    } else if (mode === 'volunteer') {
      onGoVolunteer(province, false);
    } else if (mode === 'compute') {
      onGoVolunteer(province, true);
    } else if (resourceId === 'infra') {
      onGoInfra();
    } else {
      onGoVerify();
    }
  };

  const primaryLabel =
    mode === 'donate'
      ? 'Registrar una donación'
      : mode === 'volunteer'
        ? 'Registrarme'
        : mode === 'compute'
          ? 'Ver tareas'
          : resourceId === 'infra'
            ? 'Reportar un daño'
            : 'Verificar';

  const searchingNow = smartQuery.trim().length >= 2;

  return (
    <>
      <TextField
        type="search"
        label="Buscar un centro o una necesidad"
        hint="Ejemplo: botellones en Manabí"
        value={smartQuery}
        onChange={(e) => setSmartQuery(e.target.value)}
      />

      {searchingNow ? (
        searchHits.length === 0 ? (
          searching ? <p role="status">Buscando…</p> : (
            <Empty title={`No encontramos «${smartQuery.trim()}»`}>Prueba con una provincia o con palabras como agua, medicina o albergue.</Empty>
          )
        ) : (
          <List label="Resultados">
            {searchHits.map((hit) => (
              <Row
                key={`${hit.kind}:${hit.id}`}
                title={hit.title}
                meta={[hit.province, hit.subtitle].filter(Boolean).join(' · ')}
                aside={hit.kind !== 'activity' && (
                  <Button variant="quiet" compact onClick={() => (hit.kind === 'center' ? onFocusCenter(hit.id) : onGoVerify())}>
                    {hit.kind === 'center' ? 'Ver centro' : 'Ver fuente'}
                  </Button>
                )}
              />
            ))}
          </List>
        )
      ) : (
        <>
          <Choices label="Forma de ayudar" options={HELP_MODES} value={mode} onChange={handleSelectMode} />
          <Fields two>
            <SelectField label={mode === 'verify' ? 'Qué quieres revisar' : 'Con qué'} value={resourceId} onChange={(e) => setResourceId(e.target.value)}>
              {activeModeSpec.resources.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </SelectField>
            <SelectField label="Dónde" value={province} onChange={(e) => setProvince(e.target.value)}>
              <option value="">Todo Ecuador</option>
              {ECUADOR_PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
            </SelectField>
          </Fields>
          {(mode === 'donate' || mode === 'volunteer') && matchedCenters.length > 0 && (
            <List label="Centros sugeridos">
              {matchedCenters.map((center) => (
                <Row
                  key={center.slug}
                  title={center.name}
                  meta={[center.address_line, center.canton, center.province].filter(Boolean).join(', ')}
                  aside={<Button variant="quiet" compact onClick={() => onFocusCenter(center.slug)}>Ver centro</Button>}
                />
              ))}
            </List>
          )}
          <div><Button onClick={handlePrimaryAction}>{primaryLabel}</Button></div>
        </>
      )}
    </>
  );
}
