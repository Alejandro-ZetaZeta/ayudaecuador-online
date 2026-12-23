import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { jsonFetch, startTestServer, teamHeaders, type StartedServer } from './helpers.ts';

type Body = Record<string, any>;
const FEEDS = '/api/v1/intelligence/rss-sources';
const EDGES = '/api/v1/ontology/edges';
// Una IP pública evita depender de DNS en las pruebas; nunca se consulta.
const FEED_URL = 'https://93.184.216.34/feed';

async function setup(env: Record<string, string> = {}, seed: Record<string, Body> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayudaec-persist-ontology-'));
  const file = (name: string) => path.join(dir, `${name}.json`);
  for (const [name, data] of Object.entries(seed)) {
    fs.writeFileSync(file(name), JSON.stringify({ version: 1, saved_at: new Date().toISOString(), data }));
  }
  const fullEnv = { PERSISTENCE_DIR: dir, ...env };
  let server: StartedServer = await startTestServer(fullEnv);

  const call = async (method: string, route: string, payload?: Body) => {
    const { res, body } = await jsonFetch(`${server.baseUrl}${route}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...teamHeaders('super_admin') },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    return { status: res.status, body: body as Body };
  };

  return {
    dir,
    call,
    ontology: async () => (await call('GET', '/api/v1/ontology/export.json')).body,
    edges: async () => (await call('GET', '/api/v1/ontology/export.json')).body.relations as Body[],
    addEdge: (from_code: string, to_code: string) => call('POST', EDGES, { from_code, to_code, relation: 'conecta_a' }),
    addFeed: (name: string, url: string) => call('POST', FEEDS, { name, url }),
    feeds: async () => (await call('GET', FEEDS)).body.sources as Body[],
    saved: (name: string) => JSON.parse(fs.readFileSync(file(name), 'utf8')).data as Body,
    restart: async () => {
      await server.stop();
      server = await startTestServer(fullEnv);
    },
    /** Una carpeta con el nombre del archivo hace fallar el guardado, también si las pruebas corren como root. */
    breakDisk: (name: string) => {
      fs.rmSync(file(name), { force: true });
      fs.mkdirSync(file(name));
    },
    fixDisk: (name: string) => fs.rmdirSync(file(name)),
    close: async () => {
      await server.stop();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

const key = (e: Body) => `${e.from}|${e.relation}|${e.to}`;
const customType = (id: string): Body => ({
  id,
  label: `Tipo ${id}`,
  flow: 'centros',
  default_ttl_hours: 24,
  default_severity: 'P4_refugio',
  initial_state: 'abierto',
  states: [{ id: 'abierto', label: 'Abierto', tone: 'normal' }, { id: 'cerrado', label: 'Cerrado', tone: 'terminal', is_terminal: true }],
  actions: [{ id: 'cerrar', label: 'Cerrar', to_state: 'cerrado' }],
});
const terms = (o: Body) => (o.terms as Body[]).map((t) => t.term);

test('las relaciones que decidió el equipo sobreviven a un reinicio', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    const [removed, recreated, verified] = (await s.edges()).filter((e) => e.source === 'auto_regla' && e.data_verification !== 'rejected');
    assert.equal((await s.call('DELETE', `${EDGES}/${removed.id}`)).status, 200);
    assert.equal((await s.call('DELETE', `${EDGES}/${recreated.id}`)).status, 200);
    assert.equal((await s.call('POST', `${EDGES}/${verified.id}/verify`, {})).status, 200);
    assert.equal((await s.addEdge('X-1', 'X-2')).status, 201);
    const again = await s.call('POST', EDGES, { from_code: recreated.from, to_code: recreated.to, relation: recreated.relation });
    assert.equal(again.status, 201);
    const before = await s.edges();

    await s.restart();
    const after = await s.edges();
    assert.deepEqual(after.map(key).sort(), before.map(key).sort());
    const find = (e: Body) => after.find((x) => key(x) === key(e));
    assert.equal(find(removed), undefined, 'la automática borrada no vuelve');
    assert.equal(find(recreated)?.source, 'curador');
    assert.equal(find(verified)?.verified_by_human, true);
    assert.equal(find({ from: 'X-1', relation: 'conecta_a', to: 'X-2' })?.source, 'curador');

    const { edges } = s.saved('ontology');
    assert.equal(edges.length, 3, 'las automáticas sin verificar no se guardan: se recalculan');
  } finally {
    await s.close();
  }
});

test('los tipos publicados y el borrador sobreviven a un reinicio', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    assert.equal((await s.call('POST', '/api/v1/ontology/types', customType('refugio_movil'))).status, 201);
    await s.restart();
    const published = await s.call('POST', '/api/v1/ontology/versions/publish', {});
    assert.equal(published.body.version, 2, 'el borrador se puede publicar después de reiniciar');
    assert.equal((await s.call('POST', '/api/v1/ontology/types', customType('cocina_movil'))).status, 201);

    await s.restart();
    const o = await s.ontology();
    assert.equal(o.active_version, 2);
    assert.equal(o.content_hash, published.body.content_hash);
    assert.ok(terms(o).includes('refugio_movil'));
    assert.ok(!terms(o).includes('cocina_movil'), 'el borrador sigue sin publicarse');
    assert.equal((await s.call('POST', '/api/v1/ontology/versions/publish', {})).body.version, 3);
    assert.ok(terms(await s.ontology()).includes('cocina_movil'));
  } finally {
    await s.close();
  }
});

test('un tipo base que la versión guardada no tiene se agrega sin alterarla', { timeout: 60000 }, async () => {
  const source = await setup();
  let data: Body;
  try {
    assert.equal((await source.call('POST', '/api/v1/ontology/types', customType('refugio_movil'))).status, 201);
    assert.equal((await source.call('POST', '/api/v1/ontology/versions/publish', {})).status, 200);
    data = source.saved('ontology');
    data.published[0].types = data.published[0].types.filter((t: Body) => t.id !== 'via');
  } finally {
    await source.close();
  }
  const s = await setup({}, { ontology: data });
  try {
    const o = await s.ontology();
    assert.ok(terms(o).includes('via') && terms(o).includes('refugio_movil'));
    const versions = async () => (await s.call('GET', '/api/v1/ontology/versions')).body.published as Body[];
    const [, v2] = await versions();
    assert.equal(v2.type_count, data.published[0].types.length);
    assert.equal((await s.call('POST', '/api/v1/ontology/types', customType('cocina_movil'))).status, 201);
    assert.equal((await s.call('POST', '/api/v1/ontology/versions/publish', {})).status, 200);
    assert.equal((await versions())[2].type_count, v2.type_count + 2, 'la siguiente versión ya incluye el tipo base');
  } finally {
    await s.close();
  }
});

test('las fuentes RSS agregadas sobreviven y las oficiales salen del código', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    const official = (await s.feeds()).length;
    const first = await s.addFeed('Radio local', FEED_URL);
    assert.equal(first.status, 201, JSON.stringify(first.body));
    assert.equal((await s.addFeed('Otra radio', `${FEED_URL}/2`)).status, 201);
    assert.equal((await s.call('DELETE', `${FEEDS}/${first.body.source.id}`)).status, 200);

    await s.restart();
    const feeds = await s.feeds();
    assert.equal(feeds.length, official + 1);
    assert.deepEqual(feeds.filter((f) => !f.builtin).map((f) => f.name), ['Otra radio']);
    assert.equal(s.saved('rss_sources').length, 1, 'las oficiales no se copian al archivo');
    assert.equal((await s.addFeed('Repetida', `${FEED_URL}/2`)).status, 409);
  } finally {
    await s.close();
  }
});

test('lo que no se pudo guardar queda sin efecto', { timeout: 60000 }, async () => {
  const s = await setup();
  try {
    assert.equal((await s.call('POST', '/api/v1/ontology/types', customType('refugio_movil'))).status, 201);
    const own = (await s.addEdge('X-1', 'X-2')).body.edge.id;
    const feed = (await s.addFeed('Radio local', FEED_URL)).body.source.id;
    const auto = (await s.edges()).find((e) => e.source === 'auto_regla' && !e.verified_by_human && e.data_verification !== 'rejected');
    const snapshot = async () => {
      const { generated_at: _ignored, ...ontology } = await s.ontology();
      return { ontology, feeds: await s.feeds() };
    };
    const before = await snapshot();
    s.breakDisk('ontology');
    s.breakDisk('rss_sources');

    const attempts: Array<[string, string, Body?]> = [
      ['POST', EDGES, { from_code: 'X-3', to_code: 'X-4', relation: 'conecta_a' }],
      ['POST', `${EDGES}/${auto?.id}/verify`, {}],
      ['DELETE', `${EDGES}/${own}`],
      ['DELETE', `${EDGES}/${auto?.id}`],
      ['POST', '/api/v1/ontology/types', customType('cocina_movil')],
      ['POST', '/api/v1/ontology/versions/publish', {}],
      ['POST', FEEDS, { name: 'Otra radio', url: `${FEED_URL}/2` }],
      ['DELETE', `${FEEDS}/${feed}`],
    ];
    for (const [method, route, payload] of attempts) {
      const res = await s.call(method, route, payload);
      assert.equal(res.status, 503, `${method} ${route}: ${JSON.stringify(res.body)}`);
      assert.ok(res.body.error);
    }
    assert.deepEqual(await snapshot(), before);

    s.fixDisk('ontology');
    s.fixDisk('rss_sources');
    assert.equal((await s.call('POST', '/api/v1/ontology/versions/publish', {})).body.version, 2, 'se puede reintentar');
    assert.equal((await s.call('DELETE', `${FEEDS}/${feed}`)).status, 200);
  } finally {
    await s.close();
  }
});

test('al arrancar se ignoran los registros dañados y las direcciones no permitidas', { timeout: 60000 }, async () => {
  const source = await setup();
  let ontology: Body;
  let feeds: Body[];
  try {
    assert.equal((await source.addEdge('X-1', 'X-2')).status, 201);
    assert.equal((await source.addEdge('X-3', 'X-4')).status, 201);
    assert.equal((await source.call('POST', '/api/v1/ontology/types', customType('refugio_movil'))).status, 201);
    assert.equal((await source.call('POST', '/api/v1/ontology/versions/publish', {})).status, 200);
    assert.equal((await source.call('POST', '/api/v1/ontology/types', customType('cocina_movil'))).status, 201);
    assert.equal((await source.addFeed('Buena', FEED_URL)).status, 201);
    assert.equal((await source.addFeed('Interna', `${FEED_URL}/2`)).status, 201);
    ontology = source.saved('ontology');
    feeds = source.saved('rss_sources') as Body[];
    ontology.edges.find((e: Body) => e.from_code === 'X-3').relation = 'inventada';
    ontology.published.push({ ...ontology.published[0], version: 3, types: [{ id: 'roto' }] });
    ontology.active_version = 3;
    ontology.candidate.types[0].states = null;
    ontology.removed_auto_edges.push(7);
    feeds[1].url = 'https://127.0.0.1/feed';
    feeds.push(null as unknown as Body);
  } finally {
    await source.close();
  }
  const s = await setup({}, { ontology, rss_sources: feeds });
  try {
    const own = (await s.edges()).filter((e) => e.source === 'curador');
    assert.deepEqual(own.map((e) => e.from), ['X-1']);
    const versions = (await s.call('GET', '/api/v1/ontology/versions')).body;
    assert.equal(versions.active, 2, 'usa la versión válida más reciente');
    assert.equal(versions.candidate, null);
    assert.deepEqual((await s.feeds()).filter((f) => !f.builtin).map((f) => f.name), ['Buena']);
  } finally {
    await s.close();
  }
});

test('con la persistencia desactivada funciona sin escribir archivos', { timeout: 60000 }, async () => {
  const s = await setup({ PERSISTENCE_DISABLED: '1' });
  try {
    assert.equal((await s.addEdge('X-1', 'X-2')).status, 201);
    assert.equal((await s.addFeed('Radio local', FEED_URL)).status, 201);
    assert.deepEqual(fs.readdirSync(s.dir), []);
  } finally {
    await s.close();
  }
});
