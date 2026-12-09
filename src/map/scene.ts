// The map itself: MapLibre GL JS, which is web code, drawing OpenFreeMap's tiles in the app's own
// colours with the group's ideas pinned on it. It is held by src/components/map-view.tsx, which
// hands it plain values and hears back through the functions it passes in, the way the garden's
// scene is held (src/garden/scene.ts).
//
// What it keeps to (docs/MAPS.md):
//   * Nothing is looked up. The pins are placed from coordinates the ideas already keep.
//   * It never asks where anyone is. The control that would is never added.
//   * It draws no routes and no travel times. The dotted line through a day's stops is straight
//     from one to the next: it says what order they come in, not how to get there.
//   * The glow behind the things a group has done counts each of them the same. It is brighter
//     where more was done, and says nothing else.
//   * The map does not turn or tilt: north stays up, as on a paper map.
//   * For people who have asked for less motion, it jumps where it would otherwise glide.

import type { GeoJSONSource, LngLatBoundsLike, Map as GlMap, Marker, StyleSpecification } from 'maplibre-gl';

import { boundsOf, gather, gatherZoom, roomToAsk, type MapPin, type Spot } from '@/lib/map-pins';
import type { Point } from '@/lib/places';

import { engine } from './engine';
import { mapColors } from './palette';
import { pinAnchor, pinElement, pinMark, type PinLook } from './pins';
import { STYLE } from './provider';
import { recolor, type MapStyle } from './style';

/** Room to leave clear at each edge of the map, in dots: what floats over it at the top, and the sheet at the bottom. */
export type MapPadding = { top: number; bottom: number; left: number; right: number };

/** A straight stretch of line between two places. A faint one is drawn pale: free time comes between its two ends. */
export type MapLine = { from: Point; to: Point; faint: boolean };

/** A circle round a place, so many kilometres out: what counts as nearby. */
export type MapCircle = Point & { km: number };

export type MapCallbacks = {
  /** A pin was tapped (its idea's id), or the bare map was (null). */
  onSelect: (id: string | null) => void;
  /** The map has been drawn for the first time. */
  onReady: () => void;
  /** The map could not be drawn: no WebGL, or its style or tiles could not be fetched. */
  onFailed: () => void;
  /** The map has stopped moving: where its middle is now, and how far in it is. */
  onMoved?: (middle: Point, zoom: number) => void;
};

export type MapOptions = {
  dark: boolean;
  /** False for a small map that only shows a place: it cannot be moved, and its pins cannot be tapped. */
  interactive: boolean;
  /** For people who have asked for less motion. */
  still: boolean;
  look: PinLook;
  pins: MapPin[];
  /** Pins drawn small, for the ideas round the one a small map is about. */
  quiet: string[];
  selected: string | null;
  padding: MapPadding;
  /** Where to open, when it is not "wherever shows every pin". */
  start: (Point & { zoom: number }) | null;
  /** False for pins that are only there to be seen: a touch on one moves the map like a touch anywhere else. */
  tappable: boolean;
  /**
   * For a map that is moved under a pin fixed over it, to choose a spot. The room kept clear at
   * the edges then belongs to the map's own idea of its middle, so the spot it reports is the one
   * under the middle of the clear part, wherever the edges are.
   */
  held: boolean;
  /** True while one day is on show: no pins are gathered into one. */
  apart: boolean;
  /** The line through a day's stops, and the circle round a stop, if there are any to draw. */
  lines: MapLine[];
  circle: MapCircle | null;
  /** Where the group has done things, for the glow behind them. Empty for no glow. */
  glow: Point[];
  /** The pins to bring into view when the map first opens, when that is not all of them. */
  fitIds: string[] | null;
};

export type MapScene = {
  setPins: (pins: MapPin[], quiet: string[], apart: boolean) => void;
  /** Choose a pin, or with null none. The map moves to bring a chosen pin clear of the sheet. */
  select: (id: string | null) => void;
  setPadding: (padding: MapPadding) => void;
  setLook: (dark: boolean, look: PinLook) => void;
  setStill: (still: boolean) => void;
  /** What is drawn besides the pins: the line through a day's stops, and the circle round one. */
  setDrawings: (lines: MapLine[], circle: MapCircle | null) => void;
  /** The glow behind the things a group has done: one spot for each, all counted the same. */
  setGlow: (spots: Point[]) => void;
  /** Bring these pins into view, with the circle if there is one, or every pin when none are named. */
  fit: (ids: string[] | null) => void;
  /** Go to a place. */
  goTo: (to: Point & { zoom: number }) => void;
  dispose: () => void;
};

