'use dom';

// The map, as a piece of web page. On the website it is drawn straight into the page. In the
// phone app Expo puts it in a web view of its own (that is what 'use dom' at the top asks for),
// because the map is drawn by MapLibre GL JS, which is web code. That gives the website and the
// phone app the same map, with no native map package and no map key in the Android build. It is
// held the way the garden is (src/components/garden-view.tsx): the screen hands over plain
// values, and hears back through the functions it passes in.
//
// Everything over the map (the buttons at the top, the sheet, the credit) is the app's own and
// is drawn by the screen, not here. What is here is the map and its pins.
//
// It never asks where anyone is, and draws no routes: see src/map/scene.ts.

import 'maplibre-gl/dist/maplibre-gl.css';

import { Nunito_900Black } from '@expo-google-fonts/nunito/900Black';
import { useFonts } from 'expo-font';
import { useEffect, useRef, type CSSProperties } from 'react';

import type { MapPin } from '@/lib/map-pins';
import type { Point } from '@/lib/places';
import type { PinLook } from '@/map/pins';
import { createMap, type MapCircle, type MapLine, type MapPadding, type MapScene } from '@/map/scene';

/** The theme's colours for the pins, as the screen passes them. The font is this page's own to name. */
export type MapLook = Omit<PinLook, 'font'>;

type Props = {
  /** The ideas to pin, as they now stand. */
  pins: MapPin[];
  /** Ids of pins to draw small: the ideas round the one a small map is about. */
  quiet?: string[];
  /** The chosen pin, if one is. */
  selected: string | null;
  dark: boolean;
  /** The theme's colours for the pins. */
  look: MapLook;
  /** For people who have asked for less motion: the map jumps instead of gliding. */
  still: boolean;
  /** False for a small map that only shows a place: it cannot be moved, and its pins cannot be tapped. */
  interactive?: boolean;
  /** False for pins that are only there to be seen, on a map that can be moved. */
  tappable?: boolean;
  /** For a map that is moved under a pin fixed over it, to choose a spot (see `held` in src/map/scene.ts). Only read when the map is first drawn. */
  held?: boolean;
  /** Room to leave clear at each edge, in dots: what floats over the map at the top, and the sheet at the bottom. */
  padding?: MapPadding;
  /** Where to open. Left out, the map opens wherever shows every pin. Only read when the map is first drawn. */
  start?: (Point & { zoom: number }) | null;
  /** Goes up by one to show every pin again, or the ones named in `fitIds`. */
  fit?: number;
  /** The pins to bring into view: a day's stops, when one day is on show. Left out, every pin. */
  fitIds?: string[] | null;
  /** True while one day is on show: no pins are gathered into one. */
  apart?: boolean;
  /** The line through a day's stops. A faint stretch has free time between its ends. */
  lines?: MapLine[];
  /** A circle round a place, so many kilometres out: what counts as nearby. */
  circle?: MapCircle | null;
  /** Where the group has done things, for the glow behind them on the map of where it has been. */
  glow?: Point[];
  /** A place to go to. A new `turn` goes again, even to the same place. */
  goTo?: (Point & { zoom: number; turn: number }) | null;
  /** What a screen reader calls the map. */
  label: string;
  /** What it calls the list of what is on the map, when that is not ideas. */
  listLabel?: string;
  /** A pin was tapped (its idea's id), or the bare map was (null). */
  onSelect?: (id: string | null) => Promise<void>;
  /** The map could not be drawn at all: no WebGL here, or its tiles could not be reached. */
  onFailed?: () => Promise<void>;
  /** The map has been drawn for the first time. */
  onReady?: () => Promise<void>;
  /** The map has stopped moving: where its middle is now, and how far in it is. Also said once when it is first drawn. */
  onMoved?: (lat: number, lng: number, zoom: number) => Promise<void>;
  dom?: import('expo/dom').DOMProps;
};

// Inside the phone app this is the whole of a small web page, so it is pinned to that page's edges.
const IN_APP = Boolean(process.env.EXPO_DOM_HOST_OS);
const NO_PADDING: MapPadding = { top: 0, bottom: 0, left: 0, right: 0 };
const NO_QUIET: string[] = [];
const NO_LINES: MapLine[] = [];
const NO_GLOW: Point[] = [];
// The app's heaviest font by the name expo-font gives it. It is one weight, so no weight is asked for.
const FONT = 'Nunito_900Black, sans-serif';

const fill: CSSProperties = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 };
/** There for a keyboard and a screen reader, and not drawn. */
const unseen: CSSProperties = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap', border: 0 };

