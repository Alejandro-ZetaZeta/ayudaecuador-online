import {
  getCertifiedOntologyTerms,
  listEntityTypes,
  listOntologyEdges,
} from './ontologyRegistry.ts';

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
      mode: atlasUrl ? 'external_rest_with_fallback' : 'local_fallback',
      fase2_excluded: true,
    },
  };
}

export async function queryAutoOntologyMcp(
  tool: AllowedMcpTool,
  args: Record<string, unknown>,
  checkExternalUrlSafe: (url: string) => Promise<{ valid: boolean; reason: string }>
): Promise<{
  ok: boolean;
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

  if (mcpUrl) {
    const urlCheck = await checkExternalUrlSafe(mcpUrl);
    if (!urlCheck.valid) {
      return {
        ok: false,
        source: 'local_fallback',
        tool,
        result: runLocalOntologyTool(tool, args),
        note: `URL AUTO_ONTOLOGY_MCP_URL bloqueada por validación SSRF (${urlCheck.reason}). Usando ontología local.`,
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (mcpToken) headers.Authorization = `Bearer ${mcpToken}`;

      const upstream = await fetch(mcpUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: `ont_${Date.now()}`,
          method: 'tools/call',
          params: { name: tool, arguments: args },
        }),
        redirect: 'manual',
        signal: controller.signal,
      });

      if (upstream.ok) {
        const json = await upstream.json();
        return {
          ok: true,
          source: 'auto_ontology_mcp',
          tool,
          result: json.result ?? json,
          note: 'Respuesta obtenida del servidor externo auto-ontology-mcp.',
        };
      }
      return {
        ok: true,
        source: 'local_fallback',
        tool,
        result: runLocalOntologyTool(tool, args),
        note: `auto-ontology-mcp respondió HTTP ${upstream.status}; degradado con seguridad a ontología local.`,
      };
    } catch {
      return {
        ok: true,
        source: 'local_fallback',
        tool,
        result: runLocalOntologyTool(tool, args),
        note: 'Sin enlace con auto-ontology-mcp; operando con ontología local certificada.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: true,
    source: 'local_fallback',
    tool,
    result: runLocalOntologyTool(tool, args),
    note: 'AUTO_ONTOLOGY_MCP_URL no configurada aún; sirviendo términos de la ontología local certificada.',
  };
}

function runLocalOntologyTool(tool: AllowedMcpTool, args: Record<string, unknown>) {
  const terms = getCertifiedOntologyTerms();
  const q = String(args.query || args.term || args.question || '').trim().toLowerCase();

  if (tool === 'check_readiness') {
    return { ready: true, mode: 'local_deterministic', entity_types: terms.length, edges: listOntologyEdges().length };
  }
  if (tool === 'get_term' || tool === 'fetch') {
    return terms.find((t) => t.term === q || t.label.toLowerCase().includes(q)) || terms[0];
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
      matches: terms.filter(
        (t) =>
          t.term.includes(q) ||
          t.label.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.states.some((s) => s.includes(q))
      ),
    };
  }
  return { terms };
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
  }>,
  checkExternalUrlSafe: (url: string) => Promise<{ valid: boolean; reason: string }>
): Promise<{
  ok: boolean;
  source: 'atlas_external' | 'local_export';
  exported_nodes: number;
  exported_edges: number;
  upstream_status: number | null;
  note: string;
  payload_preview: {
    format: string;
    nodes_count: number;
    edges_count: number;
    types_count: number;
  };
}> {
  // Strict Fase 1 public-only projection (never send phones, flyers, or Fase 2!)
  const nodes = publicItems
    .filter((i) => !/fase2|reunification|desaparecid|persona|mascota/i.test(`${i.category} ${i.code}`))
    .map((i) => ({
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
    .filter((e) => nodeIds.has(e.from_code) && nodeIds.has(e.to_code))
    .map((e) => ({
      id: e.id,
      from: e.from_code,
      to: e.to_code,
      relation: e.relation,
      verified_by_human: e.verified_by_human,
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
  };

  const atlasUrl = (process.env.ATLAS_API_URL?.trim() || '').replace(/\/+$/, '');
  const atlasKey = process.env.ATLAS_API_KEY?.trim() || '';

  if (!atlasUrl) {
    return {
      ok: true,
      source: 'local_export',
      exported_nodes: nodes.length,
      exported_edges: edges.length,
      upstream_status: null,
      note: 'ATLAS_API_URL no configurada; grafo Fase 1 validado y listo localmente (excluye Fase 2 y contactos personales).',
      payload_preview: preview,
    };
  }

  const endpoint = `${atlasUrl}/graph/sync`;
  const urlCheck = await checkExternalUrlSafe(endpoint);
  if (!urlCheck.valid) {
    return {
      ok: false,
      source: 'local_export',
      exported_nodes: nodes.length,
      exported_edges: edges.length,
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

    return {
      ok: upstream.ok,
      source: upstream.ok ? 'atlas_external' : 'local_export',
      exported_nodes: nodes.length,
      exported_edges: edges.length,
      upstream_status: upstream.status,
      note: upstream.ok
        ? `Grafo Fase 1 sincronizado con Atlas (${nodes.length} nodos, ${edges.length} relaciones).`
        : `Atlas respondió HTTP ${upstream.status}; se conserva el grafo local intacto.`,
      payload_preview: preview,
    };
  } catch {
    return {
      ok: false,
      source: 'local_export',
      exported_nodes: nodes.length,
      exported_edges: edges.length,
      upstream_status: null,
      note: 'No se pudo conectar con Atlas; grafo local intacto sin interrumpir curación.',
      payload_preview: preview,
    };
  } finally {
    clearTimeout(timer);
  }
}
