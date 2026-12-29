import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { MapParts } from '../client/src/mapParts.js';

/** A stand-in for the map (MapLibre's). While its graphics are away it has no parts: touching one throws. */
function fakeMap() {
  const listeners: Record<string, () => void> = {};
  const made: string[] = [];
  let parts = true;
  const touch = (...what: unknown[]) => {
    if (!parts) throw new TypeError('Cannot read properties of null');
    made.push(what.join(' '));
  };
  const map = {
    on: (event: string, cb: () => void) => (listeners[event] = cb),
    getSource: (id: string) => parts && { setData: (d: { features: unknown[] }) => touch(id, d.features.length), setTiles: (u: string[]) => touch(id, u[0]) },
    setLayoutProperty: touch,
    setPaintProperty: touch,
    setLayerZoomRange: touch,
  };
  return {
    parts: new MapParts(map as never),
    /** What was changed since the last look. */
    made: () => made.splice(0),
    lose: () => ((parts = false), listeners.webglcontextlost()),
    /** The graphics are back, and the map has set itself up again as it was. */
    back: () => ((parts = true), listeners['style.load']()),
  };
}
const some = (n: number): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: new Array(n).fill({}) });

test('the map’s parts change right away', () => {
  const { parts, made } = fakeMap();
  parts.setData('me', some(2));
  parts.setTiles('overview', '/tiles?v=1');
  parts.setLayout('pixels', 'visibility', 'none');
  parts.setPaint('pixels', 'fill-color', '#fff');
  parts.setZooms('pixels', 5, 24);
  assert.deepEqual(made(), ['me 2', 'overview /tiles?v=1', 'pixels visibility none', 'pixels fill-color #fff', 'pixels 5 24']);
});

test('while the phone has taken the map’s graphics away, changes wait: the last of each', () => {
  const { parts, made, lose, back } = fakeMap();
  lose();
  parts.setData('me', some(1));
  parts.setLayout('pixels', 'visibility', 'none');
  parts.setData('pixels', some(5));
  parts.setPaint('pixels', 'fill-color', '#fff');
  parts.setLayout('pixels', 'visibility', 'visible');
  parts.setData('me', some(3));
  assert.deepEqual(made(), []);
  back();
  assert.deepEqual(made(), ['pixels 5', 'pixels fill-color #fff', 'pixels visibility visible', 'me 3']);
  // From then on, right away again, and nothing twice.
  parts.setData('me', some(4));
  back();
  assert.deepEqual(made(), ['me 4']);
});

test('graphics taken away again before the map was itself again: still nothing is lost', () => {
  const { parts, made, lose, back } = fakeMap();
  lose();
  parts.setData('trail', some(1));
  lose();
  parts.setData('grid', some(2));
  back();
  assert.deepEqual(made(), ['trail 1', 'grid 2']);
});

test('nothing in the app changes the map’s parts any other way', () => {
  const dir = new URL('../client/src/', import.meta.url);
  for (const file of readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && f !== 'mapParts.ts')) {
    const found = readFileSync(new URL(file, dir), 'utf8').match(/\.(getSource|setLayoutProperty|setPaintProperty|setLayerZoomRange|setFilter|moveLayer|removeLayer|removeSource)\(.*/);
    assert.equal(found, null, `${file}: ${found?.[0]} (see mapParts.ts)`);
  }
});
