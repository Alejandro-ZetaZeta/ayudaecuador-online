#!/usr/bin/env node
/**
 * Regenera las troncales con número de `public/geo/rutas/`, una por provincia, desde OpenStreetMap.
 *
 * Fuente: © colaboradores de OpenStreetMap, con licencia ODbL 1.0 (https://www.openstreetmap.org/copyright).
 *
 * Uso: baja el extracto de Ecuador de Geofabrik, saca las vías principales y corre el script:
 *   osmium tags-filter ecuador-latest.osm.pbf w/highway=motorway,trunk,primary -o vias.osm.pbf
 *   osmium export vias.osm.pbf --geometry-types=linestring -o vias.geojson
 *   node scripts/rutas-osm.mjs vias.geojson 2026-12-23
 *
 * Cada línea necesita su `ref`. Una vía con dos números («E15;E40») cuenta para los dos.
 * Necesita internet: instala mapshaper en una carpeta temporal, sin agregarlo a las dependencias.
 * Guía: docs/RUTAS.md
 */
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MAPSHAPER = 'mapshaper@0.6.121';
/** Metros. A la escala de una provincia no se nota, y el archivo pesa una décima parte. */
const SIMPLIFICAR_M = 40;
const PRECISION = 0.00001; // ≈ 1 m

/** «E15;E40», «E 15» o «e-15» pasan a ["E15", "E40"]. Lo que no es de la red estatal se deja fuera. */
export const numeros = (ref) =>
  String(ref ?? '').split(/[;,/]/).map((r) => r.trim().toUpperCase().replace(/^E[\s-]+/, 'E')).filter((r) => /^E\d+[A-Z]?$/.test(r));

function main() {
  const [entrada, corte] = process.argv.slice(2);
  if (!entrada || !fs.existsSync(entrada) || !/^\d{4}-\d{2}-\d{2}$/.test(corte ?? '')) {
    console.error('Uso: node scripts/rutas-osm.mjs vias.geojson AAAA-MM-DD (la fecha del extracto)');
    process.exitCode = 1;
    return;
  }

  const FUENTE = {
    fuente: `© colaboradores de OpenStreetMap · extracto del ${corte}`,
    url: 'https://www.openstreetmap.org/copyright',
    licencia: 'ODbL 1.0 (Open Database License)',
    contenido: 'Troncales y vías primarias con número de la red estatal (E…), partidas por provincia',
    procesado: 'Procesado por Polimétrica',
    simplificacion: `Trazo simplificado a ${SIMPLIFICAR_M} m y coordenadas a 5 decimales, para teléfonos con poca señal. Dice qué carretera es, no dónde está un daño.`,
  };

  const raiz = path.resolve(import.meta.dirname, '..');
  const geo = path.join(raiz, 'public', 'geo');
  const destino = path.join(geo, 'rutas');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rutas-'));

  const lineas = [];
  for (const f of JSON.parse(fs.readFileSync(entrada, 'utf8')).features) {
    if (!/LineString$/.test(f.geometry?.type ?? '')) continue;
    for (const ref of numeros(f.properties?.ref)) lineas.push({ type: 'Feature', properties: { ref }, geometry: f.geometry });
  }
  const todas = path.join(tmp, 'lineas.json');
  fs.writeFileSync(todas, JSON.stringify({ type: 'FeatureCollection', features: lineas }));

  execSync(`npm install --prefix "${tmp}" --no-save --no-audit --no-fund --loglevel=error ${MAPSHAPER}`, { stdio: 'inherit' });
  const mapshaper = path.join(tmp, 'node_modules', 'mapshaper', 'bin', 'mapshaper');

  /** Una entidad por línea: los cambios de una versión a otra se leen en el diff. */
  function escribir(archivo, features, extra) {
    const cabecera = JSON.stringify({ type: 'FeatureCollection', ...FUENTE, ...extra }).slice(0, -1);
    const cuerpo = features.map((f) => JSON.stringify(f)).join(',\n');
    fs.writeFileSync(archivo, `${cabecera},"features":[\n${cuerpo}\n]}\n`);
  }

  const orden = (a, b) => a.localeCompare(b, 'es', { numeric: true });
  const provincias = JSON.parse(fs.readFileSync(path.join(geo, 'parroquias', 'indice.json'), 'utf8')).provincias;
  fs.mkdirSync(destino, { recursive: true });
  const indice = provincias.map(({ dpa_provincia: codigo, provincia }) => {
    const salida = path.join(tmp, `${codigo}.json`);
    // Sin shell: las rutas con espacios llegan tal cual en Windows, Linux y macOS.
    execFileSync(process.execPath, [
      mapshaper,
      '-i', todas,
      '-clip', path.join(geo, 'parroquias', `${codigo}.geojson`),
      // Une los tramos de cada número antes de simplificar: así los cruces no se repiten.
      '-dissolve', 'ref',
      '-simplify', 'dp', `interval=${SIMPLIFICAR_M}`,
      '-o', salida, 'format=geojson', `precision=${PRECISION}`,
    ], { stdio: 'inherit' });
    const porRef = new Map();
    for (const f of fs.existsSync(salida) ? JSON.parse(fs.readFileSync(salida, 'utf8')).features : []) {
      if (!f.geometry) continue;
      const partes = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
      const lista = porRef.get(f.properties.ref) ?? [];
      lista.push(...partes.filter((p) => p.length > 1));
      porRef.set(f.properties.ref, lista);
    }
    const features = [...porRef.keys()].sort(orden)
      .map((ref) => ({ type: 'Feature', properties: { ref }, geometry: { type: 'MultiLineString', coordinates: porRef.get(ref) } }));
    const archivo = `rutas/${codigo}.geojson`;
    escribir(path.join(geo, archivo), features, { dpa_provincia: codigo, provincia });
    return { dpa_provincia: codigo, provincia, archivo, rutas: features.map((f) => f.properties.ref) };
  });
  const encabezado = JSON.stringify(FUENTE, null, 2).slice(0, -2);
  fs.writeFileSync(path.join(destino, 'indice.json'),
    `${encabezado},\n  "provincias": [\n${indice.map((p) => `    ${JSON.stringify(p)}`).join(',\n')}\n  ]\n}\n`);

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${new Set(indice.flatMap((p) => p.rutas)).size} troncales en ${indice.length} archivos → public/geo/rutas/`);
}

// Las pruebas importan `numeros` sin correr el script.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
