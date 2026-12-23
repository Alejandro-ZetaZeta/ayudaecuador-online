import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { esProvisional, LEGAL, POR_CONFIRMAR } from '../src/public/legal.ts';
import Privacidad from '../src/public/views/Privacidad.tsx';
import Terminos from '../src/public/views/Terminos.tsx';

const pages = {
  terminos: renderToStaticMarkup(createElement(Terminos)),
  privacidad: renderToStaticMarkup(createElement(Privacidad, { onOpenRights: () => {} })),
};
const publicApp = fs.readFileSync(path.resolve(import.meta.dirname, '../src/public/PublicApp.tsx'), 'utf8');
const publicViews = publicApp.slice(publicApp.indexOf('PUBLIC_VIEWS = {'), publicApp.indexOf('} as const'));

describe('términos y privacidad', () => {
  it('es provisional mientras falte un dato o la revisión legal', () => {
    assert.equal(esProvisional({ a: 'Listo', b: POR_CONFIRMAR }, true), true);
    assert.equal(esProvisional({ a: 'Listo' }, false), true);
    assert.equal(esProvisional({ a: 'Listo' }, true), false);
  });

  for (const [view, html] of Object.entries(pages)) {
    it(`#${view} es pública y está enlazada en el pie`, () => {
      assert.match(publicViews, new RegExp(`^  ${view}: '`, 'm'));
      assert.ok(publicApp.includes(`href="#${view}"`));
    });

    it(`#${view} avisa que es provisional`, () => {
      assert.equal(html.includes('Versión provisional'), esProvisional());
      assert.ok(html.includes(`Versión ${LEGAL.version}`));
    });

    it(`#${view} no enlaza a anclas que abrirían el panel`, () => {
      const hashes = [...html.matchAll(/href="#([^"]*)"/g)].map((m) => m[1]);
      for (const hash of hashes) assert.ok(['terminos', 'privacidad'].includes(hash), hash);
    });
  }
});
