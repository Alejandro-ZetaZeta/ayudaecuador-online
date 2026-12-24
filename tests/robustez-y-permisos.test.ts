import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { extractCleanDocument } from '../server/fastExtract.ts';
import { looksLikeStaff } from '../server/messagingStore.ts';
import { redactSensitiveData } from '../server/sourcesStore.ts';
import { jsonFetch, startTestServer, TEST_CURATOR_TOKEN, type StartedServer } from './helpers.ts';

const json = { 'Content-Type': 'application/json' };
const team = { ...json, Authorization: `Bearer ${TEST_CURATOR_TOKEN}` };

function timed(run: () => unknown): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

describe('Textos hechos para detener el servidor', () => {
  it('los espacios y los números largos se revisan rápido', () => {
    for (const text of [`cuenta${' '.repeat(50_000)}x`, `c.i.${' '.repeat(50_000)}x`, 'cuenta '.repeat(20_000), `cuenta ${'1 '.repeat(50_000)}`]) {
      assert.ok(timed(() => redactSensitiveData(text)) < 500, text.slice(0, 12));
    }
  });

  it('las cuentas y cédulas se siguen ocultando', () => {
    for (const text of ['cuenta 2201234567', 'Cuenta de ahorros: 2201 234 567', 'cuenta corriente # 22-0123-4567', `cuenta${' '.repeat(40)}2201234567`]) {
      const { sanitized, flags } = redactSensitiveData(text);
      assert.match(sanitized, /CUENTA REDACTADA/, text);
      assert.deepEqual(flags, ['cuenta_bancaria_redactada']);
    }
    for (const text of ['CI 1710034065', 'C.I.: 1710034065', 'c. i. # 1710034065']) {
      assert.match(redactSensitiveData(text).sanitized, /C\.I\. REDACTADA/, text);
    }
    assert.deepEqual(redactSensitiveData('Se necesita agua en Manta').flags, []);
  });

  it('una página con miles de etiquetas sin cerrar se lee rápido', () => {
    for (const piece of ['<title>', '<meta ', '<meta property="og:title" ', '<!--', '<script>', '<article>', '<', '<div ', `<meta ${'a'.repeat(1500)}>`]) {
      const page = `<html>${piece.repeat(Math.ceil(120_000 / piece.length))}`;
      assert.ok(timed(() => extractCleanDocument(page)) < 1500, piece.slice(0, 30));
    }
  });

  it('una página normal conserva título, fecha y texto, sin menús ni código', () => {
    const doc = extractCleanDocument(`<html lang="es"><head><meta content='Agua para Manta' property='og:title'>
      <meta name="description" content="Resumen &amp; datos"><meta property="article:published_time" content="2026-12-01">
      <link rel="canonical" href="https://example.org/nota"></head><body><nav>Menú que no debe salir nunca</nav>
      <article><!-- oculto en un comentario --><script>const oculto = 'código que no debe salir';</script>
      <p>El centro de acopio de Manta recibe agua embotellada desde las ocho.</p><p>${'Más detalles del pedido. '.repeat(5)}</p></article></body></html>`);
    assert.equal(doc.title, 'Agua para Manta');
    assert.equal(doc.description, 'Resumen & datos');
    assert.equal(doc.published_at, '2026-12-01');
    assert.equal(doc.canonical_url, 'https://example.org/nota');
    assert.equal(doc.language, 'es');
    assert.match(doc.blocks[0], /^El centro de acopio de Manta/);
    assert.doesNotMatch(doc.blocks.join(' '), /oculto|código|Menú/);
  });
});

it('nadie se presenta como parte del equipo', () => {
  for (const [name, org] of [['Gestor(coordinator)', ''], ['Ana Pérez', 'Equipo verificado'], ['Ge\u200bstor', ''], ['G\u0435stor', ''], ['Ana', 'AyudaEcuador']]) {
    assert.equal(looksLikeStaff(name, org), true, `${name} · ${org}`);
  }
  for (const [name, org] of [['Ana Pérez', ''], ['María-José Ñacato', 'Cruz Roja'], ["Luis O'Neill", 'Equipo Scout Manta']]) {
    assert.equal(looksLikeStaff(name, org), false, `${name} · ${org}`);
  }
});

