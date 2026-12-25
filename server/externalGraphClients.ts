import {
  getCertifiedOntologyTerms,
  listEntityTypes,
  listOntologyEdges,
  resolveEntityTypeByTerm,
  suggestEntityTypes,
} from './ontologyRegistry.ts';
import { persistLocalAtlasSnapshot, recordExternalSyncRun, type AtlasPublicItem } from './atlasLocal.ts';
import { compactTerm, normalizeTerm, termsMatch } from './naming.ts';

export type AllowedMcpTool =
  | 'check_readiness'
  | 'search_terms'
  | 'get_term'
  | 'get_term_sql_attributes'
  | 'describe_table'
  | 'ask_question'
  | 'fetch';

export const AUTO_ONTOLOGY_ALLOWED_TOOLS: ReadonlySet<AllowedMcpTool> = new Set([
  'check_readiness',
  'search_terms',
  'get_term',
  'get_term_sql_attributes',
  'describe_table',
  'ask_question',
  'fetch',
]);

export function getExternalConnectorsStatus() {
  const mcpUrl = (process.env.AUTO_ONTOLOGY_MCP_URL?.trim() || '').replace(/\/+$/, '');
  const mcpTokenPresent = Boolean(process.env.AUTO_ONTOLOGY_MCP_TOKEN?.trim());
  const atlasUrl = (process.env.ATLAS_API_URL?.trim() || '').replace(/\/+$/, '');
  const atlasKeyPresent = Boolean(process.env.ATLAS_API_KEY?.trim());

  return {
    auto_ontology_mcp: {
      configured: Boolean(mcpUrl),
      has_token: mcpTokenPresent,
      endpoint_preview: mcpUrl ? mcpUrl.replace(/^(https?:\/\/[^/]+).*$/, '$1/…') : null,
      mode: mcpUrl ? 'external_mcp_with_fallback' : 'local_fallback',
      allowed_tools: Array.from(AUTO_ONTOLOGY_ALLOWED_TOOLS),
    },
    atlas: {
      configured: Boolean(atlasUrl),
      has_api_key: atlasKeyPresent,
      endpoint_preview: atlasUrl ? atlasUrl.replace(/^(https?:\/\/[^/]+).*$/, '$1/…') : null,
      mode: atlasUrl ? 'external_rest_with_fallback' : 'atlas_local',
      fase2_excluded: true,
    },
  };
}

function runLocalOntologyTool(tool: AllowedMcpTool, args: Record<string, unknown>) {
  const terms = getCertifiedOntologyTerms();
  const qRaw = String(args.query || args.term || args.question || args.name || '').trim();
  const q = normalizeTerm(qRaw);

  if (tool === 'check_readiness') {
    return { ready: true, mode: 'local_deterministic', entity_types: terms.length, edges: listOntologyEdges().length };
  }
  if (tool === 'get_term' || tool === 'fetch') {
    if (!q) {
      return { found: false, term: qRaw, suggestions: terms.slice(0, 5).map((t) => ({ term: t.term, label: t.label })) };
    }
    const resolved = resolveEntityTypeByTerm(qRaw);
    if (!resolved) {
      return {
        found: false,
        term: qRaw,
        suggestions: suggestEntityTypes(qRaw),
      };
    }
    const certified = terms.find((t) => t.term === resolved.id);
    return { found: true, ...(certified || { term: resolved.id, label: resolved.label }) };
  }
  if (tool === 'describe_table') {
    return {
      tables: [
        { name: 'intake_items', semantic_terms: terms.map((t) => t.term), phase2_isolated: true },
        { name: 'ontology_edges', relations: ['conecta_a', 'abastece_a', 'afecta_a', 'depende_de', 'ubicado_en'] },
      ],
    };
  }
  if (q) {
    return {
      matches: terms.filter((t) => {
        const hay = [t.term, t.label, t.description, ...(t.aliases || []), ...t.states];
        return hay.some((value) => termsMatch(qRaw, String(value)) || compactTerm(String(value)).includes(compactTerm(qRaw)));
      }),
    };
  }
  return { terms };
}

async function parseMcpHttpBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') || '';
  const text = await response.text();
  if (contentType.includes('text/event-stream') || text.startsWith('event:') || text.includes('\ndata:')) {
    const dataLines = text
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    const last = dataLines[dataLines.length - 1];
    if (!last) throw new Error('Respuesta SSE MCP vacía.');
    return JSON.parse(last);
  }
  return text ? JSON.parse(text) : {};
}

