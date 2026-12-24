import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayudaec-descartados-'));
process.env.PERSISTENCE_DIR = dir;
const { setAsideDiscarded } = await import('../server/discardedRecords.ts');

const rows = [{ id: 'x', nota: 'dato que hay que poder recuperar' }];
const copies = () => fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
const copied = () => JSON.parse(fs.readFileSync(path.join(dir, copies()[0]), 'utf8')).data;

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('una copia dañada o cifrada con otra clave se aparta y se vuelve a crear', () => {
  assert.equal(setAsideDiscarded('almacen', rows), true);
  const file = path.join(dir, copies()[0]);
  for (const [content, kept] of [
    [Buffer.from('{ cortado'), '.corrupt-'],
    [Buffer.concat([Buffer.from('AYC1'), Buffer.alloc(60)]), '.otra-clave-'],
  ] as const) {
    fs.writeFileSync(file, content);
    assert.equal(setAsideDiscarded('almacen', rows), true);
    assert.deepEqual(copied(), rows);
    assert.ok(fs.readdirSync(dir).some((f) => f.includes(kept)), kept);
  }
});

test('si leer la copia lanza un error, devuelve false en vez de propagarlo', () => {
  fs.writeFileSync(path.join(dir, copies()[0]), Buffer.concat([Buffer.from('AYC1'), Buffer.alloc(60)]));
  const rename = mock.method(fs, 'renameSync', () => {
    throw new Error('sin permiso');
  });
  try {
    assert.equal(setAsideDiscarded('almacen', rows), false);
  } finally {
    rename.mock.restore();
  }
});
