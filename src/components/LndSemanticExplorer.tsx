import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Download, RefreshCw, Search, TriangleAlert } from 'lucide-react';
import {
  Actions, Button, Empty, Facts, Fields, List, More, Notice, OutLink, Page, Row, Section, SelectField, Status, TextField, Toolbar,
} from './ui/admin';

interface ParsedLndBlock {
  id: string;
  type: string;
  hash: string;
  fields: Record<string, string>;
  raw: string;
}

interface OfflinePackCache {
  raw: string;
  sha256: string;
  savedAt: string;
  blockCount: number;
  byteSize: number;
}

interface ScoredLndResult {
  block: ParsedLndBlock;
  score: number;
  matchedTerms: string[];
}

interface OpenDataset {
  id: string;
  title: string;
  summary: string;
  organization: string;
  updated_at: string;
  url: string;
  formats: string[];
  resources: Array<{ name: string; format: string; url: string }>;
}

interface DatosAbiertosResponse {
  source: string;
  status: 'live_ckan' | 'blocked_by_upstream' | 'unavailable';
  total_found?: number;
  query: string;
  official_search_url: string;
  message?: string;
  datasets: OpenDataset[];
}

const PRE = 'bg-[var(--pub-sunken)] p-4 rounded-lg overflow-auto text-sm';

const OFFLINE_PACK_KEY = 'ayudaec_lnd_offline_pack';

const TYPE_LABELS: Record<string, string> = {
  centro_oficial_verificado: 'Punto oficial',
  centro_verificado: 'Centro verificado',
  elnino_necesidad: 'Se necesita',
  elnino_acopio: 'Centro de acopio',
  elnino_albergue: 'Albergue',
  elnino_organizacion: 'Organización',
  elnino_via: 'Vía',
  elnino_alerta: 'Alerta',
  emergencia_validada: 'Emergencia comprobada',
  verificacion_periodistica: 'Noticia comprobada',
  resumen_voluntarios: 'Voluntarios',
};

const QUICK_QUESTIONS = [
  '¿Dónde hay centros de acopio activos?',
  '¿Qué insumos médicos o agua se necesitan?',
  '¿Qué verificaciones recientes existen?',
  '¿Cuántos voluntarios hay registrados?',
];

function parseLndBlocks(raw: string): ParsedLndBlock[] {
  const blocks: ParsedLndBlock[] = [];
  const regex = /@block\s+([^\n]+)\n([\s\S]*?)@@/g;
  let match: RegExpExecArray | null = regex.exec(raw);

  while (match !== null) {
    const headerId = match[1].trim();
    const body = match[2].trim();
    const fields: Record<string, string> = {};
    let hash = '';

    for (const line of body.split('\n')) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (key === 'h') {
        hash = val;
      } else if (key) {
        fields[key] = val;
      }
    }

    blocks.push({
      id: fields.id || headerId,
      type: fields.tipo || 'registro',
      hash,
      fields,
      raw: `@block ${headerId}\n${body}\n@@`,
    });
    match = regex.exec(raw);
  }
  return blocks;
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const STOPWORDS = new Set([
  'de',
  'la',
  'el',
  'en',
  'y',
  'a',
  'los',
  'las',
  'un',
  'una',
  'por',
  'para',
  'con',
  'que',
  'cual',
  'cuales',
  'donde',
  'hay',
  'se',
  'es',
  'son',
  'mas',
  'del',
  'al',
  'o',
]);

function searchLocalBlocks(blocks: ParsedLndBlock[], query: string): ScoredLndResult[] {
  const clean = normalizeText(query).replace(/[^a-z0-9\s]/g, ' ');
  const terms = Array.from(
    new Set(
      clean
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    )
  );

  if (terms.length === 0) {
    return blocks.slice(0, 12).map((block) => ({ block, score: 1, matchedTerms: [] }));
  }

  const scored: ScoredLndResult[] = [];
  for (const block of blocks) {
    const titleText = normalizeText(
      `${block.fields.nombre || ''} ${block.fields.titulo || ''} ${block.fields.provincia || ''} ${block.type}`
    );
    const bodyText = normalizeText(block.raw);
    let score = 0;
    const matchedTerms: string[] = [];

    for (const term of terms) {
      if (titleText.includes(term)) {
        score += 4;
        matchedTerms.push(term);
      } else if (bodyText.includes(term)) {
        score += 2;
        matchedTerms.push(term);
      }
    }

    if (score > 0) {
      scored.push({ block, score, matchedTerms });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, 12);
}

function readCachedPack(): OfflinePackCache | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_PACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflinePackCache;
    if (parsed && typeof parsed.raw === 'string') return parsed;
    return null;
  } catch {
    return null;
  }
}