/** How far in the map goes to show every pin, or one cluster's pins. Close enough to read the streets, not so close as to lose them. */
const FIT_ZOOM = 15;
/** How far in it goes when a spot's ideas all share one place and cannot be pulled apart. */
const CLOSEST = 18;
/** How long a glide takes, in milliseconds. */
const GLIDE = 450;
/** How long the map is given to draw after something has gone wrong before it is called a failure. */
const GIVE_UP_MS = 8000;

// What the line, the circle and the glow are called inside the map's style.
const LINES = 'somedaisy-lines';
const CIRCLE = 'somedaisy-circle';
const GLOW = 'somedaisy-glow';
const LAYERS = ['somedaisy-circle-fill', 'somedaisy-circle-edge', 'somedaisy-line-faint', 'somedaisy-line', GLOW];

/**
 * How much one thing done adds to the glow, at a zoom. One by itself glows faintly, and a few
 * together reach the bright heart. After that a spot is as bright as it gets, and what grows
 * with more is how far the glow spreads. Close in, where things stand apart, each adds more, so
 * one by itself can still be seen.
 */
const GLOW_STRENGTH = [5, 0.9, 12, 1.5];
/** How far one thing's glow reaches, in dots, at a zoom: wider the closer in, so it stays soft at street level. */
const GLOW_REACH = [2, 38, 7, 56, 12, 72, 16, 90];
/** How see-through the glow is at its edge, its middle and its heart, and how much glow it takes to get to each. */
const GLOW_STEPS = [
  { at: 0.15, opacity: 0.3 },
  { at: 0.5, opacity: 0.55 },
  { at: 1, opacity: 0.85 },
];

const lngLat = (point: Point): [number, number] => [point.lng, point.lat];

/** The provider's style for a mode, in the map's own colours. */
async function styleFor(dark: boolean): Promise<StyleSpecification> {
  const response = await fetch(dark ? STYLE.dark : STYLE.light);
  if (!response.ok) throw new Error('The map style could not be fetched.');
  return recolor((await response.json()) as MapStyle, mapColors(dark)) as unknown as StyleSpecification;
}

/** A colour from the palette, made see-through. */
function faded(colour: string, opacity: number): string {
  const part = (at: number) => parseInt(colour.slice(at, at + 2), 16);
  return `rgba(${part(1)}, ${part(3)}, ${part(5)}, ${opacity})`;
}

/** The edge of a circle as points on the ground. Near enough to round for a circle a short walk across. */
function ringOf(circle: MapCircle): [number, number][] {
  const points: [number, number][] = [];
  const north = circle.km / 110.574;
  const east = circle.km / (111.32 * Math.max(0.01, Math.cos((circle.lat * Math.PI) / 180)));
  for (let step = 0; step <= 72; step++) {
    const turn = (step / 72) * 2 * Math.PI;
    points.push([circle.lng + east * Math.sin(turn), circle.lat + north * Math.cos(turn)]);
  }
  return points;
}

/** The four points furthest north, south, east and west on a circle, for fitting it in view. */
function reachOf(circle: MapCircle): Point[] {
  return [0, 18, 36, 54].map((step) => {
    const [lng, lat] = ringOf(circle)[step];
    return { lat, lng };
  });
}

/**
 * Draw a map in `host`. It starts fetching at once and answers through `on`. Until its style has
 * come there is no map yet, and everything asked of it in the meantime is kept and applied then.
 */
