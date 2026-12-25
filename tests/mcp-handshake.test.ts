import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { curatorTokenHeader, getFreePort, jsonFetch, startTestServer, type StartedServer } from './helpers.ts';

interface MockMcp {
  url: string;
  calls: string[];
  close: () => Promise<void>;
  failNext: boolean;
}

async function startMockMcp(): Promise<MockMcp> {
  const port = await getFreePort();
  const state: MockMcp = {
    url: `http://127.0.0.1:${port}/mcp`,
    calls: [],
    failNext: false,
    close: async () => undefined,
  };

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c as Buffer));
    req.on('end', () => {
      if (state.failNext) {
        res.statusCode = 503;
        res.end('unavailable');
        return;
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {
        method?: string;
        id?: string;
        params?: { name?: string };
      };
      state.calls.push(body.method || 'unknown');
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('mcp-session-id', 'sess_test_ayudaec');
      if (body.method === 'initialize') {
        res.end(JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          result: { protocolVersion: '2024-11-05', capabilities: {}, serverInfo: { name: 'mock-mcp' } },
        }));
        return;
      }
      if (body.method === 'notifications/initialized') {
        res.statusCode = 202;
        res.end('');
        return;
      }
      if (body.method === 'tools/call') {
        if (req.headers['mcp-session-id'] !== 'sess_test_ayudaec') {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'missing session' }));
          return;
        }
        res.end(JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          result: { content: [{ type: 'text', text: 'mock-ok' }], tool: body.params?.name },
        }));
        return;
      }
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'unknown method' }));
    });
  });

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', () => resolve()));
  state.close = () =>
    new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  return state;
}

describe('handshake MCP local', { timeout: 60000 }, () => {
  let mock: MockMcp;
  let server: StartedServer;

  before(async () => {
    mock = await startMockMcp();
    server = await startTestServer({ AUTO_ONTOLOGY_MCP_URL: mock.url });
  });

  after(async () => {
    await server?.stop();
    await mock?.close();
  });

  it('hace initialize antes de tools/call y degrada si el MCP cae', async () => {
    const ok = await jsonFetch(`${server.baseUrl}/api/v1/ontology/mcp/query`, {
      method: 'POST',
      headers: curatorTokenHeader(),
      body: JSON.stringify({ tool: 'check_readiness', arguments: {} }),
    });
    assert.equal(ok.res.ok, true);
    assert.equal(ok.body.source, 'auto_ontology_mcp');
    assert.equal(ok.body.degraded, false);
    assert.equal(mock.calls[0], 'initialize');
    assert.equal(mock.calls.includes('tools/call'), true);

    const before = mock.calls.length;
    const visitor = await jsonFetch(`${server.baseUrl}/api/v1/ontology/mcp/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool: 'get_term', arguments: { term: 'acopio' } }),
    });
    assert.equal(visitor.body.source, 'local_fallback', 'sin sesión no se usa la clave del servidor');
    assert.equal((visitor.body.result as { found?: boolean }).found, true);
    assert.equal(mock.calls.length, before);

    mock.failNext = true;
    const degraded = await jsonFetch(`${server.baseUrl}/api/v1/ontology/mcp/query`, {
      method: 'POST',
      headers: curatorTokenHeader(),
      body: JSON.stringify({ tool: 'get_term', arguments: { term: 'via' } }),
    });
    assert.equal(degraded.body.source, 'local_fallback');
    assert.equal(degraded.body.degraded, true);
  });
});