function saveCachedPack(pack: OfflinePackCache): void {
  try {
    window.localStorage.setItem(OFFLINE_PACK_KEY, JSON.stringify(pack));
  } catch {
    // Ignore quota errors
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function isSafeHttps(url: string | undefined): url is string {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('http://');
}

function extractReadableSnippet(rawResult: unknown): string {
  if (!rawResult) return '';
  if (typeof rawResult === 'string') return rawResult.trim();
  if (typeof rawResult === 'object') {
    const rec = rawResult as Record<string, unknown>;
    if (typeof rec.answer === 'string') return rec.answer;
    if (typeof rec.summary === 'string') return rec.summary;
    if (typeof rec.context === 'string') return rec.context;
    if (Array.isArray(rec.results) && rec.results.length === 0) return '';
    if (Array.isArray(rec.hits) && rec.hits.length === 0) return '';
    try {
      return JSON.stringify(rawResult, null, 2).slice(0, 2400);
    } catch {
      return '';
    }
  }
  return '';
}

function hasLivePaquidermusHits(rawResult: unknown): boolean {
  if (!rawResult) return false;
  if (typeof rawResult === 'string') return rawResult.trim().length > 0;
  if (typeof rawResult === 'object') {
    const rec = rawResult as Record<string, unknown>;
    if (Array.isArray(rec.results)) return rec.results.length > 0;
    if (Array.isArray(rec.hits)) return rec.hits.length > 0;
    if (Array.isArray(rec.items)) return rec.items.length > 0;
    if (Array.isArray(rec.blocks)) return rec.blocks.length > 0;
    if (typeof rec.answer === 'string') return rec.answer.trim().length > 0;
    if (typeof rec.context === 'string') return rec.context.trim().length > 0;
    return Object.keys(rec).length > 0;
  }
  return false;
}

export default function LndSemanticExplorer() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [pack, setPack] = useState<OfflinePackCache | null>(() =>
    typeof window === 'undefined' ? null : readCachedPack()
  );
  const [syncingPack, setSyncingPack] = useState(false);
  const [packMessage, setPackMessage] = useState<string>('');

  const [question, setQuestion] = useState('');
  const [searching, setSearching] = useState(false);
  const [answerSource, setAnswerSource] = useState<'none' | 'paquidermus' | 'local_lnd'>('none');
  const [liveAnswerText, setLiveAnswerText] = useState('');
  const [localResults, setLocalResults] = useState<ScoredLndResult[]>([]);
  const [typeFilter, setTypeFilter] = useState<string>('all');

  // Datos Abiertos Ecuador
  const [ckanQuery, setCkanQuery] = useState('emergencia');
  const [ckanLoading, setCkanLoading] = useState(false);
  const [ckanData, setCkanData] = useState<DatosAbiertosResponse | null>(null);

  const parsedBlocks = useMemo(() => {
    if (!pack?.raw) return [];
    return parseLndBlocks(pack.raw);
  }, [pack]);

  const visibleBlocks = useMemo(() => {
    if (typeFilter === 'all') return parsedBlocks;
    return parsedBlocks.filter((b) => b.type === typeFilter);
  }, [parsedBlocks, typeFilter]);

  const refreshPack = useCallback(async (manual = false) => {
    setSyncingPack(true);
    try {
      const res = await fetch('/api/v1/public/offline-pack.lnd');
      if (!res.ok) throw new Error('offline');
      const raw = await res.text();
      const sha = res.headers.get('X-AyudaEC-SHA256') || '';
      const blocks = parseLndBlocks(raw);
      const next: OfflinePackCache = {
        raw,
        sha256: sha,
        savedAt: new Date().toISOString(),
        blockCount: blocks.length,
        byteSize: new Blob([raw]).size,
      };
      saveCachedPack(next);
      setPack(next);
      if (manual) {
        setPackMessage(
          'Copia actualizada. Ya puedes buscar sin conexión.'
        );
      }
    } catch {
      if (manual) {
        setPackMessage(
          pack
            ? 'No se pudo conectar. Sigues usando tu copia local guardada anteriormente.'
            : 'No hay conexión ni una copia local guardada todavía.'
        );
      }
    } finally {
      setSyncingPack(false);
    }
  }, [pack]);

  const runCkanSearch = useCallback(async (q: string) => {
    const trimmed = q.trim() || 'emergencia';
    setCkanLoading(true);
    try {
      const res = await fetch(`/api/v1/datos-abiertos/search?q=${encodeURIComponent(trimmed)}`);
      if (!res.ok) throw new Error('bad');
      const data = (await res.json()) as DatosAbiertosResponse;
      setCkanData(data);
    } catch {
      setCkanData({
        source: 'datosabiertos.gob.ec',
        status: 'unavailable',
        query: trimmed,
        official_search_url: `https://www.datosabiertos.gob.ec/dataset/?q=${encodeURIComponent(trimmed)}`,
        datasets: [],
        message: 'Sin conexión para consultar Datos Abiertos Ecuador desde el servidor.',
      });
    } finally {
      setCkanLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshPack(false);
    void runCkanSearch('emergencia');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const executeQuestion = async (rawQuery: string) => {
    const q = rawQuery.trim();
    if (q.length < 2) return;

    setSearching(true);
    setLiveAnswerText('');
    const fallbackMatches = searchLocalBlocks(parsedBlocks, q);

    if (!isOnline) {
      setAnswerSource('local_lnd');
      setLocalResults(fallbackMatches);
      setSearching(false);
      return;
    }

    try {
      const res = await fetch('/api/integrations/paquidermus/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, mode: 'context', limit: 6 }),
      });

      if (res.ok) {
        const data = (await res.json()) as { connected?: boolean; result?: unknown };
        if (data.connected && hasLivePaquidermusHits(data.result)) {
          const snippet = extractReadableSnippet(data.result);
          if (snippet) {
            setAnswerSource('paquidermus');
            setLiveAnswerText(snippet);
            setLocalResults(fallbackMatches);
            setSearching(false);
            return;
          }
        }
      }
    } catch {
      // Seamless fallback to cached .lnd blocks
    }

    setAnswerSource('local_lnd');
    setLocalResults(fallbackMatches);
    setSearching(false);
  };

  const handleAskSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeQuestion(question);
  };

  const handleDownloadLnd = () => {
    if (!pack?.raw) return;
    const blob = new Blob([pack.raw], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ayudaecuador-offline-pack-${new Date().toISOString().slice(0, 10)}.lnd`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const visibleRow = (block: ParsedLndBlock) => {
    const f = block.fields;
    return (
      <Row
        key={block.id}
        title={f.nombre || f.titulo || block.id}
        meta={[TYPE_LABELS[block.type] || block.type.replace(/_/g, ' '), f.canton, f.provincia].filter(Boolean).join('. ')}
        aside={(f.estado || f.veredicto) && <Status>{f.estado || f.veredicto}</Status>}
      >
        {f.resumen && <p>{f.resumen}</p>}
        <Facts
          items={[
            ['Horario', f.horario],
            ['Recibe', f.acepta],
            ['Necesita', f.necesidades],
            block.type === 'resumen_voluntarios' && ['Voluntarios', f.voluntarios_registrados || '0'],
            block.type === 'resumen_voluntarios' && ['Actividades', f.actividades_bitacora || '0'],
            block.type === 'resumen_voluntarios' && ['Horas validadas', f.horas_verificadas || '0'],
            ['Código', block.id],
            block.hash !== '' && ['Huella', <code key="h">{block.hash}</code>],
          ]}
        />
        {isSafeHttps(f.fuente) && <OutLink href={f.fuente} about={f.nombre || f.titulo}>Ver la fuente</OutLink>}
      </Row>
    );
  };

  return (
    <Page>
      <Section title="Busca en los datos verificados" hint="Centros, necesidades, emergencias y noticias comprobadas. Sin señal, busca en la copia de este equipo.">
        <form onSubmit={handleAskSubmit}>
          <Toolbar>
            <TextField label="Tu pregunta" type="search" value={question} onChange={(e) => setQuestion(e.target.value)} />
            <Button type="submit" icon={Search} busy={searching || question.trim().length < 2}>{searching ? 'Buscando' : 'Buscar'}</Button>
          </Toolbar>
        </form>
        {answerSource === 'none' && (
          <Actions>
            {QUICK_QUESTIONS.map((q) => (
              <button key={q} type="button" className="pub-link" style={{ textAlign: 'left' }} onClick={() => { setQuestion(q); void executeQuestion(q); }}>{q}</button>
            ))}
          </Actions>
        )}
        {answerSource !== 'none' && (
          <div className="adm-fields" role="status">
            <p className="pub-soft">
              {answerSource === 'paquidermus' ? 'Respuesta del índice en línea (Paquidermus).' : isOnline ? 'Respuesta de la copia guardada en este equipo.' : 'Sin conexión: respuesta de la copia guardada.'}{' '}
              No incluye personas ni mascotas perdidas, por privacidad.
            </p>
            {localResults.length === 0 ? (
              <Empty title="No encontramos nada con esas palabras">Prueba con una provincia o con lo que se necesita, por ejemplo agua.</Empty>
            ) : (
              <List label="Resultados">{localResults.map((r) => visibleRow(r.block))}</List>
            )}
            {liveAnswerText && (
              <More summary="Ver la respuesta completa del índice">
                <pre className={PRE} style={{ whiteSpace: 'pre-wrap', maxHeight: '28rem' }}>{liveAnswerText}</pre>
              </More>
            )}
          </div>
        )}
      </Section>

      <Section
        title="Copia para usar sin conexión"
        hint={pack
          ? `${pack.blockCount} registros, ${formatBytes(pack.byteSize)}. Guardada el ${new Date(pack.savedAt).toLocaleString('es-EC', { dateStyle: 'long', timeStyle: 'short' })}`
          : 'Aún no hay una copia en este navegador.'}
        actions={
          <>
            <Button variant="quiet" icon={RefreshCw} busy={syncingPack} onClick={() => !syncingPack && void refreshPack(true)}>{syncingPack ? 'Actualizando' : 'Actualizar copia'}</Button>
            {pack?.raw && <Button variant="quiet" icon={Download} onClick={handleDownloadLnd}>Descargar</Button>}
          </>
        }
      >
        {packMessage && <p role="status">{packMessage}</p>}
        {pack && (
          <More summary="Ver los registros de la copia">
            <Fields>
              <SelectField label="Mostrar" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="all">Todo ({parsedBlocks.length})</option>
                {Array.from(new Set(parsedBlocks.map((b) => b.type))).map((t) => (
                  <option key={t} value={t}>{TYPE_LABELS[t] || t.replace(/_/g, ' ')} ({parsedBlocks.filter((b) => b.type === t).length})</option>
                ))}
              </SelectField>
            </Fields>
            {visibleBlocks.length === 0 ? <Empty title="No hay registros de este tipo" /> : <List label="Registros">{visibleBlocks.map(visibleRow)}</List>}
          </More>
        )}
        {pack && (
          <More summary="Ver el archivo .lnd como texto">
            {pack.sha256 && <p>Huella (SHA-256): <code>{pack.sha256.slice(0, 12)}</code></p>}
            <pre className={PRE} style={{ maxHeight: '32rem' }}>{pack.raw}</pre>
          </More>
        )}
      </Section>

      <Section title="Datos del Estado" hint="Busca en el catálogo oficial de Datos Abiertos Ecuador.">
        <form onSubmit={(e) => { e.preventDefault(); void runCkanSearch(ckanQuery); }}>
          <Toolbar>
            <TextField label="Tema" type="search" value={ckanQuery} onChange={(e) => setCkanQuery(e.target.value)} />
            <Button type="submit" variant="quiet" busy={ckanLoading}>{ckanLoading ? 'Buscando' : 'Buscar'}</Button>
          </Toolbar>
        </form>
        {ckanData?.status === 'live_ckan' && ckanData.datasets.length > 0 && (
          <>
            <p role="status">{ckanData.total_found ?? ckanData.datasets.length} resultados para «{ckanData.query}».</p>
            <List label="Conjuntos de datos">
              {ckanData.datasets.map((ds) => (
                <Row key={ds.id || ds.url} title={ds.title} meta={ds.organization}>
                  {ds.summary && <p>{ds.summary}</p>}
                  <Facts items={[['Actualizado', ds.updated_at], ['Formatos', ds.formats.join(', ')]]} />
                  <OutLink href={ds.url} about={ds.title}>Abrir en el portal</OutLink>
                </Row>
              ))}
            </List>
          </>
        )}
        {ckanData?.status === 'live_ckan' && ckanData.datasets.length === 0 && <Empty title={`No hay datos públicos para «${ckanData.query}»`} />}
        {ckanData && ckanData.status !== 'live_ckan' && (
          <Notice tone="warn" icon={TriangleAlert} title="El portal del Estado no respondió" live="status">
            <p>{ckanData.message || 'El portal no permite consultas automáticas desde este servidor.'}</p>
            <OutLink href={ckanData.official_search_url}>Buscar en el portal oficial</OutLink>
          </Notice>
        )}
      </Section>
    </Page>
  );
}