describe('Permisos y respuestas', () => {
  let server: StartedServer;
  before(async () => { server = await startTestServer(); });
  after(async () => { await server.stop(); });

  type Reply = { res: Response; body: Record<string, any> };
  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = json): Promise<Reply> =>
    jsonFetch(`${server.baseUrl}${path}`, { method, headers, ...(body !== undefined && { body: JSON.stringify(body) }) });

  it('una solicitud mal formada recibe un error y el servidor sigue en pie', async () => {
    const odd = { toString: 1 };
    const requests: Array<[string, string, unknown?]> = [
      ['GET', '/api/integrations/redir/center-qr/persona'],
      ['GET', '/api/integrations/redir/center-qr/fase2'],
      ['GET', '/api/v1/federated/blueprints/constructor'],
      ['POST', '/api/integrations/paquidermus/search', { limit: odd }],
      ['POST', '/api/v1/donations/match', { category: odd }],
      ['POST', '/api/v1/donations', { category: odd, intent: odd, actor_type: odd }],
      ['POST', '/api/v1/emergencies', { provinces: [odd] }],
      ['POST', '/api/v1/factcheck', { verdict: odd, media_kind: odd }],
      ['POST', '/api/v1/volunteers', { skills: [odd] }],
    ];
    for (const [method, path, body] of requests) {
      const { res } = await call(method, path, body);
      assert.ok(res.status >= 400 && res.status < 500, `${method} ${path}: ${res.status}`);
    }
    // El emoji queda partido al recortar la búsqueda
    const { res } = await call('GET', `/api/v1/datos-abiertos/search?q=${'a'.repeat(119)}${encodeURIComponent('🌧️')}`);
    assert.ok(res.status < 500);
    assert.equal((await call('GET', '/api/v1/health')).res.status, 200);
  });

  it('sin sesión nadie cambia ni lee un reporte por su código, y el cambio del equipo queda registrado', async () => {
    const { body } = await call('POST', '/api/v1/intake', { raw_input: 'Acopio en Manta recibe agua y víveres', public_contact: '0991234567' });
    for (const action of ['confirm_active', 'mark_needs_verification']) {
      for (const id of [body.item.id, body.item.code]) {
        const denied = await call('POST', `/api/v1/intake/${id}/action`, { action });
        assert.equal(denied.res.status, 401);
        assert.equal(denied.body.item, undefined);
      }
    }
    const changed = await call('POST', `/api/v1/intake/${body.item.id}/action`, { action: 'confirm_active' }, team);
    assert.equal(changed.res.status, 200);
    const audit = await call('GET', '/api/v1/audit', undefined, team);
    assert.match(JSON.stringify(audit.body), new RegExp(`intake\\.confirm_active[^}]*${body.item.code}`));
  });

  it('lo que falta revisar no sale en enlaces cortos, tareas ni recibos', async () => {
    const source = await call('POST', '/api/v1/sources', {
      title: 'Título secreto en cuarentena', issuer_name: 'Vecinos de Manta', origin_kind: 'post_x', province: 'Manabí', canton: 'Manta',
      address_summary: 'Calle de prueba 123', items_summary: 'Agua',
    });
    assert.equal(source.res.status, 201);
    for (const path of ['/api/v1/short-links', '/api/v1/volunteers/worker-tasks']) {
      assert.doesNotMatch(JSON.stringify((await call('GET', path)).body), /secreto/, path);
      assert.match(JSON.stringify((await call('GET', path, undefined, team)).body), /secreto/, path);
    }

    const activity = { volunteer_code: 'VOL-PRUEBA', province: 'Manabí', category: 'otro', summary: 'Texto secreto sin revisar', hours: 1, idempotency_key: 'clave-de-reintento-1' };
    const first = await call('POST', '/api/v1/volunteers/activities', activity);
    assert.equal(first.res.status, 201);
    const receipt = await call('GET', `/api/v1/volunteers/activities/${first.body.activity.folio}/receipt`);
    const again = await call('POST', '/api/v1/volunteers/activities', activity);
    assert.equal(again.body.deduplicated, true);
    assert.equal(again.body.activity.folio, first.body.activity.folio);
    for (const { body } of [receipt, again]) assert.doesNotMatch(JSON.stringify(body), /secreto|clave-de-reintento/);
  });

  it('del análisis de una noticia solo se guardan los campos conocidos', async () => {
    const { res, body } = await call('POST', '/api/v1/factcheck', {
      headline: 'Afirmación por revisar', claim_summary: 'Una afirmación larga para revisar', media_kind: 'texto',
      ai_analysis: { summary: 'x'.repeat(50_000), extra: 'y'.repeat(50_000), observed_cues: [{ toString: 1 }, 'señal'] },
    });
    assert.equal(res.status, 201);
    assert.ok(JSON.stringify(body.item.ai_analysis).length < 3000);
    assert.deepEqual(body.item.ai_analysis.observed_cues, ['señal']);
  });

  it('un encabezado inventado no cambia la dirección de los enlaces', async () => {
    const res = await fetch(`${server.baseUrl}/api/v1/short-links`, { headers: { 'X-Forwarded-Host': 'sitio-ajeno.example' } });
    assert.doesNotMatch(await res.text(), /sitio-ajeno/);
    assert.match(res.headers.get('content-security-policy') ?? '', /frame-ancestors 'self'/);
  });
});
