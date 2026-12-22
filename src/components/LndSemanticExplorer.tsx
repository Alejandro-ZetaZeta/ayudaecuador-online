import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CloudOff,
  Code2,
  Database,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  Search,
  Wifi,
} from 'lucide-react';
import RichDetailPopover from './RichDetailPopover';
import { expandQueryOntology, haystackHasTerm } from '../lib/humanitarianOntology';
import { parseMediaFromFields } from '../lib/federatedMedia';
import {
  countPaquidermusBlocks,
  detectPaquidermusMode,
  parsePaquidermusResult,
  type PaquidermusResultCard,
  type PaquidermusSearchMode,
} from '../lib/parsePaquidermus';
import { pushToast } from '../lib/toastBus';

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

const OFFLINE_PACK_KEY = 'ayudaec_lnd_offline_pack';

const TYPE_LABELS: Record<string, string> = {
  centro_verificado: 'Centro verificado',
  emergencia_validada: 'Emergencia validada',
  verificacion_periodistica: 'Verificación',
  resumen_voluntarios: 'Capacidad de voluntarios',
};

const QUICK_QUESTIONS = [
  '¿Dónde hay centros de acopio activos?',
  '¿Qué insumos médicos o agua se necesitan?',
  '¿Qué verificaciones recientes existen?',
  '¿Cuántos voluntarios hay registrados?',
  'calzado',
  '¿Dónde reciben botas de caucho?',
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

function searchLocalBlocks(blocks: ParsedLndBlock[], query: string): ScoredLndResult[] {
  const { tokens, expandedTokens } = expandQueryOntology(query);

  if (tokens.length === 0) {
    return blocks.slice(0, 12).map((block) => ({ block, score: 1, matchedTerms: [] }));
  }

  const scored: ScoredLndResult[] = [];
  for (const block of blocks) {
    const titleText = `${block.fields.nombre || ''} ${block.fields.titulo || ''} ${block.fields.provincia || ''} ${block.type}`;
    const bodyText = block.raw;
    let score = 0;
    const matchedTerms: string[] = [];

    for (const term of tokens) {
      if (haystackHasTerm(titleText, term)) {
        score += 4;
        matchedTerms.push(term);
      } else if (haystackHasTerm(bodyText, term)) {
        score += 2;
        matchedTerms.push(term);
      }
    }
    for (const term of expandedTokens) {
      if (matchedTerms.includes(term)) continue;
      if (haystackHasTerm(titleText, term) || haystackHasTerm(bodyText, term)) {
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

function modeLabel(mode: PaquidermusSearchMode): string {
  if (mode === 'hybrid') return 'hybrid';
  if (mode === 'keyword') return 'keyword';
  return 'respaldo sinónimos';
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
  const [searchMode, setSearchMode] = useState<PaquidermusSearchMode>('keyword');
  const [paquidermusCards, setPaquidermusCards] = useState<PaquidermusResultCard[]>([]);
  const [localResults, setLocalResults] = useState<ScoredLndResult[]>([]);
  const [viewMode, setViewMode] = useState<'cards' | 'raw'>('cards');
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
        const message = `Copia offline actualizada (${blocks.length} bloques, ${formatBytes(next.byteSize)}). Ya puedes consultar sin conexión.`;
        setPackMessage(message);
        pushToast({ title: 'Copia offline guardada', detail: message, tone: 'success' });
      }
    } catch {
      if (manual) {
        const message = pack
          ? 'No se pudo conectar. Sigues usando tu copia local guardada anteriormente.'
          : 'No hay conexión ni una copia local guardada todavía.';
        setPackMessage(message);
        pushToast({ title: 'No se pudo actualizar la copia offline', detail: message, tone: 'error' });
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
    setPaquidermusCards([]);
    const fallbackMatches = searchLocalBlocks(parsedBlocks, q);

    const applyFallback = (reason: string) => {
      setAnswerSource('local_lnd');
      setSearchMode('respaldo_sinonimos');
      setLocalResults(fallbackMatches);
      setSearching(false);
      pushToast({
        title: 'Respondió el respaldo local de sinónimos',
        detail: reason,
        tone: fallbackMatches.length > 0 ? 'info' : 'warning',
      });
    };

    if (!isOnline) {
      applyFallback('Sin conexión. La búsqueda usa tu copia local y los sinónimos humanitarios.');
      return;
    }

    try {
      const res = await fetch('/api/integrations/paquidermus/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, mode: 'search', limit: 6 }),
      });

      if (res.ok) {
        const data = (await res.json()) as { connected?: boolean; result?: unknown; mode?: string };
        const cards = parsePaquidermusResult(data.result);
        if (data.connected && (cards.length > 0 || countPaquidermusBlocks(data.result) > 0)) {
          const mode = detectPaquidermusMode(data.result, data.mode === 'hybrid' ? 'hybrid' : 'keyword');
          setAnswerSource('paquidermus');
          setSearchMode(mode);
          setPaquidermusCards(cards);
          setLocalResults([]);
          setSearching(false);
          pushToast({
            title: 'Respondió Paquidermus',
            detail: `${cards.length} bloque${cards.length === 1 ? '' : 's'} · modo ${modeLabel(mode)}.`,
            tone: 'success',
          });
          return;
        }
      }
    } catch {
      // Immediate synonym fallback while vectors catch up
    }

    applyFallback(
      fallbackMatches.length > 0
        ? 'Paquidermus no devolvió bloques. Se usó el índice local de sinónimos para encontrar coincidencias como calzado y botas.'
        : 'Paquidermus no devolvió bloques y el respaldo local tampoco encontró coincidencias.'
    );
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
    pushToast({ title: 'Paquete .lnd exportado', detail: a.download, tone: 'success' });
  };

  const renderPaquidermusCard = (card: PaquidermusResultCard) => (
    <article key={card.id} className="surface-panel p-5 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-[var(--accent-ink)]">
            {card.province || 'Ecuador'}
            {card.canton ? ` · ${card.canton}` : ''}
          </p>
          <h4 className="text-sm font-semibold text-[var(--ink-primary)]">{card.title}</h4>
        </div>
        <span className="rounded-md border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]">
          {modeLabel(card.mode)}
        </span>
      </div>
      {card.excerpt && (
        <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{card.excerpt}</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)] text-[11px] text-[var(--ink-muted)]">
        <span>{card.source}</span>
        <RichDetailPopover
          label={`Datos completos de ${card.title}`}
          title={card.title}
          media={card.media}
          fields={[
            { label: 'Provincia', value: card.province || '' },
            { label: 'Cantón', value: card.canton || '' },
            { label: 'Verificación', value: card.verification || '' },
            { label: 'Fuente', value: card.source },
            { label: 'Actualización', value: card.updatedAt || '' },
            { label: 'Necesidades', value: card.needs || '' },
          ]}
        />
      </div>
    </article>
  );

  const renderBlockCard = (block: ParsedLndBlock, matchedTerms: string[] = []) => {
    const title = block.fields.nombre || block.fields.titulo || block.id;
    const sourceUrl = block.fields.fuente;
    const media = parseMediaFromFields(block.fields);
    return (
      <article key={block.id} className="surface-panel p-5 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {TYPE_LABELS[block.type] || block.type}
              {block.fields.provincia ? ` · ${block.fields.provincia}` : ''}
            </p>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
          </div>
          <div className="flex items-center gap-2">
            {answerSource === 'local_lnd' && (
              <span className="rounded-md border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]">
                respaldo sinónimos
              </span>
            )}
            {block.hash && (
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                h:{block.hash}
              </span>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          {block.fields.canton && (
            <div>
              <dt className="inline text-slate-500 dark:text-slate-400">Cantón: </dt>
              <dd className="inline text-slate-800 dark:text-slate-200">{block.fields.canton}</dd>
            </div>
          )}
          {block.fields.horario && (
            <div>
              <dt className="inline text-slate-500 dark:text-slate-400">Horario: </dt>
              <dd className="inline text-slate-800 dark:text-slate-200">{block.fields.horario}</dd>
            </div>
          )}
          {block.fields.estado && (
            <div>
              <dt className="inline text-slate-500 dark:text-slate-400">Estado: </dt>
              <dd className="inline text-slate-800 dark:text-slate-200">{block.fields.estado}</dd>
            </div>
          )}
          {block.fields.veredicto && (
            <div>
              <dt className="inline text-slate-500 dark:text-slate-400">Veredicto: </dt>
              <dd className="inline font-medium text-slate-800 dark:text-slate-200">{block.fields.veredicto}</dd>
            </div>
          )}
          {block.fields.acepta && (
            <div className="sm:col-span-2">
              <dt className="inline text-slate-500 dark:text-slate-400">Acepta: </dt>
              <dd className="inline text-slate-800 dark:text-slate-200">{block.fields.acepta}</dd>
            </div>
          )}
          {block.fields.necesidades && (
            <div className="sm:col-span-2">
              <dt className="inline text-slate-500 dark:text-slate-400">Necesidades: </dt>
              <dd className="inline text-slate-800 dark:text-slate-200">{block.fields.necesidades}</dd>
            </div>
          )}
          {block.fields.resumen && (
            <div className="sm:col-span-2">
              <dt className="sr-only">Resumen</dt>
              <dd className="text-slate-700 dark:text-slate-300 leading-relaxed">{block.fields.resumen}</dd>
            </div>
          )}
          {block.type === 'resumen_voluntarios' && (
            <div className="sm:col-span-2 text-slate-700 dark:text-slate-300 tabular-nums">
              Voluntarios: {block.fields.voluntarios_registrados || '0'} · Actividades:{' '}
              {block.fields.actividades_bitacora || '0'} · Horas validadas:{' '}
              {block.fields.horas_verificadas || '0'}
            </div>
          )}
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="font-mono">{block.id}</span>
          <div className="flex items-center gap-3">
            {matchedTerms.length > 0 && (
              <span>Coincide: {matchedTerms.slice(0, 4).join(', ')}</span>
            )}
            {isSafeHttps(sourceUrl) && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
              >
                Fuente
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
            <RichDetailPopover
              label={`Datos completos de ${title}`}
              title={title}
              media={media}
              fields={[
                { label: 'Provincia', value: block.fields.provincia || '' },
                { label: 'Cantón', value: block.fields.canton || block.fields.ciudad || '' },
                { label: 'Verificación', value: block.fields.nivel_verificacion || block.fields.estado_verificacion || block.fields.veredicto || block.fields.estado || '' },
                { label: 'Fuente', value: block.fields.fuente || '' },
                { label: 'Actualización', value: block.fields.last_confirmed_at || block.fields.publicado_utc5 || block.fields.fecha || '' },
                { label: 'Necesidades', value: block.fields.necesidades || block.fields.acepta || '' },
              ]}
            />
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-8">
      {/* Conversational Semantic Search powered by Paquidermus + Local .lnd Fallback */}
      <section aria-labelledby="pq-search-heading" className="surface-panel p-6 sm:p-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Paquidermus Index + visor .lnd 1.1 apto para online y offline
            </p>
            <h2 id="pq-search-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Pregunta en lenguaje natural sobre la ayuda verificada
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Busca centros, urgencias, emergencias validadas y verificaciones. Si no tienes señal, la búsqueda funciona automáticamente sobre tu copia local del paquete <code className="font-mono">.lnd</code>.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 shrink-0">
            {isOnline ? (
              <Wifi className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <CloudOff className="w-4 h-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            )}
            <span>{isOnline ? 'En línea' : 'Modo offline'}</span>
          </div>
        </div>

        <form onSubmit={handleAskSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <label htmlFor="semantic-query-input" className="sr-only">
            Escribe tu pregunta sobre ayuda verificada en Ecuador
          </label>
          <input
            id="semantic-query-input"
            type="search"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ej. ¿Dónde reciben agua embotellada o medicinas en Guayas o Pichincha?"
            className="nb-input flex-1 px-4 py-3 text-sm"
          />
          <button
            type="submit"
            disabled={searching || question.trim().length < 2}
            className="nb-btn nb-btn-primary px-5 py-3 text-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            {searching ? 'Buscando...' : 'Consultar'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">Sugerencias:</span>
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => {
                setQuestion(q);
                void executeQuestion(q);
              }}
              className="text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 underline underline-offset-4 cursor-pointer text-left"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Search results */}
        {answerSource !== 'none' && (
          <div role="status" aria-live="polite" className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Origen de la respuesta:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {answerSource === 'paquidermus'
                  ? `Paquidermus (${modeLabel(searchMode)})`
                  : 'Respaldo local de sinónimos'}
              </strong>
              {' · '}Fase 2 (Personas y mascotas) excluida por privacidad.
            </p>

            {answerSource === 'paquidermus' ? (
              paquidermusCards.length === 0 ? (
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Paquidermus respondió sin bloques estructurados para esta consulta.
                </p>
              ) : (
                <div className="space-y-3">
                  {paquidermusCards.map((card) => renderPaquidermusCard(card))}
                </div>
              )
            ) : localResults.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No se encontraron bloques que coincidan con esa pregunta en el paquete actual.
              </p>
            ) : (
              <div className="space-y-3">
                {localResults.map((r) => renderBlockCard(r.block, r.matchedTerms))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Online/Offline .lnd Viewer */}
      <section aria-labelledby="lnd-viewer-heading" className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <h3 id="lnd-viewer-heading" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Visor de paquete verificable (.lnd 1.1)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {pack
                ? `${pack.blockCount} bloques · ${formatBytes(pack.byteSize)} · Actualizado ${new Date(
                    pack.savedAt
                  ).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' })}${
                    pack.sha256 ? ` · SHA-256 ${pack.sha256.slice(0, 12)}` : ''
                  }`
                : 'Aún no hay una copia local guardada en este navegador.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshPack(true)}
              disabled={syncingPack}
              className="nb-btn px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingPack ? 'animate-spin' : ''}`} aria-hidden="true" />
              Guardar copia offline
            </button>
            <button
              type="button"
              onClick={handleDownloadLnd}
              disabled={!pack?.raw}
              className="nb-btn px-3 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Descargar .lnd
            </button>
            <div className="seg-bar flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === 'cards' ? 'seg-btn-active' : 'seg-btn-idle'
                }`}
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                Tarjetas
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === 'raw' ? 'seg-btn-active' : 'seg-btn-idle'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                Texto .lnd
              </button>
            </div>
          </div>
        </div>

        {packMessage && (
          <p role="status" aria-live="polite" className="text-xs text-emerald-700 dark:text-emerald-400">
            {packMessage}
          </p>
        )}

        {viewMode === 'cards' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                <span>Filtrar bloques:</span>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="nb-input px-2.5 py-1.5 text-xs"
                >
                  <option value="all">Todos ({parsedBlocks.length})</option>
                  <option value="centro_verificado">Centros verificados</option>
                  <option value="emergencia_validada">Emergencias validadas</option>
                  <option value="verificacion_periodistica">Verificaciones</option>
                  <option value="resumen_voluntarios">Resumen de voluntarios</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleBlocks.map((b) => renderBlockCard(b))}
            </div>
          </div>
        )}

        {viewMode === 'raw' && (
          <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed max-h-[520px] border border-slate-800">
            {pack?.raw || '// Sin copia .lnd cargada.'}
          </pre>
        )}
      </section>

      {/* Datos Abiertos Ecuador CKAN integration */}
      <section aria-labelledby="datos-abiertos-heading" className="surface-panel p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
              <Database className="w-4 h-4" aria-hidden="true" />
              <span>Fuente pública oficial · datosabiertos.gob.ec</span>
            </div>
            <h3 id="datos-abiertos-heading" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Catálogo de Datos Abiertos Ecuador
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Consulta conjuntos oficiales (CKAN) de ministerios e instituciones públicas para complementar tus informes.
            </p>
          </div>
          <a
            href="https://www.datosabiertos.gob.ec/dataset/"
            target="_blank"
            rel="noreferrer"
            className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 shrink-0"
          >
            Abrir portal oficial
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runCkanSearch(ckanQuery);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <label htmlFor="ckan-query-input" className="sr-only">
            Buscar conjuntos de datos en datosabiertos.gob.ec
          </label>
          <input
            id="ckan-query-input"
            type="search"
            value={ckanQuery}
            onChange={(e) => setCkanQuery(e.target.value)}
            placeholder="Ej. salud, riesgos, agua, vialidad, albergues..."
            className="nb-input flex-1 px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={ckanLoading}
            className="nb-btn px-4 py-2.5 text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {ckanLoading ? 'Consultando...' : 'Buscar conjuntos'}
          </button>
        </form>

        {ckanData?.status === 'live_ckan' && ckanData.datasets.length > 0 && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {ckanData.total_found ?? ckanData.datasets.length} resultados en vivo para &ldquo;{ckanData.query}&rdquo;.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {ckanData.datasets.map((ds) => (
                <article key={ds.id || ds.url} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {ds.title}
                    </h4>
                    <a
                      href={ds.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-700 dark:text-emerald-400 shrink-0"
                      aria-label={`Abrir ${ds.title}`}
                    >
                      <ExternalLink className="w-4 h-4" aria-hidden="true" />
                    </a>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {ds.organization}
                    {ds.updated_at ? ` · ${ds.updated_at}` : ''}
                    {ds.formats.length > 0 ? ` · ${ds.formats.join(', ')}` : ''}
                  </p>
                  {ds.summary && (
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-3">
                      {ds.summary}
                    </p>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}

        {ckanData && ckanData.status === 'live_ckan' && ckanData.datasets.length === 0 && (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No se encontraron conjuntos públicos para &ldquo;{ckanData.query}&rdquo;.
          </p>
        )}

        {ckanData && ckanData.status !== 'live_ckan' && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              {ckanData.message ||
                'El portal estatal restringió la consulta automatizada desde este servidor. No mostramos datos inventados.'}
            </p>
            <a
              href={ckanData.official_search_url}
              target="_blank"
              rel="noreferrer"
              className="nb-btn px-3.5 py-2 text-xs inline-flex items-center gap-1.5 shrink-0"
            >
              Buscar en el portal oficial
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        )}
      </section>
    </div>
  );
}
