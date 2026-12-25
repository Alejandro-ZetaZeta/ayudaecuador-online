import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { EL_NINO_2026_RECORDS } from '../server/elNino2026Seed.ts';
import { listInfrastructureReports } from '../server/infrastructureStore.ts';
import { listAllIntakeItemsRaw } from '../server/intakeStore.ts';
import { jsonFetch, startTestServer, teamHeaders } from './helpers.ts';

const FUENTES = EL_NINO_2026_RECORDS.flatMap((r) => [r, ...(r.earlier ?? [])].map((s) => ({ id: r.id, nombre: s.source_name, url: s.source_uri })));
const registro = (id: string) => EL_NINO_2026_RECORDS.find((r) => r.id === id)!;

describe('la fuente de cada dato es quien lo publicó', { timeout: 60000 }, () => {
  it('ningún dato base ni su historial pone como fuente a quien lo recopiló', () => {
    for (const f of FUENTES) assert.doesNotMatch(f.nombre, /polim[eé]trica/i, `${f.id}: ${f.url}`);
  });

  it('un mismo enlace lleva siempre el mismo nombre en lo que recopiló Polimétrica', () => {
    const ids = /^(a-(2[6-9]|3\d|4[0-2])|v-(29|3\d|4\d|50)|n-(1[2-9]|2[0-2]))$/;
    const nombres = new Map<string, string>();
    for (const f of FUENTES.filter((x) => ids.test(x.id))) {
      assert.equal(nombres.get(f.url) ?? f.nombre, f.nombre, f.url);
      nombres.set(f.url, f.nombre);
    }
  });

  it('el nombre nuevo llega a lo ya guardado sin tocar lo que editó el equipo', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayudaec-fuente-'));
    const guardar = (name: string, data: unknown) =>
      fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ version: 1, saved_at: '2026-12-25T12:00:00.000Z', data }));

    // Como estaba guardado antes: todo con la fuente «Polimétrica», y a-27 además editado por el equipo.
    const intake = structuredClone(listAllIntakeItemsRaw()).filter((i) => ['in_seed_a-26', 'in_seed_a-27', 'in_seed_v-41'].includes(i.id));
    assert.equal(intake.length, 3);
    for (const i of intake) for (const s of i.sources) s.label = 'Polimétrica';
    const editado = intake.find((i) => i.id === 'in_seed_a-27')!;
    editado.title = 'Título que puso el equipo';
    editado.updated_at = '2026-12-25T10:00:00-05:00';
    editado.sources.push({ url: 'https://example.org/nota', label: 'Fuente que puso el equipo', added_at: editado.updated_at });
    guardar('intake', intake);

    const vias = structuredClone(listInfrastructureReports()).filter((i) => i.id === 'inf_seed_v-17');
    const v17 = registro('v-17');
    for (const h of vias[0].history) h.note = h.note.replace(`Importado desde ${v17.source_name} (`, 'Importado desde Polimétrica (');
    assert.match(vias[0].history.at(-1)!.note, /^Importado desde Polimétrica \(/);
    vias[0].history.push({ status: 'atendido', timestamp: '2026-12-25T10:00:00-05:00', actor_role: 'coordinator', note: 'Dato de Polimétrica, confirmado.' });
    guardar('infrastructure', vias);

    const server = await startTestServer({ PERSISTENCE_DIR: dir });
    try {
      const { body } = await jsonFetch(`${server.baseUrl}/api/v1/intake?curation_state=aprobado`);
      for (const id of ['a-26', 'a-27', 'v-41']) {
        const r = registro(id);
        const item = (body.items as any[]).find((i) => i.id === `in_seed_${id}`);
        const esperado = [r, ...(r.earlier ?? [])].map((s) => s.source_name);
        assert.deepEqual(item.sources.map((s: any) => s.label).slice(0, esperado.length), esperado, id);
      }
      const a27 = (body.items as any[]).find((i) => i.id === 'in_seed_a-27');
      assert.equal(a27.title, 'Título que puso el equipo');
      assert.equal(a27.sources.at(-1).label, 'Fuente que puso el equipo');

      const { body: infra } = await jsonFetch(`${server.baseUrl}/api/v1/infrastructure`, { headers: teamHeaders('coordinator') });
      const notas = (infra.reports as any[]).find((i) => i.id === 'inf_seed_v-17').history.map((h: any) => h.note);
      assert.ok(notas.some((n: string) => n.startsWith(`Importado desde ${v17.source_name} (`)));
      assert.equal(notas.at(-1), 'Dato de Polimétrica, confirmado.');
    } finally {
      await server.stop();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