export function createMap(host: HTMLElement, on: MapCallbacks, options: MapOptions): MapScene {
  const maplibregl = engine();
  let map: GlMap | null = null;
  let gone = false;
  let loaded = false;
  let failed = false;
  let giveUp: ReturnType<typeof setTimeout> | null = null;
  // The newest of what was asked for.
  let { dark, look, pins, quiet, selected, padding, still, apart, lines, circle, glow } = options;
  // The pins on the map now, by their spot's key, each with the line that says how it was drawn.
  const drawn = new Map<string, { marker: Marker; mark: string }>();
  let gatheredAt: number | null = null;
  // True for a moment after a pin is tapped, so the tap is not also taken as a tap on the bare map.
  let onPin = false;
  // Which style was asked for last, so a slow answer for an older one is dropped.
  let styleTurn = 0;
  // True once the style the map has now is ready to be drawn on.
  let styled = false;
  // What the map was last fitted to, for as long as nobody has moved it by hand since: null is
  // every pin. When the room round the map changes, such as a sheet growing, it is fitted again.
  // Undefined once the map has been moved by hand, or to a chosen pin: then it is left where it is.
  let fitted: string[] | null | undefined = options.start ? undefined : options.fitIds;

  const fail = () => {
    if (failed || gone) return;
    failed = true;
    on.onFailed();
  };
  const move = (how: { center?: [number, number]; zoom?: number }) => {
    if (!map) return;
    if (still) map.jumpTo({ ...how, padding });
    else map.easeTo({ ...how, padding, duration: GLIDE });
  };
  const clear = () => ({ top: padding.top + 56, bottom: padding.bottom + 44, left: padding.left + 36, right: padding.right + 36 });
  const fitTo = (points: Point[], most: number = FIT_ZOOM) => {
    const box = boundsOf(points);
    if (!map || !box) return;
    const bounds: LngLatBoundsLike = [
      [box.west, box.south],
      [box.east, box.north],
    ];
    // The map adds the room it already keeps clear to the room a fit asks for (see `roomToAsk`).
    map.fitBounds(bounds, { padding: roomToAsk(clear(), map.getPadding()), maxZoom: most, animate: !still, duration: GLIDE });
  };
  /** The points to bring into view for these pins, or for every pin: where they are, and the circle's reach. */
  const pointsFor = (ids: string[] | null): Point[] => {
    const wanted = ids ? pins.filter((pin) => ids.includes(pin.id)) : pins;
    return [...wanted, ...(circle ? reachOf(circle) : [])];
  };

  const tapped = (spot: Spot) => {
    onPin = true;
    setTimeout(() => {
      onPin = false;
    }, 0);
    if (spot.pins.length === 1) {
      on.onSelect(spot.pins[0].id);
      return;
    }
    // Several ideas: move in until they come apart. Ideas at the very same place never do, so
    // there the map goes as close as it can and the first of them is chosen.
    const separate = spot.pins.some((p) => p.lat !== spot.pins[0].lat || p.lng !== spot.pins[0].lng);
    const zoom = map?.getZoom() ?? 0;
    if (!separate || zoom >= CLOSEST - 0.5) on.onSelect(spot.pins[0].id);
    else {
      fitted = undefined;
      fitTo(spot.pins, Math.min(CLOSEST, Math.max(FIT_ZOOM, zoom + 2)));
    }
  };

  /** Put the pins on the map as they should be drawn at this zoom, changing only what has changed. */
  const draw = () => {
    if (!map) return;
    const zoom = gatherZoom(map.getZoom());
    gatheredAt = zoom;
    const spots = gather(pins, zoom, selected, undefined, apart);
    const wanted = new Set(spots.map((s) => s.key));
    for (const [key, had] of drawn) {
      if (wanted.has(key)) continue;
      had.marker.remove();
      drawn.delete(key);
    }
    for (const spot of spots) {
      const only = spot.pins.length === 1 ? spot.pins[0] : null;
      const state = { chosen: only !== null && only.id === selected, quiet: only !== null && quiet.includes(only.id), tappable: options.interactive && options.tappable };
      const mark = pinMark(spot, state);
      const had = drawn.get(spot.key);
      if (had && had.mark === mark) {
        had.marker.setLngLat(lngLat(spot));
        continue;
      }
      had?.marker.remove();
      const element = pinElement(spot, state, look);
      if (state.tappable) element.addEventListener('click', () => tapped(spot));
      const marker = new maplibregl.Marker({ element, anchor: pinAnchor(spot, state) }).setLngLat(lngLat(spot)).addTo(map);
      // The chosen pin is drawn over its neighbours, a day's stops and planned ideas over plain pins, and dots under them all.
      element.style.zIndex = state.chosen ? '4' : only?.kind === 'stop' ? '3' : only?.planned || only?.marked ? '2' : only?.kind === 'dot' ? '0' : '1';
      drawn.set(spot.key, { marker, mark });
    }
  };

  /**
   * The line, the circle and the glow, as the map's style holds them. They are drawn under the
   * pins, which are pieces of page over the map. The glow goes over the land and the roads and
   * under the names the map ends with, so a town can still be read through it.
   */
  const sketch = () => {
    if (!map || !styled) return;
    const glowData = {
      type: 'FeatureCollection' as const,
      features: glow.map((spot) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: lngLat(spot) } })),
    };
    const lineData = {
      type: 'FeatureCollection' as const,
      features: lines.map((line) => ({ type: 'Feature' as const, properties: { faint: line.faint }, geometry: { type: 'LineString' as const, coordinates: [lngLat(line.from), lngLat(line.to)] } })),
    };
    const circleData = {
      type: 'FeatureCollection' as const,
      features: circle ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [ringOf(circle)] } }] : [],
    };
    const hadLines = map.getSource(LINES) as GeoJSONSource | undefined;
    if (hadLines) {
      hadLines.setData(lineData);
      (map.getSource(CIRCLE) as GeoJSONSource | undefined)?.setData(circleData);
      (map.getSource(GLOW) as GeoJSONSource | undefined)?.setData(glowData);
      return;
    }
    map.addSource(LINES, { type: 'geojson', data: lineData });
    map.addSource(CIRCLE, { type: 'geojson', data: circleData });
    map.addSource(GLOW, { type: 'geojson', data: glowData });
    const shades = mapColors(dark);
    // The names a style ends with: whatever comes after the last thing in it that is not a name.
    const styleLayers = map.getStyle().layers;
    let lastDrawn = -1;
    styleLayers.forEach((layer, at) => {
      if (layer.type !== 'symbol') lastDrawn = at;
    });
    const names = styleLayers[lastDrawn + 1]?.id;
    map.addLayer(
      {
        id: GLOW,
        type: 'heatmap',
        source: GLOW,
        paint: {
          // Every thing done counts the same.
          'heatmap-weight': 1,
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], ...GLOW_STRENGTH],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], ...GLOW_REACH],
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            faded(shades.glowEdge, 0),
            GLOW_STEPS[0].at,
            faded(shades.glowEdge, GLOW_STEPS[0].opacity),
            GLOW_STEPS[1].at,
            faded(shades.glowMiddle, GLOW_STEPS[1].opacity),
            GLOW_STEPS[2].at,
            faded(shades.glowHeart, GLOW_STEPS[2].opacity),
          ],
        },
      },
      names,
    );
    map.addLayer({ id: LAYERS[0], type: 'fill', source: CIRCLE, paint: { 'fill-color': look.ring, 'fill-opacity': 0.08 } });
    map.addLayer({ id: LAYERS[1], type: 'line', source: CIRCLE, paint: { 'line-color': look.ring, 'line-width': 2, 'line-dasharray': [3, 3] } });
    // Free time comes between the two ends of a faint stretch: nobody goes straight from one to the other.
    map.addLayer({ id: LAYERS[2], type: 'line', source: LINES, filter: ['==', ['get', 'faint'], true], layout: { 'line-cap': 'round' }, paint: { 'line-color': look.faint, 'line-width': 3, 'line-opacity': 0.7, 'line-dasharray': [0.2, 2.6] } });
    map.addLayer({ id: LAYERS[3], type: 'line', source: LINES, filter: ['==', ['get', 'faint'], false], layout: { 'line-cap': 'round' }, paint: { 'line-color': look.ring, 'line-width': 4, 'line-dasharray': [0.2, 2] } });
  };
  /** Take the line, the circle and the glow out of the style, so they can be put back in new colours. */
  const unsketch = () => {
    if (!map || !styled) return;
    for (const layer of [...LAYERS].reverse()) if (map.getLayer(layer)) map.removeLayer(layer);
    for (const source of [LINES, CIRCLE, GLOW]) if (map.getSource(source)) map.removeSource(source);
  };

  /** Bring the chosen pin clear of whatever floats over the map. */
  const showSelected = () => {
    const pin = selected ? pins.find((p) => p.id === selected) : null;
    if (pin) move({ center: lngLat(pin) });
  };

  const start = (style: StyleSpecification) => {
    if (gone) return;
    const box = options.start ? null : boundsOf(pointsFor(options.fitIds));
    try {
      map = new maplibregl.Map({
        container: host,
        style,
        // The credit is drawn by the app itself, clear of the sheet (see src/map/provider.ts).
        attributionControl: false,
        interactive: options.interactive,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        maxZoom: CLOSEST,
        fadeDuration: still ? 0 : 300,
        ...(options.start
          ? { center: lngLat(options.start), zoom: options.start.zoom }
          : box
            ? {
                bounds: [
                  [box.west, box.south],
                  [box.east, box.north],
                ] as LngLatBoundsLike,
                fitBoundsOptions: { padding: clear(), maxZoom: FIT_ZOOM },
              }
            : { center: [10, 25] as [number, number], zoom: 0.8 }),
      });
    } catch {
      // This browser or web view has no WebGL to draw with.
      fail();
      return;
    }
    const made = map;
    if (options.interactive) {
      made.touchZoomRotate.disableRotation();
      made.keyboard.disableRotation();
    }
    const report = () => {
      const middle = made.getCenter();
      if (!gone) on.onMoved?.({ lat: middle.lat, lng: middle.lng }, made.getZoom());
    };
    if (options.held) made.setPadding(padding);
    // Each time a style is ready, the first and after a change of mode, the line and the circle go back on it.
    made.on('style.load', () => {
      styled = true;
      sketch();
    });
    made.on('load', () => {
      loaded = true;
      if (giveUp) clearTimeout(giveUp);
      if (gone) return;
      on.onReady();
      // Where it opened is said too, before it has been moved at all.
      report();
    });
    // Tiles fail one at a time on a poor connection and the map carries on. It is only called a
    // failure when it has still drawn nothing some while after the first thing went wrong.
    made.on('error', () => {
      if (loaded || giveUp) return;
      giveUp = setTimeout(() => {
        if (!loaded) fail();
      }, GIVE_UP_MS);
    });
    made.on('zoom', () => {
      if (gatherZoom(made.getZoom()) !== gatheredAt) draw();
    });
    made.on('click', () => {
      if (!onPin) on.onSelect(null);
    });
    made.on('moveend', report);
    // A move that began with a finger, a mouse or a key is the person's own: the map is theirs to place from then on.
    made.on('movestart', (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) fitted = undefined;
    });
    draw();
    if (selected) showSelected();
  };

  styleFor(dark).then(start, fail);

  return {
    setPins: (next, nextQuiet, nextApart) => {
      // A map that had nothing on it and was left where it opened is brought to its first pins.
      const first = pins.length === 0 && next.length > 0 && !selected;
      pins = next;
      quiet = nextQuiet;
      apart = nextApart;
      draw();
      if (first && fitted !== undefined) fitTo(pointsFor(fitted));
    },
    select: (id) => {
      if (id === selected) return;
      selected = id;
      if (id) fitted = undefined;
      draw();
      showSelected();
    },
    setPadding: (next) => {
      const same = next.top === padding.top && next.bottom === padding.bottom && next.left === padding.left && next.right === padding.right;
      padding = next;
      if (same) return;
      // Under a fixed pin the spot stays where it is and the map shifts to keep it under the pin.
      if (options.held) map?.setPadding(next);
      // The sheet for a chosen idea is taller than the one before it, so the pin is brought clear again.
      else if (selected) showSelected();
      // A map that was fitted and has not been moved since is fitted again to the room it has now.
      else if (fitted !== undefined) fitTo(pointsFor(fitted));
    },
    setLook: (nextDark, nextLook) => {
      const recolored = nextDark !== dark;
      dark = nextDark;
      // The line and the circle are taken off in their old colours and put back in the new.
      unsketch();
      look = nextLook;
      // Every pin is drawn afresh in the new colours.
      for (const had of drawn.values()) had.marker.remove();
      drawn.clear();
      draw();
      if (!recolored) {
        sketch();
        return;
      }
      const turn = ++styleTurn;
      styleFor(dark).then(
        (style) => {
          if (gone || turn !== styleTurn || !map) return;
          // The new style brings none of what was drawn on the old one. "style.load" puts it back.
          styled = false;
          map.setStyle(style);
        },
        // The map keeps the colours it had. That is better than no map.
        () => sketch(),
      );
    },
    setStill: (next) => {
      still = next;
    },
    setDrawings: (nextLines, nextCircle) => {
      lines = nextLines;
      circle = nextCircle;
      sketch();
    },
    setGlow: (spots) => {
      glow = spots;
      sketch();
    },
    fit: (ids) => {
      fitted = ids;
      fitTo(pointsFor(ids));
    },
    goTo: (to) => move({ center: lngLat(to), zoom: to.zoom }),
    dispose: () => {
      gone = true;
      if (giveUp) clearTimeout(giveUp);
      for (const had of drawn.values()) had.marker.remove();
      drawn.clear();
      map?.remove();
      map = null;
    },
  };
}
