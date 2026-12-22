import ontologyDoc from '../ontology/ayudaec.ontology.json' with { type: 'json' };
import { getEntityTypeDef, listOntologyEdges } from './ontologyRegistry.ts';
import { normalizeTerm } from './naming.ts';

export type AtlasObjectType = 'Centro' | 'Necesidad' | 'Via' | 'Alerta' | 'Organizacion' | 'Territorio';

export interface AtlasPublicItem {
  code: string;
  category: string;
  title: string;
  province: string;
  city: string;
  address_or_ref: string | null;
  alternate_route: string | null;
  operational_status: string;
  verification_tier: string;
  last_confirmed_at: string;
  flow: string;
}

export interface AtlasObject {
  type: AtlasObjectType;
  code: string;
  title: string;
  category?: string;
  province: string;
  city: string;
  status?: string;
  verification_tier?: string;
  last_confirmed_at?: string;
  address_or_ref?: string | null;
  alternate_route?: string | null;
  kind?: 'provincia' | 'canton';
}

export interface AtlasSyncRun {
  id: string;
  generated_at: string;
  source: 'atlas_local' | 'atlas_external';
  exported_nodes: number;
  exported_edges: number;
  note: string;
}

const CATEGORY_TO_TYPE: Record<string, AtlasObjectType> = {
  acopio: 'Centro',
  albergue: 'Centro',
  necesidad: 'Necesidad',
  via: 'Via',
  alerta: 'Alerta',
  organizacion: 'Organizacion',
};

const PUBLIC_FIELDS = new Set([
  'code',
  'title',
  'category',
  'province',
  'city',
  'status',
  'verification_tier',
  'last_confirmed_at',
  'address_or_ref',
  'alternate_route',
  'kind',
  'type',
]);

let localSnapshot: {
  generated_at: string;
  objects: AtlasObject[];
  links: Array<{ name: string; from: string; to: string }>;
} | null = null;

const syncRuns: AtlasSyncRun[] = [];

function territoryCode(province: string, city: string): string {
  const p = normalizeTerm(province || 'por confirmar').replace(/\s+/g, '_') || 'por_confirmar';
  const c = normalizeTerm(city || 'por confirmar').replace(/\s+/g, '_') || 'por_confirmar';
  return `TER-${p}-${c}`.toUpperCase();
}

function atlasTypeForItem(item: AtlasPublicItem): AtlasObjectType | null {
  const mapped = CATEGORY_TO_TYPE[item.category];
  if (mapped) return mapped;
  const def = getEntityTypeDef(item.category);
  if (!def) return null;
  if (def.flow === 'necesidades') return 'Necesidad';
  if (def.flow === 'vias_alertas') return 'Via';
  return 'Centro';
}

function toAtlasObject(item: AtlasPublicItem): AtlasObject | null {
  const type = atlasTypeForItem(item);
  if (!type) return null;
  if (/fase2|reunification|desaparecid|persona|mascota/i.test(`${item.category} ${item.code}`)) return null;
  return {
    type,
    code: item.code,
    title: item.title.slice(0, 160),
    category: item.category,
    province: item.province,
    city: item.city,
    status: item.operational_status,
    verification_tier: item.verification_tier,
    last_confirmed_at: item.last_confirmed_at,
    address_or_ref: item.address_or_ref,
    alternate_route: item.alternate_route,
  };
}

export function projectApprovedPhase1(items: AtlasPublicItem[]): {
  objects: AtlasObject[];
  links: Array<{ name: string; from: string; to: string; inverse?: string }>;
} {
  const objects: AtlasObject[] = [];
  const territories = new Map<string, AtlasObject>();

  for (const item of items) {
    const obj = toAtlasObject(item);
    if (!obj) continue;
    objects.push(obj);
    const tCode = territoryCode(item.province, item.city);
    if (!territories.has(tCode)) {
      territories.set(tCode, {
        type: 'Territorio',
        code: tCode,
        title: `${item.city || 'Por confirmar'}, ${item.province || 'Por confirmar'}`,
        province: item.province,
        city: item.city,
        kind: item.city && normalizeTerm(item.city) !== 'por confirmar' ? 'canton' : 'provincia',
      });
    }
  }

  for (const t of territories.values()) objects.push(t);

  const codes = new Set(objects.map((o) => o.code));
  const links: Array<{ name: string; from: string; to: string; inverse?: string }> = [];

  for (const obj of objects) {
    if (obj.type === 'Territorio') continue;
    const tCode = territoryCode(obj.province, obj.city);
    links.push({ name: 'ubicado_en', from: obj.code, to: tCode, inverse: 'contiene' });
    links.push({ name: 'contiene', from: tCode, to: obj.code, inverse: 'ubicado_en' });
  }

  for (const edge of listOntologyEdges()) {
    if (edge.data_verification === 'rejected') continue;
    if (!codes.has(edge.from_code) || !codes.has(edge.to_code)) continue;
    links.push({ name: edge.relation, from: edge.from_code, to: edge.to_code });
  }

  return { objects, links };
}

