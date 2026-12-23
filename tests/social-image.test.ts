import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const meta = (name: string) => html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];

it('la imagen para compartir existe, usa dirección completa y mide lo que se declara', () => {
  const url = new URL(meta('og:image') ?? '');
  assert.equal(url.protocol, 'https:');
  assert.equal(meta('twitter:image'), url.href);
  const png = fs.readFileSync(path.join(root, 'public', url.pathname));
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  assert.equal(png.readUInt32BE(16), Number(meta('og:image:width')));
  assert.equal(png.readUInt32BE(20), Number(meta('og:image:height')));
  assert.ok(png.length < 300_000, 'WhatsApp puede omitir imágenes pesadas');
});
