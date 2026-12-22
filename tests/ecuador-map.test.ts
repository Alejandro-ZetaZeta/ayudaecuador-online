import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ECUADOR_MAP_VIEWBOX, GALAPAGOS_INSET, PROVINCE_SHAPES, projectLatLng,
} from '../src/data/ecuadorProvinces.ts';
import { OFFICIAL_ASAMBLEA_CENTERS } from '../src/data/officialAsambleaCenters.ts';
import { OFFICIAL_MTDH_CENTERS } from '../src/data/officialMtdhCenters.ts';
import { ECUADOR_PROVINCES } from '../src/types/sitedeck.ts';

function polygons(d: string) {
  return d.match(/M[^Z]+Z/g)!.map(path =>
    path.slice(1, -1).split(' ').map(pair => pair.split(',').map(Number)),
  );
}

function distanceToProvince(d: string, x: number, y: number) {
  let distance = Infinity;
  for (const polygon of polygons(d)) {
    let crossings = 0;
    for (let i = 0; i < polygon.length; i++) {
      const [a, b] = polygon[i];
      const [c, e] = polygon[(i + 1) % polygon.length];
      if ((a > x) !== (c > x) && b + (x - a) * (e - b) / (c - a) > y) crossings++;
      const length = Math.hypot(c - a, e - b);
      const along = ((x - a) * (c - a) + (y - b) * (e - b)) / length;
      distance = Math.min(distance, Math.hypot(x - a, y - b));
      if (along > 0 && along < length) {
        distance = Math.min(distance, Math.abs((x - a) * (e - b) - (y - b) * (c - a)) / length);
      }
    }
    if (crossings % 2) return 0;
  }
  return distance;
}

describe('mapa provincial de Ecuador', () => {
  it('incluye las 24 provincias sin duplicados', () => {
    assert.equal(PROVINCE_SHAPES.length, 24);
    assert.deepEqual(PROVINCE_SHAPES.map(p => p.name).sort(), [...ECUADOR_PROVINCES].sort());
  });

  it('mantiene los contornos en el mapa y las etiquetas en sus provincias', () => {
    const { width, height } = ECUADOR_MAP_VIEWBOX;
    const box = GALAPAGOS_INSET;
    for (const { name, d, cx, cy, inset } of PROVINCE_SHAPES) {
      assert.equal(!!inset, name === 'Galápagos');
      assert.equal(distanceToProvince(d, cx, cy), 0, name);
      for (const [x, y] of [...polygons(d).flat(), [cx, cy]]) {
        assert.ok(x >= 0 && x <= width && y >= 0 && y <= height, name);
        assert.equal(x >= box.x && x <= box.x + box.width &&
          y >= box.y && y <= box.y + box.height, !!inset, name);
      }
    }
  });

  it('descarta coordenadas inválidas, mar abierto y países vecinos', () => {
    for (const [lat, lng] of [[NaN, -79], [0, NaN], [0, 0], [-4, -76], [1, -77], [0, -81], [0, -90]]) {
      assert.equal(projectLatLng(lat, lng), null, [lat, lng].join(','));
    }
  });

  it('ubica cada centro oficial en su provincia con un margen de 6 px', () => {
    const errors: string[] = [];
    for (const center of [...OFFICIAL_MTDH_CENTERS, ...OFFICIAL_ASAMBLEA_CENTERS]) {
      const shape = PROVINCE_SHAPES.find(p => p.name === center.province);
      assert.ok(shape, center.slug);
      const point = projectLatLng(center.latitude, center.longitude);
      const distance = point ? distanceToProvince(shape.d, point.x, point.y) : Infinity;
      if (distance > 6) errors.push(center.slug + ' (' + distance.toFixed(1) + ' px)');
    }
    assert.deepEqual(errors, []);
  });
});