export default function MapView(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<MapScene | null>(null);
  // What the map was last told, so each one-off is sent once.
  const told = useRef({ fit: props.fit ?? 0, goTo: props.goTo?.turn ?? null });
  // The newest of what the screen passed in, for the map to call back with.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  // The tags and counts on the pins are in the app's font. They are drawn in the browser's own until it has come.
  useFonts({ Nunito_900Black });

  const { pins, quiet = NO_QUIET, selected, dark, look, still, interactive = true, padding = NO_PADDING, fit = 0, goTo = null, label, listLabel = 'Ideas on the map', apart = false, lines = NO_LINES, circle = null, glow = NO_GLOW } = props;
  const { disc, centre, ring, onRing, badge, onBadge, badgeEdge, card, ink, faint, done, onDone, shadow } = look;
  const circleAt = circle ? `${circle.lat},${circle.lng},${circle.km}` : '';
  const glowAt = glow.map((spot) => `${spot.lat},${spot.lng}`).join(' ');
  const { top, bottom, left, right } = padding;

  useEffect(() => {
    if (!host.current) return;
    const now = latest.current;
    const made = createMap(
      host.current,
      {
        onSelect: (id) => void latest.current.onSelect?.(id),
        onReady: () => void latest.current.onReady?.(),
        onFailed: () => void latest.current.onFailed?.(),
        onMoved: (middle, zoom) => void latest.current.onMoved?.(middle.lat, middle.lng, zoom),
      },
      {
        dark: now.dark,
        interactive,
        still: now.still,
        look: { ...now.look, font: FONT },
        pins: now.pins,
        quiet: now.quiet ?? NO_QUIET,
        selected: now.selected,
        padding: now.padding ?? NO_PADDING,
        start: now.start ?? null,
        tappable: now.tappable ?? true,
        held: now.held ?? false,
        apart: now.apart ?? false,
        lines: now.lines ?? NO_LINES,
        circle: now.circle ?? null,
        glow: now.glow ?? NO_GLOW,
        fitIds: now.fitIds ?? null,
      },
    );
    scene.current = made;
    told.current = { fit: now.fit ?? 0, goTo: now.goTo?.turn ?? null };
    return () => {
      scene.current = null;
      made.dispose();
    };
    // A map that can be moved and one that cannot are made differently, so changing that makes a new one.
  }, [interactive]);

  useEffect(() => {
    scene.current?.setPins(pins, quiet, apart);
  }, [pins, quiet, apart]);
  useEffect(() => {
    scene.current?.setDrawings(lines, latest.current.circle ?? null);
    // The circle is watched by what it says, since it is handed over as a new thing each time.
  }, [lines, circleAt]);
  useEffect(() => {
    scene.current?.setGlow(latest.current.glow ?? NO_GLOW);
    // Watched by what it says, like the circle.
  }, [glowAt]);
  useEffect(() => {
    scene.current?.select(selected);
  }, [selected]);
  useEffect(() => {
    scene.current?.setPadding({ top, bottom, left, right });
  }, [top, bottom, left, right]);
  useEffect(() => {
    scene.current?.setLook(dark, { disc, centre, ring, onRing, badge, onBadge, badgeEdge, card, ink, faint, done, onDone, shadow, font: FONT });
  }, [dark, disc, centre, ring, onRing, badge, onBadge, badgeEdge, card, ink, faint, done, onDone, shadow]);
  useEffect(() => {
    scene.current?.setStill(still);
  }, [still]);
  useEffect(() => {
    if (!scene.current || told.current.fit === fit) return;
    told.current.fit = fit;
    scene.current.fit(latest.current.fitIds ?? null);
  }, [fit]);
  useEffect(() => {
    if (!scene.current || !goTo || told.current.goTo === goTo.turn) return;
    told.current.goTo = goTo.turn;
    scene.current.goTo(goTo);
  }, [goTo]);

  return (
    <div
      style={
        {
          ...fill,
          position: IN_APP ? 'fixed' : 'absolute',
          // The pins are stacked among themselves, the chosen one on top. This keeps that stacking
          // inside the map, so on the website no pin is drawn over the sheet or the buttons that
          // float over the map.
          zIndex: 0,
          overflow: 'hidden',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
          WebkitTapHighlightColor: 'transparent',
        } as CSSProperties
      }>
      <div ref={host} role="img" aria-label={label} style={fill} />
      {/* The same ideas as a list nobody sees, so the map can be used with a keyboard or a screen
          reader: each can be reached, and opens when pressed. A map that cannot be moved has no
          need of it: the page around it already says what it shows. */}
      {interactive ? (
        <ul aria-label={listLabel} style={{ ...unseen, listStyle: 'none' }}>
          {pins.map((pin) => (
            <li key={pin.id}>
              <button type="button" onClick={() => void props.onSelect?.(pin.id)}>
                {pin.number ? `${pin.number}. ` : ''}
                {pin.title}
                {pin.time ? `, ${pin.time}` : pin.tag ? `. Planned, ${pin.tag}` : ''}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