export function persistLocalAtlasSnapshot(items: AtlasPublicItem[], note: string): AtlasSyncRun {
  const projected = projectApprovedPhase1(items);
  localSnapshot = {
    generated_at: new Date().toISOString(),
    objects: projected.objects,
    links: projected.links,
  };
  const run: AtlasSyncRun = {
    id: `sync_${Date.now().toString(36)}`,
    generated_at: localSnapshot.generated_at,
    source: 'atlas_local',
    exported_nodes: projected.objects.filter((o) => o.type !== 'Territorio').length,
    exported_edges: projected.links.length,
    note,
  };
  syncRuns.unshift(run);
  if (syncRuns.length > 50) syncRuns.length = 50;
  return run;
}

export function recordExternalSyncRun(input: Omit<AtlasSyncRun, 'id' | 'generated_at'>): AtlasSyncRun {
  const run: AtlasSyncRun = {
    id: `sync_${Date.now().toString(36)}`,
    generated_at: new Date().toISOString(),
    ...input,
  };
  syncRuns.unshift(run);
  if (syncRuns.length > 50) syncRuns.length = 50;
  return run;
}

export function listAtlasSyncRuns(): AtlasSyncRun[] {
  return [...syncRuns];
}

export function getAtlasOntologyDocument() {
  return ontologyDoc;
}

function liveProjection(items: AtlasPublicItem[]) {
  return projectApprovedPhase1(items);
}

function parseFilterOps(query: Record<string, unknown>): Array<{ prop: string; op: string; value: string }> {
  const filters: Array<{ prop: string; op: string; value: string }> = [];
  for (const [key, raw] of Object.entries(query)) {
    if (['limit', 'offset', 'sort', 'order', 'q'].includes(key)) continue;
    const dot = key.lastIndexOf('.');
    if (dot <= 0) continue;
    const prop = key.slice(0, dot);
    const op = key.slice(dot + 1);
    if (!PUBLIC_FIELDS.has(prop) && prop !== 'status') continue;
    const value = Array.isArray(raw) ? String(raw[0] ?? '') : String(raw ?? '');
    filters.push({ prop: prop === 'status' ? 'status' : prop, op, value });
  }
  return filters;
}

function readProp(obj: AtlasObject, prop: string): unknown {
  if (prop === 'status') return obj.status;
  return (obj as unknown as Record<string, unknown>)[prop];
}

function matchFilter(obj: AtlasObject, filter: { prop: string; op: string; value: string }): boolean {
  const current = readProp(obj, filter.prop);
  const op = filter.op;
  if (op === 'is_null') {
    const wantNull = filter.value !== 'false' && filter.value !== '0';
    const isNull = current === null || current === undefined || current === '';
    return wantNull ? isNull : !isNull;
  }
  if (current === null || current === undefined) return false;
  const left = String(current);
  const right = filter.value;
  if (op === 'eq') return normalizeTerm(left) === normalizeTerm(right) || left === right;
  if (op === 'ne') return !(normalizeTerm(left) === normalizeTerm(right) || left === right);
  if (op === 'contains') return normalizeTerm(left).includes(normalizeTerm(right));
  const ln = Number(left);
  const rn = Number(right);
  const numeric = Number.isFinite(ln) && Number.isFinite(rn);
  const leftCmp = numeric ? ln : left;
  const rightCmp = numeric ? rn : right;
  if (op === 'gt') return leftCmp > rightCmp;
  if (op === 'gte') return leftCmp >= rightCmp;
  if (op === 'lt') return leftCmp < rightCmp;
  if (op === 'lte') return leftCmp <= rightCmp;
  return false;
}