async function mcpJsonRpc(
  url: string,
  headers: Record<string, string>,
  payload: Record<string, unknown>
): Promise<{ json: Record<string, unknown>; sessionId: string | null; ok: boolean; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
  const upstream = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    redirect: 'manual',
    signal: controller.signal,
  });
  const sessionId = upstream.headers.get('mcp-session-id');
  let json: Record<string, unknown> = {};
  try {
    json = (await parseMcpHttpBody(upstream)) as Record<string, unknown>;
  } catch {
    json = {};
  }
  return { json, sessionId, ok: upstream.ok, status: upstream.status };
  } finally {
    clearTimeout(timer);
  }
}

function mcpRpcFailed(result: { ok: boolean; json: Record<string, unknown> }): boolean {
  return !result.ok || Boolean(result.json.error);
}

export async function queryAutoOntologyMcp(
  tool: AllowedMcpTool,
  args: Record<string, unknown>,
  checkExternalUrlSafe: (url: string) => Promise<{ valid: boolean; reason: string }>,
  mayUseRemote: boolean
): Promise<{
  ok: boolean;
  degraded: boolean;
  source: 'auto_ontology_mcp' | 'local_fallback';
  tool: AllowedMcpTool;
  result: unknown;
  note: string;
}> {
  if (!AUTO_ONTOLOGY_ALLOWED_TOOLS.has(tool)) {
    throw new Error(`Herramienta MCP no permitida por lista blanca: ${tool}`);
  }

  const mcpUrl = (process.env.AUTO_ONTOLOGY_MCP_URL?.trim() || '').replace(/\/+$/, '');
  const mcpToken = process.env.AUTO_ONTOLOGY_MCP_TOKEN?.trim() || '';

  const local = (note: string, degraded: boolean) => ({
    ok: true,
    degraded,
    source: 'local_fallback' as const,
    tool,
    result: runLocalOntologyTool(tool, args),
    note,
  });

  if (!mcpUrl) {
    return local('AUTO_ONTOLOGY_MCP_URL no configurada aún; sirviendo términos de la ontología local certificada.', false);
  }

  // La clave del servicio externo es del servidor: sin sesión del equipo se responde con los términos locales
  if (!mayUseRemote) return local('Respuesta de la ontología local. El servicio externo es solo para el equipo.', false);

  const urlCheck = await checkExternalUrlSafe(mcpUrl);
  if (!urlCheck.valid) {
    return local(`URL AUTO_ONTOLOGY_MCP_URL bloqueada por validación SSRF (${urlCheck.reason}). Usando ontología local.`, true);
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    };
    if (mcpToken) headers.Authorization = `Bearer ${mcpToken}`;

    const init = await mcpJsonRpc(mcpUrl, headers, {
      jsonrpc: '2.0',
      id: `init_${Date.now()}`,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'ayudaecuador-online', version: '0.0.0' },
      },
    });

    if (mcpRpcFailed(init)) {
      return local(`auto-ontology-mcp initialize falló (HTTP ${init.status}); degradado a ontología local.`, true);
    }

    const sessionHeaders = { ...headers };
    if (init.sessionId) sessionHeaders['mcp-session-id'] = init.sessionId;

    await mcpJsonRpc(mcpUrl, sessionHeaders, {
      jsonrpc: '2.0',
      method: 'notifications/initialized',
      params: {},
    });

    const call = await mcpJsonRpc(mcpUrl, sessionHeaders, {
      jsonrpc: '2.0',
      id: `ont_${Date.now()}`,
      method: 'tools/call',
      params: { name: tool, arguments: args },
    });

    if (!mcpRpcFailed(call)) {
      return {
        ok: true,
        degraded: false,
        source: 'auto_ontology_mcp',
        tool,
        result: (call.json.result as unknown) ?? call.json,
        note: 'Respuesta obtenida del servidor externo auto-ontology-mcp tras handshake initialize.',
      };
    }
    return local(`auto-ontology-mcp respondió con error (HTTP ${call.status}); degradado con seguridad a ontología local.`, true);
  } catch {
    return local('Sin enlace con auto-ontology-mcp; operando con ontología local certificada.', true);
  }
}

