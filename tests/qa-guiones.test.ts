import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { leerRepo, pestanas, revisar, type Entrada } from './e2e/soporte/guiones.ts';

const guion = (id: string, titulo = 'Pedir ayuda', cubre = '`#ayuda`') => `## ${id} · ${titulo}\n\n- **Rol:** visitante\n- **Cubre:** ${cubre}\n- **Pasos:** abrir.\n- **Resultado esperado:** abre.\n`;
const base = (cambios: Partial<Entrada> = {}): Entrada => ({
  guiones: [{ nombre: 'docs/qa/a.md', texto: guion('PUB-01') }],
  pruebas: [{ nombre: 'tests/e2e/a.e2e.ts', texto: "test('PUB-01 · Pedir ayuda', async () => { abrir('ayuda'); });" }],
  secciones: ['#ayuda'],
  pendientes: [],
  ...cambios,
});
const prueba = (texto: string) => [{ nombre: 'tests/e2e/a.e2e.ts', texto }];
const falla = (entrada: Partial<Entrada>, esperado: RegExp) => assert.match(revisar(base(entrada)).join('\n'), esperado);

describe('guiones de QA', () => {
  it('los guiones, las pruebas y las secciones de la web coinciden', () => {
    const problemas = revisar(leerRepo());
    assert.deepEqual(problemas, [], `\n\n${problemas.map((p) => `- ${p}`).join('\n')}\n\nCómo resolverlo: docs/qa/README.md\n`);
  });

  it('acepta un conjunto completo', () => assert.deepEqual(revisar(base()), []));
  it('avisa de un guion sin prueba', () => falla({ pruebas: [] }, /PUB-01 no tiene prueba/));
  it('avisa de una prueba sin guion', () => falla({ guiones: [] }, /PUB-01 no tiene guion/));
  it('avisa de una prueba que no cita guion', () => falla({ pruebas: prueba("test('algo', () => {})") }, /no cita ningún guion/));
  it('avisa de títulos distintos', () => falla({ pruebas: prueba("test('PUB-01 · Otra cosa', () => { 'ayuda' })") }, /se llama «Otra cosa»/));
  it('acepta un título con variante', () => assert.deepEqual(revisar(base({ pruebas: prueba("test(`PUB-01 · Pedir ayuda (${rol})`, () => { 'ayuda' })") })), []));
  it('avisa de un identificador repetido', () => falla({ guiones: [{ nombre: 'a.md', texto: guion('PUB-01') + guion('PUB-01') }] }, /está repetido/));
  it('no deja saltar pruebas', () => {
    for (const salto of ['test.skip(true)', 'test.only("x", f)', 'test.fixme()', 'test.describe.skip("x", f)', 'test.fail()']) {
      falla({ pruebas: prueba(`test('PUB-01 · Pedir ayuda', () => { 'ayuda' }); ${salto}`) }, /no se permite/);
    }
  });
  it('avisa de una sección nueva sin cubrir', () => falla({ secciones: ['#ayuda', '#nueva'] }, /«#nueva» no está en ningún guion/));
  it('acepta una sección nueva anotada como pendiente, con motivo', () => {
    assert.deepEqual(revisar(base({ secciones: ['#ayuda', '#nueva'], pendientes: [{ seccion: '#nueva', motivo: 'En construcción' }] })), []);
    falla({ secciones: ['#ayuda', '#nueva'], pendientes: [{ seccion: '#nueva', motivo: '' }] }, /le falta el motivo/);
  });
  it('avisa de un pendiente que ya se cubrió o ya no existe', () => {
    falla({ pendientes: [{ seccion: '#ayuda', motivo: 'x' }] }, /ya está cubierta/);
    falla({ pendientes: [{ seccion: '#vieja', motivo: 'x' }] }, /ya no existe/);
  });
  it('avisa si el guion cubre algo que no existe o que su prueba no abre', () => {
    falla({ secciones: [] }, /ya no existe en la web/);
    falla({ pruebas: prueba("test('PUB-01 · Pedir ayuda', () => {})") }, /su prueba no lo abre/);
  });
  it('avisa de un archivo de pruebas que no se ejecutaría', () => falla({ pruebas: [{ nombre: 'tests/e2e/a.spec.ts', texto: '' }] }, /no se ejecutan/));
  it('lee las pestañas del código, también las condicionales', () => {
    const codigo = `const x = <Tabs label="Donaciones" tabs={[{ id: 'a', label: 'Registrar' }, ...(si ? [{ id: 'b' as const, label: 'Seguimiento' }] : [])]} />;`;
    assert.deepEqual(pestanas({ nombre: 'a.tsx', texto: codigo }), ['Donaciones > Registrar', 'Donaciones > Seguimiento']);
    assert.throws(() => pestanas({ nombre: 'a.tsx', texto: '<Tabs label="X" tabs={otras} />' }), /No se pudieron leer/);
  });
});