export function listAtlasObjects(
  typeName: string,
  query: Record<string, unknown>,
  approvedItems: AtlasPublicItem[]
): { type: string; total: number; objects: AtlasObject[] } | { error: string } {
  const type = typeName.trim();
  const known = new Set(['Centro', 'Necesidad', 'Via', 'Alerta', 'Organizacion', 'Territorio']);
  if (!known.has(type)) return { error: `Tipo Atlas desconocido: ${type}` };

  const { objects } = liveProjection(approvedItems);
  const filters = parseFilterOps(query);
  let rows = objects.filter((o) => o.type === type);
  for (const filter of filters) rows = rows.filter((o) => matchFilter(o, filter));

  const q = typeof query.q === 'string' ? normalizeTerm(query.q) : '';
  if (q) {
    rows = rows.filter((o) => normalizeTerm(`${o.title} ${o.code} ${o.province} ${o.city}`).includes(q));
  }

  const sort = typeof query.sort === 'string' ? query.sort : 'title';
  const order = query.order === 'desc' ? -1 : 1;
  rows.sort((a, b) => String(readProp(a, sort) ?? '').localeCompare(String(readProp(b, sort) ?? '')) * order);

  const offset = Math.max(0, Number(query.offset) || 0);
  const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));
  return { type, total: rows.length, objects: rows.slice(offset, offset + limit) };
}

export function getAtlasObject(typeName: string, id: string, approvedItems: AtlasPublicItem[]): AtlasObject | null {
  const listed = listAtlasObjects(typeName, { limit: 200 }, approvedItems);
  if ('error' in listed) return null;
  return listed.objects.find((o) => o.code === id) || liveProjection(approvedItems).objects.find((o) => o.type === typeName && o.code === id) || null;
}

export function listAtlasLinks(
  typeName: string,
  id: string,
  linkName: string,
  approvedItems: AtlasPublicItem[]
): { from: AtlasObject; link: string; objects: AtlasObject[] } | { error: string; status: number } {
  const projection = liveProjection(approvedItems);
  const from = projection.objects.find((o) => o.code === id && (o.type === typeName || typeName === 'Territorio' || true));
  const typed = projection.objects.find((o) => o.code === id && o.type === typeName);
  if (!typed) return { error: 'Objeto Atlas no encontrado o no publicado.', status: 404 };
  const targets = projection.links.filter((l) => l.from === id && l.name === linkName).map((l) => l.to);
  const objects = projection.objects.filter((o) => targets.includes(o.code));
  return { from: typed, link: linkName, objects };
}

interface ObjectSetStep {
  type?: string;
  objectType?: string;
  filters?: Record<string, string>;
  link?: string;
  ids?: string[];
}

export function loadAtlasObjectSet(
  body: { steps?: ObjectSetStep[]; objectType?: string; where?: Record<string, string> },
  approvedItems: AtlasPublicItem[]
): { objects: AtlasObject[]; steps_applied: number } {
  const projection = liveProjection(approvedItems);
  let current = projection.objects.filter((o) => o.type !== 'Territorio');
  const steps = Array.isArray(body.steps) ? body.steps : [];

  if (steps.length === 0 && body.objectType) {
    current = projection.objects.filter((o) => o.type === body.objectType);
    if (body.where) {
      for (const [key, value] of Object.entries(body.where)) {
        const [prop, op] = key.includes('.') ? key.split('.') : [key, 'eq'];
        current = current.filter((o) => matchFilter(o, { prop, op, value: String(value) }));
      }
    }
    return { objects: current, steps_applied: 1 };
  }

  let applied = 0;
  for (const step of steps) {
    const kind = (step.type || 'where').toLowerCase();
    if (kind === 'where') {
      if (step.objectType) current = projection.objects.filter((o) => o.type === step.objectType);
      if (step.ids?.length) current = current.filter((o) => step.ids!.includes(o.code));
      if (step.filters) {
        for (const [key, value] of Object.entries(step.filters)) {
          const [prop, op] = key.includes('.') ? key.split('.') : [key, 'eq'];
          current = current.filter((o) => matchFilter(o, { prop, op, value: String(value) }));
        }
      }
      applied += 1;
    } else if (kind === 'search_around') {
      const link = step.link || 'ubicado_en';
      const fromCodes = new Set(current.map((o) => o.code));
      const targetCodes = new Set(
        projection.links.filter((l) => fromCodes.has(l.from) && l.name === link).map((l) => l.to)
      );
      current = projection.objects.filter((o) => targetCodes.has(o.code));
      applied += 1;
    }
  }

  return { objects: current, steps_applied: applied };
}

export function getLocalAtlasSnapshot() {
  return localSnapshot;
}
