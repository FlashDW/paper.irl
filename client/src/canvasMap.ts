/**
 * Imperative MapLibre wrapper that renders the Paper.irl map:
 *   basemap → white "wash" → overview raster tiles (zoomed out) → live vector pixels (zoomed in)
 *   → grid lines → area borders → you (your position, and the square your trail covers).
 *   (Area fills, for the open leaderboard, sit under the overview so pixels stay true to color.)
 */
import {
  AttributionControl,
  setWorkerUrl,
  LngLat,
  Map as MLMap,
  type ExpressionSpecification,
  type MapSourceDataEvent,
  type StyleSpecification,
} from 'maplibre-gl';
import { CHUNK_SIZE, MAX_LAT, cellRing, cellSizeMeters, chunkKey, gridToLngLat, haversine, lineCells, lngLatToCell, lngLatToGrid, type Cell } from '../../shared/grid';
import { TEAM_CODE, teamOfCode, type ChunkRuns, type EditTuple, type FillEvent, type ServerConfig, type Team } from '../../shared/protocol';
import { FILL_SETTLE_MS, type ReplayFill, type ReplayPlan } from '../../shared/replay';
import { CHUNK_PIXELS, applyRuns as writeRuns, chunkRects, clearRuns } from '../../shared/runs';
import { api } from './api';
import { lang, t } from './lang';
import { buttonAt, settlePage } from './pageFix';
import { Glide, growing, outerCorners, outline, settleIn, type Corners, type Spot } from './glide';
import { FX_FADE, FX_HOLD, FillFx, type FxRegion, type ReplayFx } from './fillFx';
import { TINY, lookedLike, loopBox, planScenes, type CellBox } from './loops';
// MapLibre 6 ships its worker as a separate ES module; let Vite bundle it.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { MapParts } from './mapParts';
import { headingBeam } from './mapPictures';
import { SERVER } from './native';
import { startupMark } from './startupLog';
import { colorBlind, teamHex, teamOfColor } from './teamColors';
import { addMarks, areaMarks, marksMinZoom, pixelMarks, recolored, teamFill, withoutLoops } from './teamMarks';
import { num } from './text';

setWorkerUrl(workerUrl);

/** A live update to a chunk's team codes: pixels drawn, and any no longer drawn. */
const writeUpdate = (teams: Uint8Array, u: ChunkRuns) => writeRuns(teams, u.runs) && (!u.cleared || clearRuns(teams, u.cleared));

/** The heat map shows where people draw while pixels are too small to see, fading out by this zoom. */
const HEAT_MAX_ZOOM = 11;
/** Below this map zoom the map is drawn from server-rendered overview tiles only. */
export const LIVE_MIN_ZOOM = 13.5;
const GRID_MIN_ZOOM = 16.5;
/** Your trail's square is outlined from this zoom on (MapLibre world = 512·2^z px; a level-21 cell is 2^(z-12) px). */
const BRUSH_MIN_ZOOM = 15.5;
/** The zoom the map shows you at (a city block or two across). */
const HOME_ZOOM = 17.5;
/** As far out as the map goes: a globe about 115 px across. */
const MIN_ZOOM = -0.5;
/** How wide the map's camera sees, up and down, in degrees (MapLibre's own). */
const MAP_FOV = 36.87;
/** From here in, the globe has flattened into the flat map (MapLibre's 'globe' projection). */
const FLAT_ZOOM = 12;
/** The trail highlight shows from this zoom on. */
const TRAIL_MIN_ZOOM = 11;
/** The trail highlight's width (CSS pixels) by zoom: about a quarter of a pixel's width, within limits. */
const trailWidth = (extra: number): ExpressionSpecification => [
  'interpolate', ['exponential', 1.6], ['zoom'],
  TRAIL_MIN_ZOOM, 1.4 + extra, 14, 2.4 + extra, 16, 4 + extra, 18, 7 + extra, 21, 14 + extra,
];
const MAX_LIVE_CHUNKS = 64;
/** While flying in from far away, the live pixels (loaded up front) are drawn from this zoom on. */
const FLY_PIXELS_MIN_ZOOM = 12; // a cell is one screen pixel here

const DEFAULT_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const BLANK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#eceae6' } }],
};

type FC = GeoJSON.FeatureCollection;
const fc = (features: GeoJSON.Feature[] = []): FC => ({ type: 'FeatureCollection', features });

export interface CanvasMapEvents {
  /** A click or tap on the map (not on an area of the open leaderboard). */
  onCellClick: (cell: Cell, zoom: number) => void;
  onZoom: (zoom: number) => void;
  onVisibleChunks: (keys: string[]) => void;
  /** A click or tap on an area drawn for the open leaderboard. */
  onAreaClick?: (id: string) => void;
  /** The map stopped moving (for loading what the new view needs). */
  onMoveEnd?: () => void;
  /** The player moved the map themselves (so it should stop following them). */
  onUserMove?: () => void;
  /** The pixels in view started loading (true), or are all there or couldn't be loaded (false). */
  onLoading?: (loading: boolean) => void;
}

/** Properties of an area drawn on the map (see setAreas). */
export interface AreaProps {
  id: string;
  name: string;
  /** The team holding the most pixels there, whose color fills it ('' for none, or a tie). */
  t: Team | '';
  /** Your own area / the one whose leaderboard is showing. */
  mine: boolean;
  selected: boolean;
  /** Bounding-box size, so a click picks the smallest area under it. */
  size: number;
}

/** Where you are, as shown on the map. */
export interface MePosition {
  lat: number;
  lng: number;
  /** Metres (0: exact, e.g. a simulated location). */
  accuracy: number;
  team: Team;
  drawing: boolean;
  /** Which way you are facing (the compass), in degrees clockwise from north (null: not known). */
  heading: number | null;
}

async function loadStyle(): Promise<StyleSpecification> {
  const url = (import.meta.env.VITE_MAP_STYLE as string | undefined) ?? DEFAULT_STYLE;
  if (url === 'blank') return BLANK_STYLE;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as StyleSpecification;
  } catch {
    console.warn('[Paper.irl] basemap style unavailable, using blank map');
    return BLANK_STYLE;
  }
}

/** What a label of the map says. The style has its names in English; this is them in the language shown, where the map knows them. */
const inLanguage = (label: ExpressionSpecification): ExpressionSpecification =>
  lang() === 'en' ? label : ['case', ['has', `name:${lang()}`], ['get', `name:${lang()}`], label];

/** A circle of `meters` around a point, as a polygon (for the accuracy of your position). */
function circle(lng: number, lat: number, meters: number, steps = 40): GeoJSON.Polygon {
  const ring: [number, number][] = [];
  const dLat = meters / 111_320;
  const dLng = dLat / Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

/** A chunk on the map: each pixel's team code (0: not drawn), row by row. */
interface ChunkState {
  teams: Uint8Array;
  /** While it loads: the live updates that came meanwhile, applied again on top of what loads. */
  pending: ChunkRuns[] | null;
  /** It loads again (see reload), and shows what it did until it has. */
  again?: boolean;
  /** Its drawn pixels as a few rectangles (see chunkRects), until it changes. */
  features: GeoJSON.Feature[] | null;
  /**
   * While a loop floods in: what its pixels show meanwhile (code + 1; 0: as they are), so they
   * appear as the flood reaches them rather than all at once. `heldCount` of them are set.
   */
  held?: Uint8Array | null;
  heldCount?: number;
}

/** Whether it has pixels to show: loaded, or loading again. */
const isLoaded = (state: ChunkState | undefined): state is ChunkState => !!state && (!state.pending || !!state.again);

/** Map sources a flood can wait on to be drawn (see afterDrawn). */
type DrawnSource = 'pixels' | 'replay' | 'overview';

/** A loop flooding in on the map (see fill), or about to. */
interface LiveFill {
  ev: FillEvent;
  code: number;
  /** What its pixels showed before (their team codes), as far as the server told. */
  looked: (x: number, y: number) => number;
  /** It was filled in earlier: the map has its pixels as they are since. */
  missed: boolean;
  /** To be shown whole (see showLoops): until it has flooded in, the overview tiles are without it. */
  shown: boolean;
  /** Its turn hasn't come yet. */
  waiting: boolean;
  /** Big loops: its last pixels have been filled in ('fillDone'). */
  done: boolean;
  /** The flood has reached everywhere. */
  flooded: boolean;
  /** Some of its pixels are in loaded chunks (else the map shows it from overview tiles). */
  held: boolean;
  /** Zoomed out: overview tiles with all of it have been drawn. */
  tilesDrawn: boolean;
  /** Lets the flood fade (the map shows the pixels underneath now). */
  settle: () => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Loops being shown whole, one part of the map after another (see showLoops). */
interface Show extends ShowOptions {
  /** Those whose turn hasn't come yet: first the ones you missed, in the order they were closed. */
  waiting: LiveFill[];
  /** How many of them you missed, those shown already too. */
  missed: number;
  /** It has ended, or something else has the map now. */
  over: boolean;
  /** Where the map was before, or is to be after. */
  back?: { center: [number, number]; zoom: number };
}
export interface ShowOptions {
  /** The part of the screen that's free for it: how much of each side isn't. */
  room: () => Pad;
  /** Where the map goes after it: where you are, if it was following you (null: where it was). */
  home: () => [number, number] | null;
  /** This loop starts flooding in (or isn't shown on its own after all). */
  onFill: (loop: FillEvent, missed: boolean) => void;
}
/** Zooming out to a loop, flying to one elsewhere, and going back (ms). */
const SHOW_ZOOM_MS = 900;
const SHOW_FLY_MS = 1500;
const SHOW_BACK_MS = 1200;
/** Several in one view start this long after each other, all of them within SHOW_SPREAD_MS. */
const SHOW_NEXT_MS = 450;
const SHOW_SPREAD_MS = 2400;
/** The view stays this long once they have flooded in. */
const SHOW_HOLD_MS = 1200;
/** The longest it waits for the map to load what's in view. */
const SHOW_LOAD_MS = 1500;
/** The map goes this close at most to a loop you missed: closer than where it follows you, so a small one is big too. */
const MISSED_ZOOM = 18.5;
/** With more of those than this, the map goes from one to the next quicker, up to twice as quick. */
const MISSED_UNHURRIED = 8;

const pause = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));

/** Big loops' pixels keep showing filled in at most this long while the server fills them in. */
const BIG_FILL_WAIT_MS = 60_000;
/**
 * The longest a flood stays waiting for the map to show its pixels underneath: drawn from loaded
 * pixels; zoomed out, from overview tiles (refreshed a few seconds after a change); big loops there.
 */
const FX_WAIT_PIXELS = 2500;
const FX_WAIT_TILES = 6000;
const FX_WAIT_BIG_TILES = 20_000;

/** What a time-lapse takes the place of. */
const LIVE_LAYERS = ['pixels', 'fresh', 'overview', 'heat', 'trail', 'trail-edge', 'tip', 'tip-edge'];
/** Its own (and its marks: see showMarks). */
const REPLAY_LAYERS = ['replay-edge', 'replay'];
/** Its squares have an edge that makes them bigger, less and less up to this zoom. */
const REPLAY_EDGE_MAX_ZOOM = 12;

/** A pixel you draw grows in for this long (ms). */
const GROW_MS = 260;
/** Your dot doesn't glide further than this between two locations (m): it's there at once. */
const GLIDE_MOST_M = 500;
/** Between the locations that count, your dot follows ones at least this good (m)... */
const WANDER_ACCURACY = 15;
/** ...and only once they are this far from where it is (m), so it's still while you are. */
const WANDER_LEAST_M = 1;
/** From this zoom on, outer corners of the pixels are seen to be round (see tuneOverview). */
const ROUND_MIN_ZOOM = 14.5;

/** A pixel you have just drawn, on its way to be shown (see expect and grow). */
interface FreshPixel extends Cell {
  code: number;
  /** The step to it from the pixel before. */
  dx: number;
  dy: number;
  /** When your dot gets to it, and when it began to grow (performance.now; null: not yet). */
  due: number;
  start: number | null;
  /** Grown: until the map has drawn it with its other pixels. */
  over: boolean;
}