export async function syncGraphToAtlas(
  publicItems: Array<{
    code: string;
    category: string;
    title: string;
    province: string;
    city: string;
    operational_status: string;
    verification_tier: string;
    last_confirmed_at: string;
    address_or_ref?: string | null;
    alternate_route?: string | null;
    flow?: string;
    public_contact?: string | null;
  }>,
  checkExternalUrlSafe: (url: string) => Promise<{ valid: boolean; reason: string }>
): Promise<{
  ok: boolean;
  source: 'atlas_external' | 'atlas_local' | 'local_export';
  exported_nodes: number;
  exported_edges: number;
  exported_codes: string[];
  upstream_status: number | null;
  note: string;
  payload_preview: {
    format: string;
    nodes_count: number;
    edges_count: number;
    types_count: number;
    codes: string[];
  };
}> {
  const atlasItems: AtlasPublicItem[] = publicItems
    .filter((i) => !/fase2|reunification|desaparecid|persona|mascota/i.test(`${i.category} ${i.code}`))
    .map((i) => ({
      code: i.code,
      category: i.category,
      title: i.title,
      province: i.province,
      city: i.city,
      address_or_ref: i.address_or_ref ?? null,
      alternate_route: i.alternate_route ?? null,
      operational_status: i.operational_status,
      verification_tier: i.verification_tier,
      last_confirmed_at: i.last_confirmed_at,
      flow: i.flow || '',
    }));

  const nodes = atlasItems.map((i) => ({
    id: i.code,
    type: i.category,
    label: i.title.slice(0, 120),
    province: i.province,
    city: i.city,
    status: i.operational_status,
    verification_tier: i.verification_tier,
    last_confirmed_at: i.last_confirmed_at,
  }));

  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges = listOntologyEdges()
    .filter((e) => e.data_verification !== 'rejected' && nodeIds.has(e.from_code) && nodeIds.has(e.to_code))
    .map((e) => ({
      id: e.id,
      from: e.from_code,
      to: e.to_code,
      relation: e.relation,
      verified_by_human: e.verified_by_human,
      data_verification: e.data_verification,
      source: e.source,
    }));

  const payload = {
    format: 'ayudaec-atlas-graph/v1',
    generated_at: new Date().toISOString(),
    phase2_excluded: true,
    entity_types: listEntityTypes().map((t) => ({ id: t.id, label: t.label, flow: t.flow })),
    nodes,
    edges,
  };

  const preview = {
    format: payload.format,
    nodes_count: nodes.length,
    edges_count: edges.length,
    types_count: payload.entity_types.length,
    codes: nodes.map((n) => n.id),
  };

  const atlasUrl = (process.env.ATLAS_API_URL?.trim() || '').replace(/\/+$/, '');
  const atlasKey = process.env.ATLAS_API_KEY?.trim() || '';

  if (!atlasUrl) {
    persistLocalAtlasSnapshot(
      atlasItems,
      'ATLAS_API_URL no configurada; grafo Fase 1 persistido en el Atlas local embebido (excluye Fase 2 y contactos personales).'
    );
    return {
      ok: true,
      source: 'atlas_local',
      exported_nodes: nodes.length,
      exported_edges: edges.length,
      exported_codes: preview.codes,
      upstream_status: null,
      note: 'ATLAS_API_URL no configurada; grafo Fase 1 persistido en el Atlas local embebido.',
      payload_preview: preview,
    };
  }

  const endpoint = `${atlasUrl}/graph/sync`;
  const urlCheck = await checkExternalUrlSafe(endpoint);
  if (!urlCheck.valid) {
    persistLocalAtlasSnapshot(atlasItems, `ATLAS_API_URL bloqueada por SSRF (${urlCheck.reason}); se conservó Atlas local.`);
    return {
      ok: false,
      source: 'atlas_local',
      exported_nodes: nodes.length,
      exported_edges: edges.length,
      exported_codes: preview.codes,
      upstream_status: null,
      note: `ATLAS_API_URL bloqueada por validación SSRF (${urlCheck.reason}).`,
      payload_preview: preview,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (atlasKey) headers.Authorization = `Bearer ${atlasKey}`;

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      redirect: 'manual',
      signal: controller.signal,
    });

    if (upstream.ok) {
      recordExternalSyncRun({
        source: 'atlas_external',
        exported_nodes: nodes.length,
        exported_edges: edges.length,
        note: `Grafo Fase 1 sincronizado con Atlas externo (${nodes.length} nodos).`,
      });
    } else {
      persistLocalAtlasSnapshot(atlasItems, `Atlas externo HTTP ${upstream.status}; snapshot local conservado.`);
    }

    return {
      ok: upstream.ok,
      source: upstream.ok ? 'atlas_external' : 'atlas_local',
      exported_nodes: nodes.length,
      exported_edges: edges.length,
      exported_codes: preview.codes,
      upstream_status: upstream.status,
      note: upstream.ok
        ? `Grafo Fase 1 sincronizado con Atlas (${nodes.length} nodos, ${edges.length} relaciones).`
        : `Atlas respondió HTTP ${upstream.status}; se conserva el grafo local intacto.`,
      payload_preview: preview,
    };
  } catch {
    persistLocalAtlasSnapshot(atlasItems, 'Sin conexión con Atlas externo; snapshot local conservado.');
    return {
      ok: false,
      source: 'atlas_local',
      exported_nodes: nodes.length,
      exported_edges: edges.length,
      exported_codes: preview.codes,
      upstream_status: null,
      note: 'No se pudo conectar con Atlas; grafo local intacto sin interrumpir curación.',
      payload_preview: preview,
    };
  } finally {
    clearTimeout(timer);
  }
}
