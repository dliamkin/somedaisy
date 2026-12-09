// The map itself: MapLibre GL JS, which is web code, drawing OpenFreeMap's tiles in the app's own
// colours with the group's ideas pinned on it. It is held by src/components/map-view.tsx, which
// hands it plain values and hears back through the functions it passes in, the way the garden's
// scene is held (src/garden/scene.ts).
//
// What it keeps to (docs/MAPS.md):
//   * Nothing is looked up. The pins are placed from coordinates the ideas already keep.
//   * It never asks where anyone is. The control that would is never added.
//   * It draws no routes and no travel times.
//   * The map does not turn or tilt: north stays up, as on a paper map.
//   * For people who have asked for less motion, it jumps where it would otherwise glide.

import type { LngLatBoundsLike, Map as GlMap, Marker, StyleSpecification } from 'maplibre-gl';

import { boundsOf, gather, gatherZoom, type MapPin, type Spot } from '@/lib/map-pins';
import type { Point } from '@/lib/places';

import { engine } from './engine';
import { mapColors } from './palette';
import { pinElement, pinMark, type PinLook } from './pins';
import { STYLE } from './provider';
import { recolor, type MapStyle } from './style';

/** Room to leave clear at each edge of the map, in dots: what floats over it at the top, and the sheet at the bottom. */
export type MapPadding = { top: number; bottom: number; left: number; right: number };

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
};

export type MapScene = {
  setPins: (pins: MapPin[], quiet: string[]) => void;
  /** Choose a pin, or with null none. The map moves to bring a chosen pin clear of the sheet. */
  select: (id: string | null) => void;
  setPadding: (padding: MapPadding) => void;
  setLook: (dark: boolean, look: PinLook) => void;
  setStill: (still: boolean) => void;
  /** Show every pin. */
  fit: () => void;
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

const lngLat = (point: Point): [number, number] => [point.lng, point.lat];

/** The provider's style for a mode, in the map's own colours. */
async function styleFor(dark: boolean): Promise<StyleSpecification> {
  const response = await fetch(dark ? STYLE.dark : STYLE.light);
  if (!response.ok) throw new Error('The map style could not be fetched.');
  return recolor((await response.json()) as MapStyle, mapColors(dark)) as unknown as StyleSpecification;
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
  let { dark, look, pins, quiet, selected, padding, still } = options;
  // The pins on the map now, by their spot's key, each with the line that says how it was drawn.
  const drawn = new Map<string, { marker: Marker; mark: string }>();
  let gatheredAt: number | null = null;
  // True for a moment after a pin is tapped, so the tap is not also taken as a tap on the bare map.
  let onPin = false;
  // Which style was asked for last, so a slow answer for an older one is dropped.
  let styleTurn = 0;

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
  const fitTo = (points: Point[], most: number = FIT_ZOOM) => {
    const box = boundsOf(points);
    if (!map || !box) return;
    const bounds: LngLatBoundsLike = [
      [box.west, box.south],
      [box.east, box.north],
    ];
    map.fitBounds(bounds, { padding: { top: padding.top + 56, bottom: padding.bottom + 44, left: padding.left + 36, right: padding.right + 36 }, maxZoom: most, animate: !still, duration: GLIDE });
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
    const apart = spot.pins.some((p) => p.lat !== spot.pins[0].lat || p.lng !== spot.pins[0].lng);
    const zoom = map?.getZoom() ?? 0;
    if (!apart || zoom >= CLOSEST - 0.5) on.onSelect(spot.pins[0].id);
    else fitTo(spot.pins, Math.min(CLOSEST, Math.max(FIT_ZOOM, zoom + 2)));
  };

  /** Put the pins on the map as they should be drawn at this zoom, changing only what has changed. */
  const draw = () => {
    if (!map) return;
    const zoom = gatherZoom(map.getZoom());
    gatheredAt = zoom;
    const spots = gather(pins, zoom, selected);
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
      const marker = new maplibregl.Marker({ element, anchor: state.quiet ? 'center' : 'bottom' }).setLngLat(lngLat(spot)).addTo(map);
      // The chosen pin is drawn over its neighbours, and a planned one's tag over the plain pins.
      element.style.zIndex = state.chosen ? '3' : only?.planned ? '2' : '1';
      drawn.set(spot.key, { marker, mark });
    }
  };

  /** Bring the chosen pin clear of whatever floats over the map. */
  const showSelected = () => {
    const pin = selected ? pins.find((p) => p.id === selected) : null;
    if (pin) move({ center: lngLat(pin) });
  };

  const start = (style: StyleSpecification) => {
    if (gone) return;
    const box = options.start ? null : boundsOf(pins);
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
                fitBoundsOptions: { padding: { top: padding.top + 56, bottom: padding.bottom + 44, left: padding.left + 36, right: padding.right + 36 }, maxZoom: FIT_ZOOM },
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
    draw();
    if (selected) showSelected();
  };

  styleFor(dark).then(start, fail);

  return {
    setPins: (next, nextQuiet) => {
      pins = next;
      quiet = nextQuiet;
      draw();
    },
    select: (id) => {
      if (id === selected) return;
      selected = id;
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
    },
    setLook: (nextDark, nextLook) => {
      const recolored = nextDark !== dark;
      dark = nextDark;
      look = nextLook;
      // Every pin is drawn afresh in the new colours.
      for (const had of drawn.values()) had.marker.remove();
      drawn.clear();
      draw();
      if (!recolored) return;
      const turn = ++styleTurn;
      styleFor(dark).then(
        (style) => {
          if (!gone && turn === styleTurn) map?.setStyle(style);
        },
        // The map keeps the colours it had. That is better than no map.
        () => {},
      );
    },
    setStill: (next) => {
      still = next;
    },
    fit: () => fitTo(pins),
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