/** A chunk's pixels as shown: with the held ones' looks (see ChunkState.held). */
function shown(teams: Uint8Array, held: Uint8Array) {
  const out = teams.slice();
  for (let i = 0; i < held.length; i++) if (held[i]) out[i] = held[i] - 1;
  return out;
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class CanvasMap {
  map!: MLMap;
  /** The map's sources and layers: changed only through this once they are made. */
  private parts!: MapParts;
  private level: number;
  private chunks = new Map<string, ChunkState>();
  /** Those being loaded again, as they were (see reload). */
  private older = new Map<string, ChunkState>();
  private loading = new Map<string, AbortController>();
  /** Zoomed out: the view moved, and its overview tiles aren't all there yet. */
  private overviewDue = false;
  /** What was last told to onLoading. */
  private toldLoading: boolean | null = null;
  private visible: string[] = [];
  private renderQueued = false;
  private me: MePosition | null = null;
  private trail: number[][] | null = null;
  private overviewVersion = Date.now();
  private pendingOverview = false;
  /** Pixels came off the map (a deleted account's): the overview tiles beneath still show them. */
  private clearedUnder = false;
  private credit: AttributionControl | null = null;
  private ready = false;
  private destroyed = false;
  private fx: FillFx | null = null;
  /** The map's labels with names in them (by layer), as its style has them. */
  private labels = new Map<string, ExpressionSpecification>();
  /** Those of its layers that have a dot for each town, seen from far out. */
  private townDots: string[] = [];
  private liveFills = new Map<number, LiveFill>();

  constructor(
    private container: HTMLElement,
    /** Where the map's credit goes: among the buttons, so none of them covers it. */
    private creditTo: HTMLElement | null,
    private cfg: ServerConfig,
    private ev: CanvasMapEvents,
  ) {
    this.level = cfg.gridLevel;
  }

  /** The map has come to rest somewhere else (or, sliding along with you, has got on a bit). */
  private viewChanged() {
    this.viewAt = performance.now();
    this.updateViewport();
    this.ev.onMoveEnd?.();
  }
  private viewAt = 0;

  /** Loads the pixels in view again (after a reconnect). What was there shows until they have loaded. */
  reload() {
    this.fresh = [];
    this.expected.clear();
    for (const [id, f] of this.liveFills) {
      // (Your own go on filling in, or are still to: what loads now is held back for them. A phone that
      // was locked often connects anew just as they are shown.)
      if (f.waiting || (f.ev.mine && !f.flooded)) continue;
      clearTimeout(f.timer);
      this.liveFills.delete(id);
    }
    this.fx?.clear(true);
    for (const c of this.loading.values()) c.abort();
    this.loading.clear();
    this.older = this.chunks;
    this.chunks = new Map();
    this.heatArea = null;
    this.visible = [];
    if (!this.ready) return;
    this.bumpOverview();
    this.parts.setTiles('overview', this.tileUrl());
    this.updateViewport();
    this.older.clear();
  }

  /** Who made the map (it has to be credited): the map's own control, but in a place of ours. */
  private addCredit() {
    this.credit = new AttributionControl({ compact: true });
    (this.creditTo ?? this.container).append(this.credit.onAdd(this.map));
  }
  /** Closes it, to its small (i). (It does so by itself when you drag the map.) */
  closeCredit() {
    const open = (this.creditTo ?? this.container).querySelector('.maplibregl-compact-show .maplibregl-ctrl-attrib-button');
    if (open instanceof HTMLElement) open.click();
  }

  /**
   * Puts the map on the page. With `whole`, it opens on the whole globe, turned toward a place, in the
   * part of the screen that is free (`padding`: how much of each side isn't).
   */
  async init(whole?: { toward: [number, number]; padding: Pad }) {
    this.tellLoading();
    const style = await loadStyle();
    startupMark(style === BLANK_STYLE ? 'map style not reached (blank map)' : 'map style loaded');
    if (this.destroyed) return;
    for (const l of style.layers) {
      if (l.type === 'symbol' && l['source-layer'] === 'place' && l.layout?.['icon-image']) this.townDots.push(l.id);
      const label = l.type === 'symbol' && l.layout?.['text-field'];
      if (!label || !JSON.stringify(label).includes('name')) continue;
      this.labels.set(l.id, label as ExpressionSpecification);
      l.layout!['text-field'] = inLanguage(label as ExpressionSpecification);
    }
    this.map = new MLMap({
      container: this.container,
      // A globe zoomed out, flattening into the usual flat map by zoom 12 (MapLibre's 'globe'),
      // in space (the .map background).
      style: { ...style, projection: { type: 'globe' } },
      transformConstrain: (lngLat, zoom) => this.constrain(lngLat, zoom),
      center: whole?.toward ?? [10, 30],
      zoom: whole ? this.globeZoom(whole.padding, whole.toward[1]) : 1.6,
      minZoom: MIN_ZOOM,
      maxZoom: this.level - 1.5, // one pixel ≈ 180 screen px at max zoom
      attributionControl: false, // see addCredit
      locale: { 'Map.Title': t('Map'), 'AttributionControl.ToggleAttribution': t('Who made the map') },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: 0,
      renderWorldCopies: false, // one world: keeps chunk maths simple at the antimeridian
    });
    this.parts = new MapParts(this.map);
    if (whole) this.map.setPadding(whole.padding);
    this.addCredit();
    this.map.touchZoomRotate.disableRotation();
    this.map.keyboard.disableRotation();
    await new Promise<void>((res) => this.map.once('load', () => res()));
    startupMark('map loaded');
    this.map.once('idle', () => startupMark('map drawn'));
    if (this.destroyed) return;
    this.addLayers();
    this.fx = new FillFx(this.map, this.level);
    this.fx.onTop = (g) => this.clearDot(g);
    this.ready = true;
    this.showMarks();
    this.map.on('moveend', () => !this.sliding && this.viewChanged());
    // Keep the heat map's detail in step while zooming or flying (it only refetches when the block
    // size changes or the view leaves the area it already has).
    let heatTimer: ReturnType<typeof setTimeout> | null = null;
    this.map.on('move', () => {
      this.tuneOverview();
      heatTimer ??= setTimeout(() => {
        heatTimer = null;
        if (!this.destroyed) this.updateHeat();
      }, 400);
    });
    this.map.on('zoom', () => this.ev.onZoom(this.map.getZoom()));
    this.map.on('render', () => {
      // (Tiles that couldn't be loaded count as loaded here.)
      if (!this.overviewDue || !this.map.isSourceLoaded('overview')) return;
      this.overviewDue = false;
      this.tellLoading();
    });
    // Dragging the map (not zooming it) stops it following you.
    this.map.on('dragstart', () => {
      this.camera = null;
      this.ev.onUserMove?.();
    });
    const touches = (e: TouchEvent) => (this.touched = e.touches.length > 0);
    for (const type of ['touchstart', 'touchend', 'touchcancel'] as const) this.container.addEventListener(type, touches, { passive: true, signal: this.gone.signal });
    // Moving the map yourself on the world tab: leaving it then keeps your view (see leaveWorld).
    this.map.on('movestart', (e) => {
      if (!e.originalEvent) return;
      this.beforeWorld = null;
      this.leaveShow();
    });
    this.map.on('click', (e) => {
      // A tap meant for one of the game's buttons that reached the map instead (the page had
      // shifted on the phone; see pageFix.ts): press the button, and put the page back.
      const tap = e.originalEvent;
      const meant = tap && 'clientX' in tap ? buttonAt(tap.clientX, tap.clientY) : null;
      if (meant) {
        console.warn('[Paper.irl] a tap meant for a button reached the map; putting the page back in place');
        settlePage();
        if (meant.tagName === 'INPUT') meant.focus();
        else meant.click();
        return;
      }
      const area = this.areaAt(e.point);
      if (area && this.ev.onAreaClick) return this.ev.onAreaClick(area);
      this.ev.onCellClick(lngLatToCell(e.lngLat.lng, e.lngLat.lat, this.level), this.map.getZoom());
    });
    this.map.on('mousemove', (e) => {
      this.map.getCanvas().style.cursor = this.hasAreas && this.areaAt(e.point) ? 'pointer' : '';
    });
    this.updateViewport();
    this.ev.onZoom(this.map.getZoom());
    this.setMe(this.me);
    this.setTrail(this.trail);
    if (this.pendingUnpad) this.unpad();
    if (this.pendingFly) this.flyTo(...this.pendingFly);
    this.pendingFly = null;
  }

  /**
   * Where the map may look. MapLibre's own rule, with one world and no copies of it, would keep
   * the globe turned to longitude 0 while the flat world is narrower than the screen: instead the
   * globe turns freely, and once flat the world never leaves a gap at its edges.
   */
  private constrain(lngLat: LngLat, zoom: number): { center: LngLat; zoom: number } {
    const max = this.map?.getMaxZoom() ?? this.level - 1.5;
    zoom = Math.max(MIN_ZOOM, Math.min(max, zoom));
    if (zoom < FLAT_ZOOM) {
      const lng = ((((lngLat.lng + 180) % 360) + 360) % 360) - 180;
      return { center: new LngLat(lng, Math.max(-MAX_LAT, Math.min(MAX_LAT, lngLat.lat))), zoom };
    }
    const { w, h } = this.screen();
    const size = 512 * 2 ** zoom;
    let [x, y] = toWorldPx(lngLat.lng, lngLat.lat, size);
    // The center is drawn mid-way between the map's padding (see fitArea), not mid screen.
    const pad = this.padding();
    const cx = pad.left + (w - pad.left - pad.right) / 2;
    const cy = pad.top + (h - pad.top - pad.bottom) / 2;
    const keep = (v: number, before: number, after: number) => Math.max(before, Math.min(size - after, v));
    x = keep(x, cx, w - cx);
    y = keep(y, cy, h - cy);
    return { center: new LngLat(...fromWorldPx(x, y, size)), zoom };
  }

  /** The map's padding (see fitArea), every side a number. */
  private padding(): Pad {
    const p = this.map?.getPadding();
    return { top: p?.top ?? 0, bottom: p?.bottom ?? 0, left: p?.left ?? 0, right: p?.right ?? 0 };
  }

  private screen() {
    return { w: this.container.clientWidth || 512, h: this.container.clientHeight || 512 };
  }

  /** Whether the dark space around the globe is at the top of the screen, behind the phone's clock. */
  spaceOnTop(): boolean {
    if (!this.ready) return true;
    if (this.map.getZoom() >= FLAT_ZOOM) return false;
    // (A point off the globe comes back as the nearest one on it.)
    const x = this.screen().w / 2;
    const y = 24;
    const back = this.map.project(this.map.unproject([x, y]));
    return Math.hypot(back.x - x, back.y - y) > 2;
  }

  /** The part of the screen the leaderboard panel and the bars leave free. */
  private panelPadding() {
    // (A phone's top bar starts below its clock and camera. The panel's height: `.sheet` in styles.css.)
    const bar = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 64;
    return window.innerWidth <= 720
      ? { top: Math.round(bar) + 14, bottom: Math.round(Math.max(window.innerHeight * 0.56, 350)) + 22, left: 24, right: 24 }
      : { top: 90, bottom: 150, left: 60, right: 400 };
  }

  private addLayers() {
    const m = this.map;
    const world = cellRing(0, 0, this.level, 2 ** this.level, 2 ** this.level);
    m.addSource('wash', { type: 'geojson', data: fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world] } }]) });
    m.addLayer({
      id: 'wash',
      type: 'fill',
      source: 'wash',
      paint: {
        'fill-color': '#ffffff',
        'fill-antialias': false,
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0.05, 12, 0.3, 16, 0.45, 19, 0.5],
      },
    });
    // The whole world in the color of the team winning it (the world leaderboard: setWorldTint).
    m.addSource('world-tint', { type: 'geojson', data: fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world] } }]) });
    m.addLayer({
      id: 'world-tint',
      type: 'fill',
      source: 'world-tint',
      paint: {
        'fill-color': '#ffffff',
        'fill-opacity': 0,
        'fill-opacity-transition': { duration: 700, delay: 0 },
        'fill-color-transition': { duration: 700, delay: 0 },
        'fill-antialias': false,
      },
    });
    // Under the overview tiles: where the pixels are big enough to see, they draw over the glow.
    m.addSource('heat', { type: 'geojson', data: fc() });
    m.addLayer({
      id: 'heat',
      type: 'heatmap',
      source: 'heat',
      maxzoom: HEAT_MAX_ZOOM,
      paint: {
        // n = drawn pixels in the block (blocks are ~10 screen px, so they hold more when zoomed
        // out). Weighted by log n: a lone pixel is a soft yellow glow, a few dozen go orange-red,
        // only hundreds go purple.
        'heatmap-weight': ['interpolate', ['linear'], ['ln', ['get', 'n']], 0, 0.3, Math.log(1000), 1.35],
        // Wide and strong on the globe, where a whole city is a few screen pixels, so play shows from
        // across the world; faded out by HEAT_MAX_ZOOM, where the pixels themselves show.
        'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 1.7, 6, 1.4, 9, 1.3],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 22, 4, 30, 9, 28, HEAT_MAX_ZOOM, 32],
        'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 0.9, HEAT_MAX_ZOOM, 0],
        'heatmap-color': [
          'interpolate', ['linear'], ['heatmap-density'],
          0, 'rgba(255, 214, 53, 0)',
          0.12, 'rgba(255, 214, 53, 0.55)',
          0.35, 'rgba(255, 143, 0, 0.75)',
          0.65, 'rgba(229, 57, 53, 0.85)',
          1, 'rgba(142, 36, 170, 0.85)',
        ],
      },
    });
    // Areas of the open leaderboard, filled with the color of the team holding the most there.
    m.addSource('areas', { type: 'geojson', data: fc() });
    m.addLayer({
      id: 'areas-fill',
      type: 'fill',
      source: 'areas',
      layout: { 'fill-sort-key': ['-', 0, ['get', 'size']] }, // smaller areas on top of bigger ones
      paint: {
        'fill-color': ['case', ['!=', ['get', 't'], ''], teamFill(), '#111111'],
        'fill-opacity': ['case', ['!=', ['get', 't'], ''], ['case', ['get', 'selected'], 0.42, 0.26], ['get', 'selected'], 0.06, 0.01],
        'fill-antialias': false,
      },
    });
    m.addLayer({
      id: 'areas-marks',
      type: 'fill',
      source: 'areas',
      filter: ['!=', ['get', 't'], ''],
      layout: { visibility: 'none' }, // (see setColors)
      paint: { 'fill-pattern': areaMarks, 'fill-opacity': ['case', ['get', 'selected'], 0.8, 0.55], 'fill-antialias': false },
    });
    m.addSource('overview', {
      type: 'raster',
      tiles: [this.tileUrl()],
      tileSize: 256,
      minzoom: 0,
      maxzoom: this.cfg.overviewMaxZoom,
    });
    m.addLayer({
      id: 'overview',
      type: 'raster',
      source: 'overview',
      paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0, 'raster-opacity-transition': { duration: 150, delay: 0 } },
    });
    m.addSource('pixels', { type: 'geojson', data: fc(), buffer: 0, tolerance: 0 });
    m.addLayer({
      id: 'pixels',
      type: 'fill',
      source: 'pixels',
      minzoom: LIVE_MIN_ZOOM,
      paint: { 'fill-color': teamFill(), 'fill-antialias': false },
    });
    // The pixels you are drawing, growing in as you get to them (see grow).
    m.addSource('fresh', { type: 'geojson', data: fc(), tolerance: 0 });
    m.addLayer({
      id: 'fresh',
      type: 'fill',
      source: 'fresh',
      minzoom: LIVE_MIN_ZOOM,
      paint: { 'fill-color': teamFill(), 'fill-antialias': false },
    });
    const marks = { minzoom: marksMinZoom(this.level), layout: { visibility: 'none' }, paint: { 'fill-pattern': pixelMarks(this.level), 'fill-antialias': false } } as const;
    m.addLayer({ id: 'pixels-marks', type: 'fill', source: 'pixels', ...marks });
    m.addLayer({ id: 'fresh-marks', type: 'fill', source: 'fresh', ...marks });
    m.addSource('grid', { type: 'geojson', data: fc() });
    m.addLayer({
      id: 'grid',
      type: 'line',
      source: 'grid',
      minzoom: GRID_MIN_ZOOM,
      paint: {
        'line-color': '#000000',
        'line-opacity': ['interpolate', ['linear'], ['zoom'], GRID_MIN_ZOOM, 0, 18, 0.07, 20, 0.1],
        'line-width': 1,
      },
    });
    // Their borders: the area whose leaderboard is showing stands out.
    m.addLayer({
      id: 'areas-line',
      type: 'line',
      source: 'areas',
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': '#111111',
        'line-opacity': ['case', ['get', 'selected'], 0.85, ['get', 'mine'], 0.55, 0.32],
        'line-width': ['case', ['get', 'selected'], 2.5, ['get', 'mine'], 1.8, 1],
      },
    });
    m.addSource('replay', { type: 'geojson', data: fc(), buffer: 4, tolerance: 0 });
    // Far out its squares are a screen pixel or two (see replayView): this makes them just big enough to see.
    m.addLayer({
      id: 'replay-edge',
      type: 'line',
      source: 'replay',
      maxzoom: REPLAY_EDGE_MAX_ZOOM,
      layout: { visibility: 'none' },
      paint: { 'line-color': teamFill(), 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.5, REPLAY_EDGE_MAX_ZOOM, 0] },
    });
    m.addLayer({
      id: 'replay',
      type: 'fill',
      source: 'replay',
      layout: { visibility: 'none' },
      paint: { 'fill-color': teamFill(), 'fill-antialias': false },
    });
    m.addLayer({ id: 'replay-marks', type: 'fill', source: 'replay', ...marks });
    // This trip's trail since the last loop closed, through the middle of its pixels: a white line
    // with a dark edge, so the loop you are making shows on your team's own color too.
    // Its end is apart ('tip'), as that moves on with you.
    const line = { type: 'line', minzoom: TRAIL_MIN_ZOOM, layout: { 'line-join': 'round', 'line-cap': 'round' } } as const;
    const [trailEdge, trailLine] = [
      { 'line-color': '#111111', 'line-opacity': 0.45, 'line-width': trailWidth(2.5) },
      { 'line-color': '#ffffff', 'line-opacity': 0.95, 'line-width': trailWidth(0) },
    ];
    for (const source of ['trail', 'tip']) m.addSource(source, { type: 'geojson', data: fc() });
    m.addLayer({ id: 'trail-edge', source: 'trail', ...line, paint: trailEdge });
    m.addLayer({ id: 'tip-edge', source: 'tip', ...line, paint: trailEdge });
    m.addLayer({ id: 'trail', source: 'trail', ...line, paint: trailLine });
    m.addLayer({ id: 'tip', source: 'tip', ...line, paint: trailLine });
    // You: how precise your location is, the pixel you are on, which way you face, and a dot.
    m.addSource('me', { type: 'geojson', data: fc() });
    if (!m.hasImage('heading')) m.addImage('heading', headingBeam(), { pixelRatio: 2 });
    m.addLayer({
      id: 'me-accuracy',
      type: 'fill',
      source: 'me',
      filter: ['==', ['get', 'k'], 'accuracy'],
      paint: { 'fill-color': teamFill(), 'fill-opacity': 0.12 },
    });
    m.addLayer({
      id: 'me-brush-halo',
      type: 'line',
      source: 'me',
      filter: ['==', ['get', 'k'], 'brush'],
      minzoom: BRUSH_MIN_ZOOM,
      paint: { 'line-color': '#ffffff', 'line-width': 5 },
    });
    m.addLayer({
      id: 'me-brush',
      type: 'line',
      source: 'me',
      filter: ['==', ['get', 'k'], 'brush'],
      minzoom: BRUSH_MIN_ZOOM,
      paint: { 'line-color': '#111111', 'line-width': 2, 'line-dasharray': ['case', ['get', 'drawing'], ['literal', [1, 0]], ['literal', [2, 1.5]]] },
    });
    m.addLayer({
      id: 'me-heading',
      type: 'symbol',
      source: 'me',
      filter: ['==', ['get', 'k'], 'heading'],
      // Only once the globe has flattened into the map (on a tilted globe it looks wrong), fading in.
      minzoom: FLAT_ZOOM,
      paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], FLAT_ZOOM, 0, FLAT_ZOOM + 1, 1] },
      layout: {
        'icon-image': 'heading',
        'icon-rotate': ['get', 'heading'],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    });
    // A dark ring around the dot, so it stands out on your own team's color too.
    m.addLayer({
      id: 'me-dot-halo',
      type: 'circle',
      source: 'me',
      filter: ['==', ['get', 'k'], 'dot'],
      paint: { 'circle-radius': ['case', ['get', 'drawing'], 13.5, 11.5], 'circle-color': '#111111', 'circle-opacity': 0.55, 'circle-blur': 0.15 },
    });
    m.addLayer({
      id: 'me-dot',
      type: 'circle',
      source: 'me',
      filter: ['==', ['get', 'k'], 'dot'],
      paint: {
        'circle-radius': ['case', ['get', 'drawing'], 9, 7],
        'circle-color': teamFill(),
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 3,
      },
    });
  }

  /** The game is shown in another language now: so are the map's names. */
  setLanguage() {
    if (!this.ready) return;
    for (const [layer, label] of this.labels) this.parts.setLayout(layer, 'text-field', inLanguage(label));
  }

  /** The colors or the shapes of the teams changed (color-blind mode was switched on or off). */
  setColors() {
    if (!this.ready) return;
    const parts = this.parts;
    for (const id of ['pixels', 'fresh', 'replay', 'me-accuracy']) parts.setPaint(id, 'fill-color', teamFill());
    parts.setPaint('areas-fill', 'fill-color', ['case', ['!=', ['get', 't'], ''], teamFill(), '#111111']);
    parts.setPaint('replay-edge', 'line-color', teamFill());
    parts.setPaint('me-dot', 'circle-color', teamFill());
    if (this.worldTint) parts.setPaint('world-tint', 'fill-color', teamHex(this.worldTint));
    for (const [f, region] of this.replayRegions) region.color = this.fillHex(f);
    this.showMarks();
    parts.setTiles('overview', this.tileUrl());
  }

  /** In color-blind mode, the teams' shapes show with their pixels: the live ones, or the time-lapse's. */
  private showMarks() {
    if (colorBlind()) this.parts.change('marks', () => addMarks(this.map, this.level));
    const on = (id: string, yes: boolean) => this.parts.setLayout(id, 'visibility', yes && colorBlind() ? 'visible' : 'none');
    on('areas-marks', true);
    on('pixels-marks', !this.replayPlan);
    on('fresh-marks', !this.replayPlan);
    on('replay-marks', !!this.replayPlan);
  }

  private tileUrl() {
    const url = `${SERVER || location.origin}/tiles/{z}/{x}/{y}.png?v=${this.overviewVersion}`;
    const without = [...this.liveFills.values()].filter((f) => f.shown && !f.flooded).map((f) => f.ev);
    if (without.length) return withoutLoops(url, this.level, without);
    return colorBlind() ? recolored(url) : url;
  }

  /** A fresh cache-busting value: never reused, even across server restarts or page loads. */
  private bumpOverview() {
    this.overviewVersion = Math.max(this.overviewVersion + 1, Date.now());
  }

  /** The server tells us when overview tiles changed; reload only while they're on screen. */
  refreshOverview() {
    if (this.ready && this.map.getZoom() < HEAT_MAX_ZOOM) this.updateHeat(true);
    else this.heatArea = null; // reload when zooming back out
    this.pendingOverview = true;
    this.maybeReloadOverview();
  }

  private maybeReloadOverview() {
    if (!this.ready || !this.pendingOverview) return;
    if (this.map.getZoom() >= LIVE_MIN_ZOOM && !this.clearedUnder) return;
    // The new tiles have a loop filled in all the way: not while it is still flooding in.
    for (const f of this.liveFills.values()) if (!f.flooded && !f.shown) return;
    this.newOverview();
  }

  /** Loads the overview tiles again, as they are now. */
  private newOverview() {
    this.pendingOverview = false;
    this.clearedUnder = false;
    this.bumpOverview();
    this.parts.setTiles('overview', this.tileUrl());
    this.drawnSoon('overview');
  }

  // ---------- heat map ----------
  private heatArea: { level: number; x0: number; y0: number; x1: number; y1: number } | null = null;
  private heatCtrl: AbortController | null = null;

  /** Loads pixel counts for the view (plus a screen of margin) at a block size that suits the zoom. */
  private updateHeat(force = false) {
    if (!this.ready) return;
    const z = this.map.getZoom();
    if (z >= HEAT_MAX_ZOOM) return; // invisible up here; refreshed when zooming back out
    // Blocks of roughly 10 screen pixels: a level-k block is 512·2^(z-k) px wide.
    const level = Math.max(4, Math.min(this.level - 3, Math.round(z + 5.5)));
    const max = 2 ** this.level - 1;
    const clamp = (v: number) => Math.max(0, Math.min(max, v));
    const b = this.map.getBounds();
    const nw = lngLatToCell(b.getWest(), b.getNorth(), this.level);
    const se = lngLatToCell(b.getEast(), b.getSouth(), this.level);
    // A globe turned to show the antimeridian: all the way round.
    const lngs = b.getEast() - b.getWest();
    if (lngs >= 360 || lngs < 0 || b.getWest() < -180 || b.getEast() > 180) [nw.x, se.x] = [0, max];
    const a = this.heatArea;
    if (!force && a && a.level === level && clamp(nw.x) >= a.x0 && clamp(nw.y) >= a.y0 && clamp(se.x) <= a.x1 && clamp(se.y) <= a.y1) {
      return;
    }
    const w = se.x - nw.x;
    const h = se.y - nw.y;
    const area = { level, x0: clamp(nw.x - w), y0: clamp(nw.y - h), x1: clamp(se.x + w), y1: clamp(se.y + h) };
    this.heatArea = area;
    this.heatCtrl?.abort();
    const ctrl = new AbortController();
    this.heatCtrl = ctrl;
    api.heat(level, area, ctrl.signal).then(
      ({ cells }) => {
        if (ctrl.signal.aborted || !this.ready) return;
        const features: GeoJSON.Feature[] = [];
        for (let i = 0; i < cells.length; i += 3) {
          features.push({
            type: 'Feature',
            properties: { n: cells[i + 2] },
            // (x, y) is the middle of the block's pixels, so the spot is right at any zoom.
            geometry: { type: 'Point', coordinates: gridToLngLat(cells[i] + 0.5, cells[i + 1] + 0.5, this.level) },
          });
        }
        this.parts.setData('heat', fc(features));
      },
      () => {
        if (this.heatArea === area) this.heatArea = null; // try again on the next move
      },
    );
  }

  // ---------- live pixel chunks ----------
  private updateViewport() {
    if (!this.ready) return;
    const z = this.map.getZoom();
    this.maybeReloadOverview();
    this.updateHeat();
    this.updateGrid(z);
    // (Only after a move: tiles that are refreshed later have the old ones on screen meanwhile.)
    this.overviewDue = z < LIVE_MIN_ZOOM;
    if (this.overviewDue) this.map.triggerRepaint(); // looked at once drawn, when the map knows which tiles it needs
    if (z < LIVE_MIN_ZOOM) {
      this.setVisible(this.flyChunks ?? []);
      return;
    }
    const b = this.map.getBounds();
    const nw = lngLatToCell(b.getWest(), b.getNorth(), this.level);
    const se = lngLatToCell(b.getEast(), b.getSouth(), this.level);
    const keys: string[] = [];
    for (let cy = Math.floor(nw.y / CHUNK_SIZE); cy <= Math.floor(se.y / CHUNK_SIZE); cy++) {
      for (let cx = Math.floor(nw.x / CHUNK_SIZE); cx <= Math.floor(se.x / CHUNK_SIZE); cx++) {
        keys.push(chunkKey(cx, cy));
      }
    }
    this.setVisible(keys.length > MAX_LIVE_CHUNKS ? [] : keys);
  }

  private setVisible(keys: string[]) {
    const wanted = new Set(keys);
    for (const [k, ctrl] of this.loading) {
      if (!wanted.has(k)) {
        ctrl.abort();
        this.loading.delete(k);
        this.chunks.delete(k);
      }
    }
    // Drop chunks that scrolled away: we unsubscribe from them, so they would go stale.
    for (const k of this.chunks.keys()) if (!wanted.has(k)) this.chunks.delete(k);
    this.visible = keys;
    this.ev.onVisibleChunks(keys);
    for (const k of keys) if (!this.chunks.has(k)) this.loadChunk(k);
    this.tellLoading();
    this.queueRender();
  }

  private tellLoading() {
    const loading = !this.ready || this.loading.size > 0 || this.overviewDue;
    if (loading === this.toldLoading || this.destroyed) return;
    this.toldLoading = loading;
    this.ev.onLoading?.(loading);
  }

  private async loadChunk(key: string) {
    const [cx, cy] = key.split(':').map(Number);
    const ctrl = new AbortController();
    this.loading.set(key, ctrl);
    const older = this.older.get(key);
    const state: ChunkState = isLoaded(older) ? { ...older, pending: [], again: true } : { teams: new Uint8Array(CHUNK_PIXELS), pending: [], features: null };
    this.chunks.set(key, state); // live updates arriving meanwhile are kept
    try {
      const { runs } = await api.chunk(cx, cy, ctrl.signal);
      if (this.loading.get(key) !== ctrl) return;
      // What loaded, then the changes since (they come in order, so the newest wins).
      const teams = new Uint8Array(CHUNK_PIXELS);
      writeRuns(teams, runs);
      for (const u of state.pending ?? []) writeUpdate(teams, u);
      state.teams = teams;
      state.pending = null;
      if (state.again) Object.assign(state, { again: false, held: null, heldCount: 0 });
      this.redraw(cx, cy);
      for (const f of this.liveFills.values()) if (!f.flooded && this.hold(f, 'old', state)) f.held = true;
      this.queueRender();
    } catch {
      if (this.loading.get(key) === ctrl) this.chunks.delete(key); // retried on next move
    } finally {
      if (this.loading.get(key) === ctrl) this.loading.delete(key);
      this.tellLoading();
      this.tuneOverview();
    }
  }

  /**
   * Close up, the overview tiles beneath the pixels are only there for what hasn't loaded yet: they have
   * square corners, and what is only now growing in.
   */
  private tuneOverview() {
    if (!this.ready) return;
    const opacity = this.flyingIn || this.covered() ? 0 : 1;
    if (opacity === this.overviewOpacity) return;
    this.overviewOpacity = opacity;
    this.parts.setPaint('overview', 'raster-opacity', opacity);
  }
  private overviewOpacity = 1;
  /** On the way in from far away (see prepareFlyIn). */
  private flyingIn = false;

  /** Whether all pixels in view have loaded, close up. */
  private covered() {
    if (this.map.getZoom() < ROUND_MIN_ZOOM) return false;
    const { x0, y0, x1, y1 } = this.visibleCells();
    for (let cy = Math.floor(y0 / CHUNK_SIZE); cy <= Math.floor(y1 / CHUNK_SIZE); cy++) {
      for (let cx = Math.floor(x0 / CHUNK_SIZE); cx <= Math.floor(x1 / CHUNK_SIZE); cx++) {
        const state = this.chunks.get(chunkKey(cx, cy));
        if (!isLoaded(state)) return false;
      }
    }
    return true;
  }

  private localIndex(x: number, y: number) {
    return (y % CHUNK_SIZE) * CHUNK_SIZE + (x % CHUNK_SIZE);
  }

  private chunkFor(x: number, y: number) {
    return this.chunks.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(y / CHUNK_SIZE)));
  }

  /** A chunk is drawn anew, and those round it: whether a corner is round depends on the pixels next to it. */
  private redraw(cx: number, cy: number) {
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (let x = cx - 1; x <= cx + 1; x++) {
        const state = this.chunks.get(chunkKey(x, y));
        if (state) state.features = null;
      }
    }
  }

  /** Pixels that changed, live from the server (for chunks on screen). */
  applyRuns(update: ChunkRuns) {
    const state = this.chunks.get(chunkKey(update.cx, update.cy));
    if (!state) return;
    const expected = this.expectedIn(update.cx, update.cy, state);
    if (!writeUpdate(state.teams, update)) return;
    state.pending?.push(update);
    for (const e of expected) this.holdFresh(state, e);
    this.redraw(update.cx, update.cy);
    if (update.cleared) this.clearedUnder = true;
    this.queueRender();
  }

  // ---------- loops flooding in ----------
  /**
   * A loop was filled (this comes just before its pixels): flood it in, from where it closed.
   * Its pixels keep their old look until the flood reaches them; a big loop's show filled in
   * meanwhile, while the server fills them in for real ('fillDone').
   */
  fill(ev: FillEvent) {
    if (!this.ready || !this.fx || this.replayPlan || document.hidden || reducedMotion()) return;
    this.flood(this.newFill(ev, false));
  }

  private newFill(ev: FillEvent, missed: boolean): LiveFill {
    return {
      ev,
      code: TEAM_CODE[ev.team],
      looked: lookedLike(ev.before),
      missed,
      shown: false,
      waiting: false,
      done: !ev.big || missed,
      flooded: false,
      held: false,
      tilesDrawn: false,
      settle: () => {},
      timer: 0 as never,
    };
  }

  /** Floods a loop in where it is on the map now: how long that takes (0: it can't be seen from here). */
  private flood(f: LiveFill): number {
    const { ev } = f;
    const fx = this.fx!;
    f.waiting = false;
    f.held = this.hold(f, 'old');
    const played =
      !reducedMotion() &&
      fx.play(
        { spans: ev.spans, step: ev.step, origin: [ev.at[0] + 0.5, ev.at[1] + 0.5], color: teamHex(ev.team) },
        ev.mine && ev.count ? `+${num(ev.count)}` : undefined,
        f.held ? FX_WAIT_PIXELS : f.done ? FX_WAIT_TILES : FX_WAIT_BIG_TILES,
        f.shown,
      );
    if (!played) {
      this.liveFills.delete(ev.id);
      this.hold(f, 'release');
      if (f.shown) this.newOverview();
      return 0;
    }
    f.settle = () => fx.settle(played.handle);
    this.liveFills.set(ev.id, f);
    if (!f.held && f.done && !f.shown) this.waitForTiles(f);
    f.timer = setTimeout(() => {
      f.flooded = true;
      if (f.shown) {
        // The overview tiles have been without it: now they are to have it.
        if (!f.held && f.done) this.waitForTiles(f);
        if (![...this.liveFills.values()].some((o) => o.shown && !o.waiting && !o.flooded)) this.newOverview();
      }
      if (!f.held) {
        // Zoomed out: it fades once overview tiles with all of it are on screen.
        if (f.done && f.tilesDrawn) f.settle();
        if (f.done) this.liveFills.delete(ev.id);
        else f.timer = setTimeout(() => this.endFill(ev.id), BIG_FILL_WAIT_MS);
        this.maybeReloadOverview(); // it waited for this flood
        return;
      }
      // Its pixels show as they really are (a huge loop is only roughly known here: never held),
      // or filled in for now; the flood fades once the map has drawn them.
      // (Nor may the map have heard of one from earlier, with the connection only just coming back.)
      const known = ev.step > 1 || (f.done && (!f.missed || this.knows(f)));
      const changed = known ? this.endFill(ev.id) : this.hold(f, 'filled');
      if (changed) this.afterDrawn('pixels', f.settle);
      else f.settle();
      if (!known) f.timer = setTimeout(() => this.endFill(ev.id), BIG_FILL_WAIT_MS);
      this.maybeReloadOverview();
    }, played.ms);
    return played.ms;
  }

  /** Zoomed out: lets a flood fade once the next overview tiles (made after it) are drawn. */
  private waitForTiles(f: LiveFill) {
    this.afterDrawn('overview', () => {
      f.tilesDrawn = true;
      if (f.flooded) f.settle();
    });
  }

  /**
   * Calls back once a source's latest data is on screen: loaded, then drawn (or after a while, so
   * a busy or hidden map never keeps a flood waiting).
   */
  private afterDrawn(source: DrawnSource, cb: () => void) {
    const list = this.drawWaiters.get(source);
    if (list) list.push(cb);
    else this.drawWaiters.set(source, [cb]);
    if (source === 'pixels') this.queueRender();
  }
  private drawWaiters = new Map<DrawnSource, (() => void)[]>();

  /** After a source's setData: calls back what was waiting for it to be drawn. */
  private drawnSoon(source: DrawnSource) {
    const waiters = this.drawWaiters.get(source);
    if (!waiters?.length) return;
    this.drawWaiters.delete(source);
    const m = this.map;
    let fired = false;
    const fire = () => {
      if (fired) return;
      fired = true;
      m.off('sourcedata', loaded);
      clearTimeout(timer);
      for (const w of waiters) w();
    };
    const loaded = (e: MapSourceDataEvent) => {
      if (e.sourceId !== source || !m.isSourceLoaded(source)) return;
      m.off('sourcedata', loaded);
      m.once('render', fire);
      m.triggerRepaint();
    };
    m.on('sourcedata', loaded);
    const timer = setTimeout(fire, 1500);
  }

  /** A big loop has been filled in all the way. */
  fillDone(id: number) {
    const f = this.liveFills.get(id);
    if (!f) return;
    f.done = true;
    if (f.shown && !f.flooded) return; // (its flood goes on from here)
    if (!f.held) {
      // (Still flooding in: its timer finishes it.)
      if (f.flooded) {
        this.liveFills.delete(id);
        clearTimeout(f.timer);
      }
      this.waitForTiles(f);
    } else if (f.flooded) this.endFill(id);
  }

  /** Whether any loaded pixel of a loop is another than before it filled in. */
  private knows({ ev: { spans, step }, looked }: LiveFill) {
    for (let k = 0; k < spans.length; k += 3) {
      for (let y = spans[k]; y < spans[k] + step; y++) {
        for (let x = spans[k + 1]; x <= spans[k + 2]; x++) {
          const state = this.chunkFor(x, y);
          if (isLoaded(state) && state.teams[this.localIndex(x, y)] !== looked(x, y)) return true;
        }
      }
    }
    return false;
  }

  private endFill(id: number) {
    const f = this.liveFills.get(id);
    if (!f) return false;
    clearTimeout(f.timer);
    this.liveFills.delete(id);
    return this.hold(f, 'release');
  }

  /**
   * Holds a fill's pixels (in loaded chunks) at their old look, shows them filled, or lets go.
   * Whether any loaded pixels were affected.
   */
  private hold(f: LiveFill, how: 'old' | 'filled' | 'release', only?: ChunkState) {
    const { spans, step } = f.ev;
    /** What has just loaded has it filled in already, like all of the map for one from earlier. */
    const late = f.missed || !!only;
    const touched = new Map<ChunkState, [cx: number, cy: number]>();
    for (let k = 0; k < spans.length; k += 3) {
      const x0 = spans[k + 1], x1 = spans[k + 2];
      for (let y = spans[k]; y < spans[k] + step; y++) {
        for (let cx = Math.floor(x0 / CHUNK_SIZE); cx <= Math.floor(x1 / CHUNK_SIZE); cx++) {
          const state = this.chunks.get(chunkKey(cx, Math.floor(y / CHUNK_SIZE)));
          if (!isLoaded(state) || (only && state !== only)) continue; // not loaded (yet)
          if (how === 'release' && !state.held) continue;
          const held = (state.held ??= new Uint8Array(CHUNK_PIXELS));
          let count = state.heldCount ?? 0;
          const row = (y % CHUNK_SIZE) * CHUNK_SIZE;
          const from = Math.max(x0, cx * CHUNK_SIZE) - cx * CHUNK_SIZE;
          const to = Math.min(x1, cx * CHUNK_SIZE + CHUNK_SIZE - 1) - cx * CHUNK_SIZE;
          const x = cx * CHUNK_SIZE - row;
          for (let i = row + from; i <= row + to; i++) {
            if (how === 'release') {
              if (held[i]) count--;
              held[i] = 0;
            } else if (how === 'filled') {
              if (!held[i]) count++;
              held[i] = f.code + 1;
            } else if (!held[i]) {
              held[i] = (late ? f.looked(x + i, y) : state.teams[i]) + 1;
              count++;
            }
          }
          state.heldCount = count;
          touched.set(state, [cx, Math.floor(y / CHUNK_SIZE)]);
        }
      }
    }
    for (const [state, at] of touched) {
      if (!state.heldCount) state.held = null;
      this.redraw(...at);
    }
    if (touched.size) this.queueRender();
    return touched.size > 0;
  }

  // ---------- loops shown whole ----------
  private show: Show | null = null;

  /**
   * Loops you closed while the game was away, about to be shown (see showLoops): until then, the map has
   * them as they were before they filled in.
   */
  expectLoops(loops: FillEvent[]) {
    if (!this.ready || this.replayPlan || document.hidden) return;
    const fills = loops.filter((ev) => ev.spans.length >= 3 && !this.liveFills.has(ev.id)).map((ev) => this.newFill(ev, true));
    if (fills.length) this.putOff(fills);
  }

  /** They show as they were before they filled in, until their turn comes. */
  private putOff(fills: LiveFill[]) {
    for (const f of fills) {
      f.shown = f.waiting = true;
      this.liveFills.set(f.ev.id, f);
      f.held = this.hold(f, 'old');
    }
    this.newOverview();
  }

  /**
   * Loops you closed. Just now: the map zooms out until it's in view as a whole, floods it in, and goes
   * back to where it was, or to you; if it's in view already, it just floods in. While the game was away
   * (`missed`): the map goes to each of them, one after another as they were closed, big or small, and
   * floods it in there. Until its turn, a loop shows as it was before it filled in. Moving the map
   * yourself ends it, and so does anything else that takes the map somewhere. False if the map can't.
   */
  showLoops(loops: FillEvent[], missed: boolean, o: ShowOptions): boolean {
    if (!this.ready || !this.fx || this.replayPlan || document.hidden) return false;
    const fills = loops
      .filter((ev) => ev.spans.length >= 3 && (this.liveFills.get(ev.id)?.waiting ?? true))
      .map((ev) => this.liveFills.get(ev.id) ?? this.newFill(ev, missed));
    if (!this.show && !missed && fills.every(({ ev }) => ev.count < TINY || this.inView(loopBox(ev), o.room()))) {
      const go = (f: LiveFill) => {
        o.onFill(f.ev, missed);
        this.flood(f);
      };
      if (this.drawing()) {
        // (Your dot is about to close it.)
        for (const f of fills) {
          f.waiting = true;
          this.liveFills.set(f.ev.id, f);
          f.held = this.hold(f, 'old');
        }
        void this.drawn().then(() => fills.forEach((f) => f.waiting && this.liveFills.get(f.ev.id) === f && go(f)));
      } else fills.forEach(go);
      return true;
    }
    this.putOff(fills);
    const show = this.show ?? { ...o, waiting: [], missed: 0, over: false };
    show.waiting.push(...fills);
    show.waiting.sort((a, b) => Number(b.missed) - Number(a.missed) || a.ev.id - b.ev.id);
    show.missed += fills.filter((f) => f.missed).length;
    if (!this.show) void this.runShow((this.show = show));
    return true;
  }

  private async runShow(show: Show) {
    const m = this.map;
    // (A flight to you lands first, and so does the map sliding back from under a panel.)
    for (let i = 0; i < (this.flight ? 80 : 40) && (this.flight || (m.isMoving() && !show.home())); i++) await pause(100);
    if (!show.over) await this.drawn(); // (your dot is about to close it)
    if (show.over) return;
    show.back ??= this.view();
    let moved = false;
    while (show.waiting.length) {
      const pad = show.room();
      const missed = show.waiting[0].missed;
      const pace = missed ? Math.min(1, Math.max(0.5, MISSED_UNHURRIED / show.missed)) : 1;
      const zoom = missed ? Math.min(this.level - 2.5, MISSED_ZOOM) : Math.min(this.homeZoom(), Math.max(show.back.zoom, BRUSH_MIN_ZOOM));
      const scene = missed ? this.nextMissed(show) : this.nextScene(show, pad, zoom);
      if (!scene) break;
      const { turn, box } = scene;
      if (missed || !this.inView(box, pad)) {
        moved = true;
        // (Should something have cut it short that wasn't you, like the phone still opening the game: on from there.)
        for (let tries = 0; !show.over && !(await this.showBox(box, pad, zoom, tries < 3 ? pace : 0)) && tries < 3; tries++);
        if (show.over) return this.showRest(show, turn);
      }
      await this.loaded(SHOW_LOAD_MS);
      if (show.over) return this.showRest(show, turn);
      if (reducedMotion()) await pause(SHOW_NEXT_MS); // (it appears all at once: with a moment to see it without)
      let end = 0;
      const gap = Math.min(SHOW_NEXT_MS, SHOW_SPREAD_MS / turn.length);
      for (const [i, f] of turn.entries()) {
        if (i) await pause(gap);
        if (show.over) return this.showRest(show, turn.slice(i));
        end = Math.max(end, performance.now() + this.showFill(show, f));
      }
      await pause(end + SHOW_HOLD_MS * (show.waiting.length ? pace : 1) - performance.now());
      if (show.over) return;
    }
    show.over = true;
    this.show = null;
    if (moved) this.goBack(show);
  }

  /** The first of the loops you missed: each has a view of its own. */
  private nextMissed(show: Show): { turn: LiveFill[]; box: CellBox } {
    const f = show.waiting.shift()!;
    return { turn: [f], box: loopBox(f.ev) };
  }

  /** The next view of loops closed just now, near ones together (null: none of them needs one). */
  private nextScene(show: Show, pad: Pad, zoom: number): { turn: LiveFill[]; box: CellBox } | null {
    const { w, h } = this.screen();
    const room = { w: w - pad.left - pad.right, h: h - pad.top - pad.bottom };
    const [scene, ...rest] = planScenes(show.waiting.map((f) => f.ev), room, 512 * 2 ** (zoom - this.level));
    const now = new Set(scene?.loops);
    const later = new Set(rest.flatMap((s) => s.loops));
    const turn = show.waiting.filter((f) => now.has(f.ev));
    const others = show.waiting.filter((f) => !now.has(f.ev) && !later.has(f.ev));
    show.waiting = show.waiting.filter((f) => later.has(f.ev));
    // (Tiny ones, or more than there's time for: they fill in where they are.)
    for (const f of others) this.showFill(show, f);
    return scene ? { turn, box: scene.box } : null;
  }

  /** A loop of the show floods in: how long that takes. */
  private showFill(show: Show, f: LiveFill) {
    if (!f.waiting) return 0; // (put away: see stopShow)
    show.onFill(f.ev, f.missed);
    return this.flood(f);
  }

  /** The show has ended before these had their turn: they fill in where they are. */
  private showRest(show: Show, fills: LiveFill[]) {
    for (const f of fills) this.showFill(show, f);
  }

  /** From the show back to you, or to where the map was. */
  private goBack({ back, home }: Show) {
    if (!back) return;
    const center = home() ?? back.center;
    if (reducedMotion()) this.map.jumpTo({ center, zoom: back.zoom });
    else this.fly(center, back.zoom, { duration: SHOW_BACK_MS });
  }

  /** The map goes somewhere else: the show ends there. */
  private leaveShow() {
    const show = this.show;
    if (!show) return;
    show.over = true;
    this.show = null;
    this.showRest(show, show.waiting);
    show.waiting = [];
  }

  /** The game goes away, in the middle of a show or before it: what hasn't been shown yet can be shown again (it doesn't get its `onFill`). */
  stopShow() {
    const show = this.show;
    if (show) show.over = true;
    this.show = null;
    const waiting = [...this.liveFills.values()].filter((f) => f.waiting);
    for (const f of waiting) {
      f.waiting = false;
      this.endFill(f.ev.id);
    }
    if (show || waiting.length) this.newOverview();
    const center = show?.home() ?? show?.back?.center;
    if (show?.back && center) this.map.jumpTo({ center, zoom: show.back.zoom });
  }

  /** Whether all of a box of pixels shows in the free part of the screen, big enough to see. */
  private inView(box: CellBox, pad: Pad) {
    if (this.map.getZoom() < 5) return false; // (on the globe, it may be round the back)
    const { w, h } = this.screen();
    const a = this.cellToScreen(box.x0, box.y0), b = this.cellToScreen(box.x1 + 1, box.y1 + 1);
    if (Math.max(b.x - a.x, b.y - a.y) < 40) return false;
    return a.x >= pad.left - 4 && a.y >= pad.top - 4 && b.x <= w - pad.right + 4 && b.y <= h - pad.bottom + 4;
  }

  /**
   * Moves the map to show a box of pixels (`pace`: in this much of the usual time; 0: at once). False if it
   * was stopped on the way (a finger on the map).
   */
  private async showBox(box: CellBox, padding: Pad, maxZoom: number, pace = 1) {
    const m = this.map;
    const [w, n] = this.cellToLngLat(box.x0, box.y0);
    const [e, s] = this.cellToLngLat(box.x1 + 1, box.y1 + 1);
    const to = m.cameraForBounds([[w, s], [e, n]], { padding, maxZoom, bearing: 0 });
    if (!to) return false;
    if (reducedMotion() || !pace) m.jumpTo(to);
    else {
      // Out from where the map is, or over to it, if it's somewhere else.
      const { lng, lat } = m.getCenter();
      const near = lng > w - (e - w) && lng < e + (e - w) && lat > s - (n - s) && lat < n + (n - s);
      if (near) m.easeTo({ ...to, duration: SHOW_ZOOM_MS * pace, essential: true });
      else m.flyTo({ ...to, duration: SHOW_FLY_MS * pace, essential: true });
      await new Promise((res) => m.once('moveend', res));
    }
    return Math.abs(m.getZoom() - (to.zoom ?? 0)) < 0.05;
  }

  /** Takes the map to a box of pixels, to see all of it. False if it was stopped on the way. */
  async showPlace(box: CellBox, room: () => Pad): Promise<boolean> {
    while (!this.ready && !this.destroyed) await pause(100);
    if (this.destroyed) return false;
    this.leaveShow();
    return this.showBox(box, room(), this.homeZoom());
  }

  /** Waits until what's in view has loaded, for so long (ms) at most. */
  private async loaded(most: number) {
    for (const until = performance.now() + most; performance.now() < until; ) {
      await pause(60);
      if (this.destroyed || (!this.loading.size && this.map.isSourceLoaded('overview'))) return;
    }
  }

  /** The team holding a cell, if anyone has drawn it (and it is loaded). */
  getPixel(x: number, y: number): { team: Team } | undefined {
    const code = this.chunkFor(x, y)?.teams[this.localIndex(x, y)];
    const team = code ? teamOfCode(code) : undefined;
    return team ? { team } : undefined;
  }

  /** A chunk's pixels as GeoJSON: one rectangle per stretch of alike pixels, not one square each. */
  private chunkFeatures(key: string, teams: Uint8Array): GeoJSON.Feature[] {
    return this.pixelFeatures(key, teams, this.level, (x, y) => this.shownAt(x, y));
  }

  /**
   * The same for a chunk of any grid. The outer corners of what is drawn are round; `beside` says what a
   * pixel of another chunk shows (undefined: not known, so it's taken to be drawn).
   */
  private pixelFeatures(key: string, teams: Uint8Array, level: number, beside: (x: number, y: number) => number | undefined): GeoJSON.Feature[] {
    const [left, top] = key.split(':').map((c) => Number(c) * CHUNK_SIZE);
    const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < CHUNK_SIZE && y < CHUNK_SIZE ? teams[y * CHUNK_SIZE + x] : (beside(left + x, top + y) ?? 1));
    return chunkRects(teams).map(([x, y, w, h, code]) => {
      const round = outerCorners(x, y, w, h, at);
      const ring = round.some(Boolean)
        ? outline(left + x, top + y, w, h, round).map(([gx, gy]) => gridToLngLat(gx, gy, level))
        : cellRing(left + x, top + y, level, w, h);
      return { type: 'Feature', properties: { t: teamOfCode(code) }, geometry: { type: 'Polygon', coordinates: [ring] } };
    });
  }

  /** The team code a pixel shows now (0: not drawn; undefined: not loaded). */
  private shownAt(x: number, y: number): number | undefined {
    const state = this.chunkFor(x, y);
    if (!isLoaded(state)) return undefined;
    const i = this.localIndex(x, y);
    return state.held?.[i] ? state.held[i] - 1 : state.teams[i];
  }

  private queueRender() {
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      if (!this.ready) return;
      const features: GeoJSON.Feature[] = [];
      for (const k of this.visible) {
        const state = this.chunks.get(k);
        if (!state) continue;
        state.features ??= this.chunkFeatures(k, state.held ? shown(state.teams, state.held) : state.teams);
        for (const f of state.features) features.push(f);
      }
      this.parts.setData('pixels', fc(features));
      this.drawnSoon('pixels');
    });
  }

  // ---------- grid, you ----------
  private updateGrid(z: number) {
    if (z < GRID_MIN_ZOOM) return this.parts.setData('grid', fc());
    const b = this.map.getBounds();
    const nw = lngLatToCell(b.getWest(), b.getNorth(), this.level);
    const se = lngLatToCell(b.getEast(), b.getSouth(), this.level);
    if ((se.x - nw.x) + (se.y - nw.y) > 1200) return this.parts.setData('grid', fc());
    const [west, north] = gridToLngLat(nw.x, nw.y, this.level);
    const [east, south] = gridToLngLat(se.x + 1, se.y + 1, this.level);
    const lines: GeoJSON.Position[][] = [];
    for (let x = nw.x; x <= se.x + 1; x++) {
      const lng = gridToLngLat(x, 0, this.level)[0];
      lines.push([[lng, north], [lng, south]]);
    }
    for (let y = nw.y; y <= se.y + 1; y++) {
      const lat = gridToLngLat(0, y, this.level)[1];
      lines.push([[west, lat], [east, lat]]);
    }
    this.parts.setData('grid', fc([{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } }]));
  }

  // ---------- you, and what you draw ----------
  /** How your dot moves: gliding from one location to the next (see glide.ts). */
  private glide = new Glide();
  /** Where it was last drawn. */
  private dot: Spot | null = null;
  private running = 0;

  /**
   * Shows where you are (null: hidden). `glides`: your dot goes there at an even pace, and what you draw
   * on the way shows as it gets there; otherwise it's there at once.
   */
  setMe(me: MePosition | null, glides = false) {
    const was = this.me;
    this.me = me;
    if (!this.ready) return;
    const now = performance.now();
    const before = this.glide.target;
    if (!me) {
      this.glide.jump(null);
      this.expected.clear();
    } else if (!before || !was || was.lng !== me.lng || was.lat !== me.lat) {
      const to = lngLatToGrid(me.lng, me.lat, this.level);
      const jumps = !glides || !before || !was || document.hidden || reducedMotion() || haversine(was.lat, was.lng, me.lat, me.lng) > GLIDE_MOST_M;
      if (jumps) this.glide.jump(to);
      else {
        this.glide.go(to, now);
        if (me.drawing) this.expect(lngLatToGrid(was.lng, was.lat, this.level), to, now);
      }
    }
    this.drawMe(this.glide.at(now));
    this.run();
  }

  /**
   * Where the phone says you are between the locations that count (small moves don't, or standing still
   * would draw scribbles): your dot goes along. Nothing is drawn by it. Whether it moves.
   */
  wander(at: { lat: number; lng: number; accuracy: number }): boolean {
    const to = this.glide.target;
    if (!this.ready || !this.me || !to || at.accuracy > WANDER_ACCURACY || document.hidden || reducedMotion()) return false;
    const { x, y } = lngLatToGrid(at.lng, at.lat, this.level);
    if (Math.hypot(x - to.x, y - to.y) * cellSizeMeters(at.lat, this.level) < WANDER_LEAST_M) return false;
    // (Halfway each time: they waver.)
    this.glide.go({ x: (x + to.x) / 2, y: (y + to.y) / 2 }, performance.now());
    this.run();
    return true;
  }

  private drawMe(at: Spot | null) {
    this.dot = at;
    const me = this.me;
    const features: GeoJSON.Feature[] = [];
    if (me && at) {
      const props = { t: me.team, drawing: me.drawing };
      const [lng, lat] = this.cellToLngLat(at.x, at.y);
      if (me.accuracy > 8) features.push({ type: 'Feature', properties: { ...props, k: 'accuracy' }, geometry: circle(lng, lat, me.accuracy) });
      const cell = [Math.floor(at.x), Math.floor(at.y)] as const;
      features.push({ type: 'Feature', properties: { ...props, k: 'brush' }, geometry: { type: 'Polygon', coordinates: [cellRing(...cell, this.level)] } });
      const point: GeoJSON.Point = { type: 'Point', coordinates: [lng, lat] };
      if (me.heading !== null) features.push({ type: 'Feature', properties: { ...props, k: 'heading', heading: me.heading }, geometry: point });
      features.push({ type: 'Feature', properties: { ...props, k: 'dot' }, geometry: point });
    }
    this.parts.setData('me', fc(features));
  }

  /**
   * Floods never hide your dot: they leave a hole just its size (its dark ring included), where
   * the map's own dot shows.
   */
  private clearDot(g: CanvasRenderingContext2D) {
    if (!this.me || !this.dot) return;
    const { x, y } = this.cellToScreen(this.dot.x, this.dot.y);
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(x, y, (this.me.drawing ? 13.5 : 11.5) + 1, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }

  /** Moves on what glides, frame by frame, until all of it has arrived. */
  private run() {
    if (!this.running && this.ready && !this.destroyed) this.running = requestAnimationFrame(this.step);
  }
  private step = () => {
    this.running = 0;
    if (this.destroyed) return;
    const now = performance.now();
    const at = this.glide.at(now);
    const there = !this.glide.left(now);
    // (No finer than the screen's own pixels, so a walk costs the phone little.)
    const px = this.cellPx();
    const least = 1 / Math.min(3, window.devicePixelRatio || 1) / px;
    const off = at && this.dot ? Math.hypot(at.x - this.dot.x, at.y - this.dot.y) : 0;
    if (off >= least || (there && off)) this.drawMe(at);
    const busy = [this.slide(at, there, least, now), this.grow(now), this.moveTip(now)];
    if (!there || busy.some(Boolean)) this.run();
  };

  /** How big a pixel of the map is on screen (CSS pixels). */
  private cellPx() {
    return 512 * 2 ** (this.map.getZoom() - this.level);
  }

  // ---- the map following you ----
  /** Following you: how far its middle still is from your dot, as of when (null: it isn't). */
  private camera: { off: Spot; last: number } | null = null;
  /** The map is being moved along with you, just now. */
  private sliding = false;
  /** Fingers are on the map. */
  private touched = false;
  /** Lets go of what it listens to on the page, with the map. */
  private gone = new AbortController();
  /** On the way to you (see flyTo), with where you've gone on to meanwhile (`next`). */
  private flight: { next: [number, number] | null } | null = null;

  /** Keeps you in the middle of the map (while drawing), without changing the zoom. */
  follow(lng: number, lat: number) {
    if (!this.ready || this.show) return; // (it comes back to you after: see showLoops)
    // (A flight isn't cut short, which would leave the map halfway: it goes on to you after landing.)
    if (this.flight) return void (this.flight.next = [lng, lat]);
    const now = performance.now();
    const off = this.cameraOff(this.glide.at(now) ?? lngLatToGrid(lng, lat, this.level));
    const { w, h } = this.screen();
    if (reducedMotion() || Math.hypot(off.x, off.y) * this.cellPx() > 1.5 * Math.max(w, h)) {
      this.camera = null;
      this.map.easeTo({ center: [lng, lat], duration: 600 });
      return;
    }
    this.camera = { off, last: now };
    this.run();
  }

  /** How far the middle of the map is from a place on the grid. */
  private cameraOff(at: Spot): Spot {
    const c = this.map.getCenter();
    const { x, y } = lngLatToGrid(c.lng, c.lat, this.level);
    return { x: x - at.x, y: y - at.y };
  }

  /** Moves the map along with your dot (if it follows you): whether there's more to come. */
  private slide(at: Spot | null, there: boolean, least: number, now: number): boolean {
    const camera = this.camera;
    if (!camera || !at) return false;
    if (this.flight || this.show) {
      this.camera = null;
      return false;
    }
    // (Not against your fingers, as you zoom, nor something else that moves the map: on from there after.)
    if (this.touched || this.map.isMoving()) {
      camera.off = this.cameraOff(at);
      camera.last = now;
      return true;
    }
    const left = Math.exp(-(now - camera.last) / 150);
    camera.off = { x: camera.off.x * left, y: camera.off.y * left };
    camera.last = now;
    const done = there && Math.hypot(camera.off.x, camera.off.y) < least;
    const to = done ? at : { x: at.x + camera.off.x, y: at.y + camera.off.y };
    const from = this.cameraOff(to);
    if (done || Math.hypot(from.x, from.y) >= least) {
      this.sliding = true;
      this.map.jumpTo({ center: this.cellToLngLat(to.x, to.y) });
      this.sliding = false;
    }
    if (done) this.camera = null;
    if (done || now - this.viewAt > 700) this.viewChanged();
    return !done;
  }

  // ---- the pixels you draw ----
  /** Those your dot goes through on its way to your last location, by when it gets there. */
  private expected = new Map<string, Pick<FreshPixel, 'due' | 'dx' | 'dy'>>();
  private fresh: FreshPixel[] = [];

  private expect(from: Spot, to: Spot, now: number) {
    for (const [key, e] of this.expected) if (e.due < now - 8000) this.expected.delete(key);
    const whole = (s: Spot): Cell => ({ x: Math.floor(s.x), y: Math.floor(s.y) });
    const cells = lineCells(whole(from), whole(to));
    const due = this.glide.reaches(from, cells, now);
    cells.forEach((c, i) => {
      const before = cells[i - 1] ?? c;
      this.expected.set(chunkKey(c.x, c.y), { due: now + due[i], dx: c.x - before.x, dy: c.y - before.y });
    });
  }

  /** The pixels expected in a chunk (before its news is written in), with what they show so far. */
  private expectedIn(cx: number, cy: number, state: ChunkState) {
    if (!this.me || !this.expected.size || state.pending || document.hidden) return [];
    const code = TEAM_CODE[this.me.team];
    const out: { key: string; pixel: FreshPixel; old: number }[] = [];
    for (const [key, e] of this.expected) {
      const [x, y] = key.split(':').map(Number);
      if (Math.floor(x / CHUNK_SIZE) !== cx || Math.floor(y / CHUNK_SIZE) !== cy) continue;
      const i = this.localIndex(x, y);
      if (state.teams[i] !== code && !state.held?.[i]) out.push({ key, old: state.teams[i], pixel: { x, y, code, ...e, start: null, over: false } });
    }
    return out;
  }

  /** You drew it: it keeps its old look until your dot is there, and grows in then. */
  private holdFresh(state: ChunkState, { key, pixel, old }: { key: string; pixel: FreshPixel; old: number }) {
    const i = this.localIndex(pixel.x, pixel.y);
    if (state.teams[i] !== pixel.code) return;
    this.expected.delete(key);
    (state.held ??= new Uint8Array(CHUNK_PIXELS))[i] = old + 1;
    state.heldCount = (state.heldCount ?? 0) + 1;
    this.fresh.push(pixel);
    this.run();
  }

  /** Grows them in: whether there's more to come. */
  private grow(now: number): boolean {
    let changed = false;
    for (const f of this.fresh) {
      if (f.over || f.due > now) continue;
      changed = true;
      f.start ??= now;
      if (now - f.start < GROW_MS) continue;
      // Grown: from here on the map has it, with its other pixels.
      f.over = true;
      const state = this.chunkFor(f.x, f.y);
      const i = this.localIndex(f.x, f.y);
      if (state?.held?.[i]) {
        state.held[i] = 0;
        if (!--state.heldCount!) state.held = null;
        this.redraw(Math.floor(f.x / CHUNK_SIZE), Math.floor(f.y / CHUNK_SIZE));
      }
      this.afterDrawn('pixels', () => {
        this.fresh = this.fresh.filter((o) => o !== f);
        this.drawFresh(performance.now());
      });
    }
    if (changed) this.drawFresh(now);
    return this.fresh.some((f) => !f.over);
  }

  private drawFresh(now: number) {
    const started = this.fresh.filter((f) => f.start !== null);
    const there = new Map(started.map((f) => [chunkKey(f.x, f.y), f.code]));
    const at = (x: number, y: number) => there.get(chunkKey(x, y)) ?? this.shownAt(x, y) ?? 1;
    this.parts.setData(
      'fresh',
      fc(
        started.map((f) => {
          const ring = growing(f, f.dx, f.dy, settleIn((now - f.start!) / GROW_MS), outerCorners(f.x, f.y, 1, 1, at));
          return { type: 'Feature', properties: { t: teamOfCode(f.code) }, geometry: { type: 'Polygon', coordinates: [ring.map(([x, y]) => this.cellToLngLat(x, y))] } };
        }),
      ),
    );
  }

  /** Your dot is still on its way to pixels you have drawn. */
  private drawing() {
    const now = performance.now();
    return this.fresh.some((f) => !f.over) || [...this.expected.values()].some((e) => e.due > now);
  }
  private async drawn() {
    for (const until = performance.now() + 2000; this.drawing() && performance.now() < until && !document.hidden; ) await pause(40);
  }

  // ---- your trail ----
  /** The stretch of it you are on, and how much of that shows (in pixels from its first; it grows on with you). */
  private tip: { line: number[]; at: number; last: number } | null = null;
  /** A loop has closed, or drawing has begun afresh: it starts again once your dot is there. */
  private trailEnds = false;

  /**
   * Highlights the trail you are drawing (null: none): its stretches, each the pixels it went through
   * in order, as x, y, x, y…
   */
  setTrail(stretches: number[][] | null) {
    this.trail = stretches;
    if (!this.ready) return;
    const line = stretches?.[stretches.length - 1];
    const { tip } = this;
    if (line && tip && line.length > 2 && line.length >= tip.line.length && line[0] === tip.line[0] && line[1] === tip.line[1]) {
      if (!this.trailEnds) tip.line = line;
      return this.run();
    }
    if (line?.length === 2 && tip && tip.line.length > 2 && this.drawing()) {
      this.trailEnds = true;
      return this.run();
    }
    this.restartTip();
  }

  /** All of the trail shows, as it is. */
  private restartTip() {
    const line = this.trail?.[this.trail.length - 1];
    this.trailEnds = false;
    this.tip = line ? { line, at: line.length / 2 - 1, last: performance.now() } : null;
    this.drawTrail();
    this.drawTip();
  }

  /** The end of the trail moves on, as far as your dot has got: whether there's more to come. */
  private moveTip(now: number): boolean {
    const { tip } = this;
    if (!tip) return false;
    if (this.trailEnds) {
      if (this.drawing()) return true;
      this.restartTip();
      return false;
    }
    const waiting = (i: number) => {
      const [x, y] = [tip.line[2 * i], tip.line[2 * i + 1]];
      return (this.expected.get(chunkKey(x, y))?.due ?? 0) > now || this.fresh.some((f) => f.start === null && f.x === x && f.y === y);
    };
    const end = tip.line.length / 2 - 1;
    let to = end;
    while (to > tip.at && waiting(to)) to--;
    const was = Math.floor(tip.at);
    const at = to - (to - tip.at) * Math.exp(-(now - tip.last) / 90);
    tip.last = now;
    if (to > tip.at) {
      tip.at = to - at < 0.02 ? to : at;
      if (Math.floor(tip.at) !== was) this.drawTrail();
      this.drawTip();
    }
    return tip.at < end;
  }

  private drawTrail() {
    const stretches = this.trail ?? [];
    const lines: [number, number][][] = [];
    stretches.forEach((s, k) => {
      const most = k === stretches.length - 1 && this.tip ? 2 * Math.floor(this.tip.at) + 2 : s.length;
      if (most < 4) return; // a single pixel: you are standing on it
      const line: [number, number][] = [];
      for (let i = 0; i < Math.min(s.length, most); i += 2) line.push(this.cellToLngLat(s[i] + 0.5, s[i + 1] + 0.5));
      lines.push(line);
    });
    this.parts.setData('trail', fc(lines.length ? [{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } }] : []));
  }

  /** The last bit of it: over the end of the rest, as the two aren't drawn at the same moment. */
  private drawTip() {
    const { line, at } = this.tip ?? { line: [], at: 0 };
    const whole = Math.floor(at);
    const points: Spot[] = [];
    for (let i = Math.max(0, whole - 1); i <= whole && 2 * i < line.length; i++) points.push({ x: line[2 * i], y: line[2 * i + 1] });
    const next = 2 * (whole + 1);
    if (at > whole && next < line.length) {
      const [x, y] = [line[next - 2], line[next - 1]];
      points.push({ x: x + (line[next] - x) * (at - whole), y: y + (line[next + 1] - y) * (at - whole) });
    }
    const coordinates = points.map((p) => this.cellToLngLat(p.x + 0.5, p.y + 0.5));
    this.parts.setData('tip', fc(points.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }] : []));
  }

  private pendingFly: [number, number, number] | null = null;

  /** The zoom the map shows you at. */
  homeZoom() {
    return Math.min(this.level - 2.5, HOME_ZOOM);
  }

  flyTo(lng: number, lat: number, zoom = this.homeZoom()) {
    if (!this.ready) {
      this.pendingFly = [lng, lat, zoom]; // performed once the map has loaded
      return;
    }
    this.leaveShow();
    this.fly([lng, lat], Math.max(zoom, Math.min(this.map.getZoom(), this.level - 1.5)), { speed: 1.6 });
  }

  /** To you, by itself as the game opens: if loops are being shown, that goes on, and the map comes to you after. */
  bringHome(lng: number, lat: number) {
    if (this.show) this.show.back = { center: [lng, lat], zoom: this.homeZoom() };
    else this.flyTo(lng, lat);
  }

  private fly([lng, lat]: [number, number], target: number, how: { speed: number } | { duration: number }) {
    const from = this.map.getZoom();
    this.map.flyTo({ center: [lng, lat], zoom: target, ...how, essential: true });
    // (Only now: a movement this one cut short has ended by here, so what ends next is this flight.)
    if (target - from > 1.5) this.prepareFlyIn(lngLatToCell(lng, lat, this.level));
    const flight: NonNullable<CanvasMap['flight']> = { next: null };
    this.flight = flight;
    this.map.once('moveend', () => {
      if (this.destroyed || this.flight !== flight) return;
      this.flight = null;
      // (Not if something ended it on the way, like a finger on the map.)
      if (flight.next && Math.abs(this.map.getZoom() - target) < 0.01) this.follow(...flight.next);
    });
  }

  /** Chunks around the destination of a fly-in, shown while flying (null otherwise). */
  private flyChunks: string[] | null = null;
  /** Fly-ins so far. */
  private flyIns = 0;

  /**
   * While flying in, the map stretches zoomed-out overview tiles until sharper ones load, so one
   * drawn pixel can briefly look kilometres wide. So the overview is hidden during the flight,
   * and instead the real pixels around the destination are loaded up front and drawn at their true
   * size as soon as they are big enough to see. (Call it with the flight started.)
   */
  private prepareFlyIn(cell: Cell) {
    const m = this.map;
    const id = ++this.flyIns;
    const last = 2 ** this.level / CHUNK_SIZE - 1;
    const cx = Math.floor(cell.x / CHUNK_SIZE), cy = Math.floor(cell.y / CHUNK_SIZE);
    const keys: string[] = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && y >= 0 && x <= last && y <= last) keys.push(chunkKey(x, y));
      }
    this.flyChunks = keys;
    this.setVisible(keys);
    this.parts.setZooms('pixels', FLY_PIXELS_MIN_ZOOM, 24);
    this.flyingIn = true;
    this.tuneOverview();
    let shown = false;
    const show = () => {
      if (shown || this.destroyed || id !== this.flyIns) return; // (the next one shows it, once that has landed)
      shown = true;
      this.flyingIn = false;
      this.tuneOverview();
    };
    m.once('moveend', () => {
      if (this.destroyed) return;
      this.flyChunks = null;
      this.parts.setZooms('pixels', LIVE_MIN_ZOOM, 24);
      this.updateViewport(); // drops the fly-in chunks if the flight stopped while zoomed out
      m.once('idle', show); // the sharp overview tiles have loaded
      setTimeout(show, 2500);
    });
  }

  private hasAreas = false;

  /** Draws the areas of the open leaderboard (null: none). */
  setAreas(areas: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, AreaProps>[] | null) {
    if (!this.ready) return;
    this.hasAreas = !!areas?.length;
    this.parts.setData('areas', fc(areas ?? []));
    if (!this.hasAreas) this.map.getCanvas().style.cursor = '';
  }

  /** The id of the smallest area drawn at a screen point. */
  private areaAt(point: { x: number; y: number }): string | null {
    if (!this.hasAreas) return null;
    const hits = this.map.queryRenderedFeatures([point.x, point.y], { layers: ['areas-fill'] });
    const best = hits.sort((a, b) => (a.properties.size as number) - (b.properties.size as number))[0];
    return best ? String(best.properties.id) : null;
  }

  /** The map's view as [west, south, east, north]. */
  viewBounds(): [number, number, number, number] {
    const b = this.map.getBounds();
    return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  }

  /**
   * Fits an area into the part of the screen the leaderboard panel leaves free. The map keeps that
   * padding (its center drawn mid free area) until unpad, so the globe on the world tab can sit
   * wholly above the panel on a phone.
   */
  fitArea([w, s, e, n]: [number, number, number, number], maxZoom: number) {
    if (!this.ready) return;
    this.leaveShow();
    this.map.fitBounds([[w, s], [e, n]], { padding: this.panelPadding(), absolutePadding: true, maxZoom, duration: 900 });
  }

  /** The view before the world tab zoomed out, to go back to (until you move the map yourself). */
  private beforeWorld: { center: [number, number]; zoom: number; padding: Pad } | null = null;

  /**
   * Zooms out to the whole globe, turned toward `toward` (where you are), in the part of the screen
   * the leaderboard panel leaves free.
   */
  fitWorld(toward: [number, number] | null) {
    if (!this.ready) return;
    this.leaveShow();
    this.beforeWorld ??= { center: this.map.getCenter().toArray(), zoom: this.map.getZoom(), padding: this.padding() };
    const [lng, lat] = toward ?? this.map.getCenter().toArray();
    const padding = this.panelPadding();
    this.map.flyTo({ center: [lng, lat], zoom: this.globeZoom(padding, lat), bearing: 0, padding, duration: 1200, essential: true });
  }

  /** The zoom at which the globe, with this latitude in the middle, just fits in the part of the screen `padding` leaves. */
  private globeZoom(padding: Pad, lat: number): number {
    const { w, h } = this.screen();
    const free = Math.min(w - padding.left - padding.right, h - padding.top - padding.bottom);
    // Seen from the camera, `c` px from the globe's near side, a globe of radius R looks only
    // r = c·R / √(c² + 2cR) wide: so R for the r that fills the free part.
    const r = Math.max(30, free * 0.47);
    const c = (0.5 * h) / Math.tan(((this.map?.getVerticalFieldOfView() ?? MAP_FOV) * Math.PI) / 360);
    const radius = (r * r + r * Math.sqrt(r * r + c * c)) / c;
    // MapLibre's globe is 512·2^zoom / (π·cos lat) px across, lat being the latitude in the middle.
    const cos = Math.cos((Math.min(85, Math.abs(lat)) * Math.PI) / 180);
    return Math.max(MIN_ZOOM, Math.log2((2 * radius * Math.PI * cos) / 512));
  }

  /**
   * Leaving the world tab: flies back to the view from before it (without the panel's room once the
   * panel is closed). False if there is none to go back to (you moved the map yourself).
   */
  leaveWorld(panelOpen: boolean) {
    const back = this.beforeWorld;
    this.beforeWorld = null;
    if (!this.ready || !back) return false;
    let { center, padding } = back;
    if (!panelOpen && back.zoom >= FLAT_ZOOM) {
      // The same view without the panel's room: centered on what was mid screen.
      const { w, h } = this.screen();
      const size = 512 * 2 ** back.zoom;
      const [x, y] = toWorldPx(center[0], center[1], size);
      const p = back.padding;
      center = fromWorldPx(x + w / 2 - (p.left + (w - p.left - p.right) / 2), y + h / 2 - (p.top + (h - p.top - p.bottom) / 2), size);
    }
    // (Zoomed out to the globe, the view just comes back to the middle of the screen.)
    if (!panelOpen) padding = NO_PAD;
    const [lng, lat] = center;
    const from = this.map.getZoom();
    this.map.flyTo({ center, zoom: back.zoom, padding, duration: 1200, essential: true });
    if (back.zoom - from > 1.5) this.prepareFlyIn(lngLatToCell(lng, lat, this.level));
    return true;
  }

  /** The view from before the world tab at once, without the panel's room, for something that moves the map itself next. */
  dropWorld() {
    const back = this.beforeWorld;
    this.beforeWorld = null;
    if (!this.ready) return;
    if (back) this.map.jumpTo({ center: back.center, zoom: back.zoom, padding: NO_PAD });
    else {
      this.unpad();
      this.map.jumpTo({ padding: NO_PAD }); // (in case unpad only began to slide)
    }
  }

  private pendingUnpad = false;

  /** Back to the map's center mid screen once the panel (or the card it opened above) is gone, keeping the view where it can. */
  unpad() {
    if (!this.ready) {
      this.pendingUnpad = true;
      return;
    }
    const p = this.padding();
    if (!p.top && !p.bottom && !p.left && !p.right) return;
    const { w, h } = this.screen();
    const mid = this.map.unproject([w / 2, h / 2]);
    const back = this.map.project(mid);
    // The middle of the screen is on the map: center it there, which keeps the view (all but a
    // few pixels of perspective on the globe). Off the globe (the world tab on a phone), the globe
    // slides to the middle instead.
    if (Math.hypot(back.x - w / 2, back.y - h / 2) < 2) this.map.jumpTo({ center: mid, padding: NO_PAD });
    else this.map.easeTo({ padding: NO_PAD, duration: 450 });
  }

  private worldTint: Team | null = null;

  /** Tints the whole world in a team's color (null: none), fading in and out. */
  setWorldTint(team: Team | null) {
    if (!this.ready || team === this.worldTint) return;
    if (team) this.parts.setPaint('world-tint', 'fill-color', teamHex(team));
    this.parts.setPaint('world-tint', 'fill-opacity', team ? 0.32 : 0);
    this.worldTint = team;
  }

  /** Cell rectangle currently on screen. */
  private visibleCells() {
    const b = this.map.getBounds();
    const nw = lngLatToCell(b.getWest(), b.getNorth(), this.level);
    const se = lngLatToCell(b.getEast(), b.getSouth(), this.level);
    const max = 2 ** this.level - 1;
    // A globe turned to show the antimeridian: all the way round.
    const lngs = b.getEast() - b.getWest();
    if (lngs >= 360 || lngs < 0 || b.getWest() < -180 || b.getEast() > 180) [nw.x, se.x] = [0, max];
    const clamp = (v: number) => Math.max(0, Math.min(max, v));
    return { x0: clamp(nw.x), y0: clamp(nw.y), x1: clamp(se.x), y1: clamp(se.y) };
  }

  /**
   * What a time-lapse of the map as it is now has to show: the pixels in view, and how many of them a
   * side its squares are to be (a power of two): as many as on the overview tiles at this zoom, so what
   * is drawn is as big as on the map, one or two screen pixels at least.
   */
  replayView() {
    const step = 2 ** Math.max(0, this.level - 9 - Math.floor(this.map.getZoom()));
    return { area: this.visibleCells(), step };
  }

  centerCell(): Cell {
    const c = this.map.getCenter();
    return lngLatToCell(c.lng, c.lat, this.level);
  }

  // ---------- time-lapse replay ----------
  private replayPlan: ReplayPlan | null = null;
  /** Each replay chunk's pixels as team codes, and its rectangles. */
  private replayChunks = new Map<string, { codes: Uint8Array; features: GeoJSON.Feature[] | null }>();
  private replayRegions = new Map<ReplayFill, FxRegion>();
  private replayShown = 0;
  private replayTarget = 0;
  private replayTimer = 0;
  private replayDrawnAt = 0;
  private replayClock = 0;
  /** Fills whose pixels the replay layer has drawn, with the time-lapse's clock then. */
  private replayDrawn = new Map<ReplayFill, number>();

  /** The grid the time-lapse's squares are on: the map's, or one of bigger squares for a map zoomed out. */
  private replayLevel = 0;
  /** What is on the map before it starts. */
  private replayBefore: EditTuple[] = [];

  /** Shows a time-lapse, in squares of `step` pixels a side, from `ms` into it. `before`: what is there already when it begins. */
  startReplay(plan: ReplayPlan, step = 1, ms = 0, before: EditTuple[] = []) {
    if (!this.ready) return;
    this.leaveShow();
    for (const id of [...this.liveFills.keys()]) this.endFill(id);
    this.fx?.clear();
    clearTimeout(this.replayTimer);
    this.replayTimer = 0;
    this.replayPlan = plan;
    this.replayLevel = this.level - Math.log2(step);
    this.replayBefore = before;
    this.clearReplay();
    this.replayRegions.clear();
    for (const f of plan.fills) {
      this.replayRegions.set(f, { spans: f.spans.flat(), step: 1, origin: f.origin, color: this.fillHex(f), level: this.replayLevel });
    }
    this.replayShown = 0;
    this.replayClock = ms;
    this.replayDrawn.clear();
    // (What had flooded in by then already has.)
    for (const f of plan.fills) if (f.at + f.ms <= ms) this.replayDrawn.set(f, 0);
    for (const id of LIVE_LAYERS) this.parts.setLayout(id, 'visibility', 'none');
    for (const id of REPLAY_LAYERS) this.parts.setLayout(id, 'visibility', 'visible');
    // (Far out, a town's dot would cover all that was drawn there.)
    for (const id of this.townDots) this.parts.setPaint(id, 'icon-opacity', 0);
    this.showMarks();
    this.drawReplay(plan.countAt(ms));
  }

  /** The color a fill floods in with. */
  private fillHex(f: ReplayFill) {
    const team = teamOfColor(f.color);
    return team ? teamHex(team) : '#888888';
  }

  /**
   * The fills flooding in (or settling) at a moment of the time-lapse: each stays until the replay
   * layer has drawn its pixels underneath.
   */
  private replayFx(ms: number): ReplayFx[] {
    const out: ReplayFx[] = [];
    for (const f of this.replayPlan?.fills ?? []) {
      if (f.at > ms) break;
      const drawn = this.replayDrawn.get(f);
      const fadeAt = drawn === undefined ? Infinity : Math.max(f.ms + FX_HOLD, Math.min(f.ms + FILL_SETTLE_MS, drawn - f.at));
      if (ms - f.at < fadeAt + FX_FADE) out.push({ region: this.replayRegions.get(f)!, t: ms - f.at, ms: f.ms, fadeAt });
    }
    return out;
  }

  /**
   * Show the map as it was `ms` into the time-lapse. Trail pixels are redrawn every so often
   * (about 20 times a second, fewer for very busy areas) so long replays stay smooth on phones;
   * fills flood in every frame, and their pixels are drawn as soon as they have.
   */
  showReplay(ms: number) {
    const plan = this.replayPlan;
    if (!this.ready || !plan) return;
    const forward = ms > this.replayClock && ms - this.replayClock < 250;
    this.replayClock = ms;
    this.fx?.setReplay(this.replayFx(ms), forward);
    const count = plan.countAt(ms);
    this.replayTarget = count;
    const filled = plan.fills.some((f) => f.end > this.replayShown && f.end <= count);
    if (filled || count < this.replayShown) {
      clearTimeout(this.replayTimer);
      this.replayTimer = 0;
      return this.drawReplay(count);
    }
    if (this.replayTimer || count === this.replayShown) return;
    let features = 0;
    for (const c of this.replayChunks.values()) features += c.features?.length ?? 0;
    const interval = Math.min(400, Math.max(50, features / 40));
    const wait = Math.max(0, this.replayDrawnAt + interval - performance.now());
    this.replayTimer = window.setTimeout(() => {
      this.replayTimer = 0;
      this.drawReplay(this.replayTarget);
    }, wait);
  }

  /** Back to what is there before it starts. */
  private clearReplay() {
    this.replayChunks.clear();
    for (const [x, y, color] of this.replayBefore) this.putReplay(x, y, color);
  }

  private putReplay(x: number, y: number, color: number) {
    const [cx, cy] = [Math.floor(x / CHUNK_SIZE), Math.floor(y / CHUNK_SIZE)];
    const key = chunkKey(cx, cy);
    // (At the edge of a chunk, corners in the next one may change too: see pixelFeatures.)
    const [dx, dy] = [x, y].map((v) => (v % CHUNK_SIZE === 0 ? -1 : v % CHUNK_SIZE === CHUNK_SIZE - 1 ? 1 : 0));
    for (const beside of dx || dy ? [[dx, 0], [0, dy], [dx, dy]] : []) {
      const next = this.replayChunks.get(chunkKey(cx + beside[0], cy + beside[1]));
      if (next) next.features = null;
    }
    let chunk = this.replayChunks.get(key);
    if (!chunk) this.replayChunks.set(key, (chunk = { codes: new Uint8Array(CHUNK_PIXELS), features: null }));
    const team = teamOfColor(color);
    chunk.codes[this.localIndex(x, y)] = team ? TEAM_CODE[team] : 0;
    chunk.features = null;
  }

  private drawReplay(count: number) {
    const plan = this.replayPlan;
    const edits = plan?.edits ?? [];
    if (count < this.replayShown) {
      this.clearReplay();
      this.replayShown = 0;
      for (const f of this.replayDrawn.keys()) if (f.end > count) this.replayDrawn.delete(f);
    }
    for (let i = this.replayShown; i < count; i++) {
      const [x, y, color] = edits[i];
      this.putReplay(x, y, color);
    }
    this.replayShown = count;
    this.replayDrawnAt = performance.now();
    const at = (x: number, y: number) => this.replayChunks.get(chunkKey(Math.floor(x / CHUNK_SIZE), Math.floor(y / CHUNK_SIZE)))?.codes[this.localIndex(x, y)] ?? 0;
    const features: GeoJSON.Feature[] = [];
    for (const [key, chunk] of this.replayChunks) {
      chunk.features ??= this.pixelFeatures(key, chunk.codes, this.replayLevel, at);
      for (const f of chunk.features) features.push(f);
    }
    this.parts.setData('replay', fc(features));
    // Fills now drawn can fade once they are on screen.
    const fills = plan?.fills.filter((f) => f.end <= count && !this.replayDrawn.has(f)) ?? [];
    if (fills.length) {
      this.afterDrawn('replay', () => {
        if (this.replayPlan !== plan) return;
        for (const f of fills) if (f.end <= this.replayShown) this.replayDrawn.set(f, this.replayClock);
        this.fx?.setReplay(this.replayFx(this.replayClock), false);
      });
      this.drawnSoon('replay');
    }
  }

  endReplay() {
    if (!this.ready) return;
    clearTimeout(this.replayTimer);
    this.replayTimer = 0;
    this.fx?.clear();
    for (const id of LIVE_LAYERS) this.parts.setLayout(id, 'visibility', 'visible');
    for (const id of REPLAY_LAYERS) this.parts.setLayout(id, 'visibility', 'none');
    for (const id of this.townDots) this.parts.setPaint(id, 'icon-opacity', 1);
    this.parts.setData('replay', fc());
    this.replayPlan = null;
    this.replayBefore = [];
    this.showMarks();
    this.replayChunks.clear();
    this.replayRegions.clear();
    this.replayDrawn.clear();
  }

  center(): { lat: number; lng: number } {
    const c = this.map.getCenter();
    return { lat: c.lat, lng: c.lng };
  }

  // ---------- the tutorial's demo (see Tutorial.tsx) ----------
  /** Whether the map has loaded and can show things. */
  isReady() {
    return this.ready;
  }

  /** A grid position (in pixels; + 0.5 is a pixel's middle) as [lng, lat]. */
  cellToLngLat(x: number, y: number): [number, number] {
    return gridToLngLat(x, y, this.level) as [number, number];
  }

  /** Where a grid position is on screen (CSS pixels from the map's top left). */
  cellToScreen(x: number, y: number) {
    const p = this.map.project(this.cellToLngLat(x, y));
    return { x: p.x, y: p.y };
  }

  /** Turns the map to show a box of pixels inside the screen less `pad`, north up. */
  showCells(box: { x0: number; y0: number; x1: number; y1: number }, pad: Pad, duration: number) {
    if (!this.ready) return;
    const [w, n] = this.cellToLngLat(box.x0, box.y0);
    const [e, s] = this.cellToLngLat(box.x1 + 1, box.y1 + 1);
    this.map.fitBounds([[w, s], [e, n]], { padding: pad, maxZoom: Math.min(18, this.level - 3), bearing: 0, pitch: 0, duration, essential: true });
  }

  /** The view now, to come back to (see restoreView). */
  view() {
    const c = this.map.getCenter();
    return { center: [c.lng, c.lat] as [number, number], zoom: this.map.getZoom() };
  }

  restoreView(v: { center: [number, number]; zoom: number }) {
    if (this.ready) this.map.flyTo({ center: v.center, zoom: v.zoom, bearing: 0, duration: 1400, essential: true });
  }

  destroy() {
    this.destroyed = true;
    this.gone.abort();
    cancelAnimationFrame(this.running);
    if (this.show) this.show.over = true;
    for (const f of this.liveFills.values()) clearTimeout(f.timer);
    this.fx?.destroy();
    for (const c of this.loading.values()) c.abort();
    this.credit?.onRemove();
    this.map?.remove();
  }
}

/** Web-mercator pixel position of a place on a world `size` pixels across. */
function toWorldPx(lng: number, lat: number, size: number): [number, number] {
  const sin = Math.sin((Math.max(-MAX_LAT, Math.min(MAX_LAT, lat)) * Math.PI) / 180);
  return [((lng + 180) / 360) * size, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size];
}

function fromWorldPx(x: number, y: number, size: number): [number, number] {
  return [(x / size) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI];
}

export type Pad = { top: number; bottom: number; left: number; right: number };
const NO_PAD: Pad = { top: 0, bottom: 0, left: 0, right: 0 };
