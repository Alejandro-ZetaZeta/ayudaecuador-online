import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parseBalances } from '../server/donationBalances.ts';
import { OFFICIAL_MTDH_CENTERS } from '../src/data/officialMtdhCenters.ts';
import { balanceQuantity } from '../src/types/sitedeck.ts';
import { curatorTokenHeader, startTestServer } from './helpers.ts';

const slug = 'mtdh-pichincha-quito-norte';
const row = {
  center_slug: slug, category: 'agua', unit: 'cajas', urgency: 'alta',
  requested: 50, received: 20, committed: 10, reported_by: 'bodega',
  confirmed_at: new Date(Date.now() - 60_000).toISOString(), ttl_hours: 4,
};

test('la vigencia termina en el instante indicado y solo se publican cifras del producto solicitado', () => {
  const expires = Date.parse(row.confirmed_at) + row.ttl_hours * 3_600_000;
  const rows = [{ ...row, note: 'Privada' }, { ...row, category: 'alimentos', requested: 3, unit: 'kits' }];
  const data = parseBalances(rows, OFFICIAL_MTDH_CENTERS, 'agua', expires - 1).get(slug)!;
  assert.equal(data.unassigned, 20);
  assert.equal(data.expires_at, new Date(expires).toISOString());
  assert.equal('note' in data, false);
  assert.equal(parseBalances(rows, OFFICIAL_MTDH_CENTERS, 'agua', expires).size, 0);
  const excess = parseBalances(rows, OFFICIAL_MTDH_CENTERS, 'alimentos').get(slug)!;
  assert.equal(excess.to_receive, 0);
  assert.equal(excess.unassigned, 0);
  assert.equal(balanceQuantity(1, 'cajas'), '1 caja');
  assert.equal(balanceQuantity(3, 'kg'), '3 kg');
});

test('faltan datos, unidades incompatibles, duplicados y fechas imposibles impiden publicar el corte', () => {
  const parse = (value: unknown) => parseBalances(value, OFFICIAL_MTDH_CENTERS, 'agua');
  for (const bad of [
    { unit: 'palés' }, { unit: '__proto__' }, { committed: undefined }, { received: null },
    { requested: '50' }, { requested: -1 }, { received: 0.5 }, { committed: Number.MAX_SAFE_INTEGER + 1 },
    { category: 'rescate' }, { center_slug: 'sin-centro' }, { reported_by: 'particular' },
    { urgency: 'cubierta' }, { ttl_hours: 0 }, { ttl_hours: 49 }, { confirmed_at: 'ayer' },
    { confirmed_at: '2020-02-30T00:00:00Z' }, { confirmed_at: '2020-01-01T00:00:00' },
    { confirmed_at: new Date(Date.now() + 60_000).toISOString() },
  ]) assert.throws(() => parse([{ ...row, ...bad }]), JSON.stringify(bad));
  for (const invalid of [null, {}, [null], [row, { ...row, unit: 'litros' }]]) {
    assert.throws(() => parse(invalid));
  }
});

test('el saldo de la bodega se concilia sin convertir texto libre en existencias', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ayudaec-saldos-'));
  const file = join(dir, 'saldos.json');
  t.after(() => rm(dir, { recursive: true, force: true }));
  const publish = (rows: unknown[]) => writeFile(file, JSON.stringify(rows));
  await publish([row]);
  const server = await startTestServer({
    DONATION_BALANCES_FILE: file, PERSISTENCE_DISABLED: '1',
    REDIR_API_KEY: '', REDIR_OAUTH_ACCESS_TOKEN: '',
  });
  t.after(() => server.stop());
  const url = server.baseUrl + '/api/v1/donations';
  const post = (path: string, data: unknown) => fetch(url + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  async function destination(category = 'agua') {
    const response = await post('/match', { province: 'Pichincha', category, limit: 20 });
    assert.equal(response.status, 200);
    return (await response.json()).matches.find((m: { center_slug: string }) => m.center_slug === slug);
  }
  const pledge = {
    category: row.category, target_center_slug: slug, item_description: 'Agua de prueba',
    donor_name: 'Bodega ficticia', donor_contact: 'prueba@example.invalid',
    quantity: '20 cajas', balance_confirmed_at: row.confirmed_at,
  };
  const first = await destination();
  assert.equal(first.balance?.unassigned, 20);
  assert.equal(first.balance.to_receive, 30);
  assert.equal(first.balance.unit, 'cajas');
  assert.equal(first.balance.reported_by, 'bodega');
  assert.match(first.matched_need.quantity_needed, /20 cajas/);
  assert.equal((await destination('alimentos'))?.balance, undefined);
  assert.equal((await post('', pledge)).status, 201);
  assert.deepEqual((await destination()).balance, first.balance);

  // La bodega concilia las otras 20 cajas, luego se cancela el envío inicial de 10.
  const updated = { ...row, confirmed_at: new Date().toISOString() };
  await publish([{ ...updated, committed: 30 }]);
  assert.equal(await destination(), undefined);
  assert.equal((await post('', pledge)).status, 409);
  assert.equal((await post('', { ...pledge, balance_confirmed_at: undefined })).status, 409);
  await publish([{ ...updated, committed: 20 }]);
  assert.equal((await destination()).balance.unassigned, 10);
  assert.equal((await post('', pledge)).status, 409);
  await publish([{ ...updated, received: 25, committed: 15 }]);
  assert.equal((await destination()).balance.to_receive, 25);
  assert.equal((await destination()).balance.unassigned, 10);
  await publish([{ ...updated, received: 51, committed: 0 }]);
  assert.equal(await destination(), undefined);

  await publish([{ ...row, confirmed_at: new Date(Date.now() - 5 * 3_600_000).toISOString() }]);
  assert.equal((await destination()).balance, undefined);
  assert.equal((await post('', pledge)).status, 409);
  await publish([]);
  assert.equal((await destination()).balance, undefined);
  assert.equal((await post('', { ...pledge, balance_confirmed_at: undefined })).status, 201);
  for (const invalid of ['{', '[]'.padEnd(512 * 1024 + 1), JSON.stringify([row, row])]) {
    await writeFile(file, invalid);
    assert.equal((await post('/match', { category: 'agua' })).status, 503);
    assert.equal((await post('', pledge)).status, 503);
  }
  await rm(file);
  assert.equal((await post('/match', { category: 'agua' })).status, 503);
  assert.equal((await fetch(server.baseUrl + '/api/public/centers')).status, 200);
  assert.equal((await (await fetch(url, { headers: curatorTokenHeader() })).json()).count, 2);
});
