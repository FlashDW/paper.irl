import type { GeoJSONSource, Map as MLMap, RasterTileSource } from 'maplibre-gl';

/**
 * The map's sources, layers and pictures, safe to change at any time. iOS may take an app's graphics
 * away while it is in the background, and until they are back and the map has set itself up again (as
 * it was), it has no parts to change. What changes meanwhile (you moved, others drew) waits here, the
 * last of each, and is put on the map as soon as it can take it.
 */
export class MapParts {
  private there = true;
  private waiting = new Map<string, () => void>();

  constructor(private map: MLMap) {
    map.on('webglcontextlost', () => {
      this.there = false;
    });
    map.on('style.load', () => {
      this.there = true;
      const changes = [...this.waiting.values()];
      this.waiting.clear();
      for (const make of changes) make();
    });
  }

  /** Makes a change: now, or once the map can take it (unless a newer one of the same name comes first). */
  change(name: string, make: () => void) {
    if (this.there) return make();
    this.waiting.delete(name); // (so they are made in the order of the newest ones)
    this.waiting.set(name, make);
  }

  /** What a source has to show. */
  setData(source: string, data: GeoJSON.FeatureCollection) {
    this.change(source, () => (this.map.getSource(source) as GeoJSONSource).setData(data));
  }

  /** Where a source's tiles come from (new ones are loaded). */
  setTiles(source: string, url: string) {
    this.change(source, () => (this.map.getSource(source) as RasterTileSource).setTiles([url]));
  }

  setLayout(...[layer, name, value]: Parameters<MLMap['setLayoutProperty']>) {
    this.change(`${layer} ${name}`, () => this.map.setLayoutProperty(layer, name, value));
  }

  setPaint(...[layer, name, value]: Parameters<MLMap['setPaintProperty']>) {
    this.change(`${layer} ${name}`, () => this.map.setPaintProperty(layer, name, value));
  }

  /** The zooms a layer shows at. */
  setZooms(layer: string, from: number, to: number) {
    this.change(`${layer} zooms`, () => this.map.setLayerZoomRange(layer, from, to));
  }
}
