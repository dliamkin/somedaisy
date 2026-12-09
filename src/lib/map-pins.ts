// A group's ideas as pins on a map: which ideas are on it, what each pin looks like, and which
// pins are drawn as one when the map is zoomed out. All of it is worked out here from the places
// the ideas already keep (src/lib/places.ts). Nothing is looked up when a map is viewed.
//
// The map itself is drawn in src/map/ and shown through src/components/map-view.tsx. This file
// has no map in it, so it can be tested.
//
// See docs/MAPS.md, section 5.

import type { Idea } from './data';
import { lookFor } from './looks';
import { distanceKm, NEARBY_KM, placeOf, type Place, type Point } from './places';
import { daysFromToday, spanState, startsAnytime, timeLabel, WEEKDAYS } from './plans';

/** One idea on the map. */
export type MapPin = Point & {
  /** The idea's id. */
  id: string;
  title: string;
  /** The colour of the idea's list, which its petals take. */
  color: string;
  /** The idea has a date. Its pin is ringed, and tagged with its day. */
  planned: boolean;
  /** The words on a planned pin's tag: "Today 7 PM", "Tomorrow", "Thu 10". Null when it has no date. */
  tag: string | null;
  /**
   * How it is drawn when one day is on show, where it is not a daisy: "stop" for one of that
   * day's plans, a numbered pin in the button colour, and "dot" for an idea that is not part of
   * the day, a small faded dot in its list's colour. "done" is something the group did, on the
   * map of where it has been: a green pin with a tick.
   */
  kind?: 'stop' | 'dot' | 'done';
  /** A stop's number in the day, and its time, which is written beside it. */
  number?: number;
  time?: string | null;
  /** A stop whose time has gone by: it is drawn fainter. */
  faded?: boolean;
  /** Ringed to be found, without being planned: a someday idea offered for a stretch of free time. */
  marked?: boolean;
};

/** A list, as far as a pin needs to know it. */
type PinList = { id: string; name?: string | null; icon?: string | null; color?: string | null };

/** An idea with the place it has. */
export type Placed<I extends Pick<Idea, 'id' | 'list_id' | 'place'> = Idea> = { idea: I; place: Place };

/**
 * A group's ideas, split into those with a place, which are on the map, and those without.
 * `hidden` is the lists that are filtered out: their ideas are in neither.
 */
export function mapIdeas<I extends Pick<Idea, 'id' | 'list_id' | 'place'>>(ideas: I[], hidden: ReadonlySet<string> = new Set()): { placed: Placed<I>[]; unplaced: I[] } {
  const placed: Placed<I>[] = [];
  const unplaced: I[] = [];
  for (const idea of ideas) {
    if (hidden.has(idea.list_id)) continue;
    const place = placeOf(idea.place);
    if (place) placed.push({ idea, place });
    else unplaced.push(idea);
  }
  return { placed, unplaced };
}

/** Whether any of these ideas has a place: when one does, the group's page offers the map. */
export function hasPlaces(ideas: Pick<Idea, 'place'>[]): boolean {
  return ideas.some((idea) => placeOf(idea.place) !== null);
}

/**
 * The words on a planned pin's tag: its day, and its time when the day is today. "Today 7 PM",
 * "Tomorrow", "Thu 10". A plan of several days that has begun says "Today" until it is over, and
 * one that starts "Anytime" has no time to say.
 */
export function planTag(start: string, until: string | null | undefined, now: Date): string {
  const day = new Date(start);
  const off = daysFromToday(day, now);
  if (off === 0) return startsAnytime(start, until) ? 'Today' : `Today ${timeLabel(day)}`;
  if (off < 0 && spanState(start, until, now).state === 'on') return 'Today';
  if (off === 1) return 'Tomorrow';
  return `${WEEKDAYS[day.getDay()]} ${day.getDate()}`;
}

/** The pins for ideas that have places. `lists` is every list of the group in its usual order, which decides a list's colour. */
export function toPins(placed: Placed<Pick<Idea, 'id' | 'list_id' | 'place' | 'title' | 'planned_for' | 'planned_until'>>[], lists: PinList[], now: Date): MapPin[] {
  return placed.map(({ idea, place }) => {
    const at = lists.findIndex((l) => l.id === idea.list_id);
    return {
      id: idea.id,
      title: idea.title,
      lat: place.lat,
      lng: place.lng,
      color: lookFor(at === -1 ? null : lists[at], Math.max(0, at)).color,
      planned: Boolean(idea.planned_for),
      tag: idea.planned_for ? planTag(idea.planned_for, idea.planned_until, now) : null,
    };
  });
}

// ---------- Pins close together ----------

/** How wide the whole world is at zoom 0, in dots, the way the map counts it. It doubles with each zoom. */
const WORLD = 512;
/** The furthest north and south the map's flat picture of the world reaches. */
const MOST_LAT = 85.051129;

/** Where a point is on the map's flat picture of the world at a zoom, in dots from its top left corner. */
export function worldSpot(point: Point, zoom: number): { x: number; y: number } {
  const size = WORLD * 2 ** zoom;
  const lat = Math.max(-MOST_LAT, Math.min(MOST_LAT, point.lat));
  const sin = Math.sin((lat * Math.PI) / 180);
  return { x: ((point.lng + 180) / 360) * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
}

/** The other way: the point on the earth at a spot on that flat picture. */
export function pointAt(spot: { x: number; y: number }, zoom: number): Point {
  const size = WORLD * 2 ** zoom;
  const n = Math.PI - (2 * Math.PI * spot.y) / size;
  return { lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lng: (spot.x / size) * 360 - 180 };
}

/** How close two pins have to be on the screen, in dots, to be drawn as one. */
export const CLUSTER_REACH = 38;

/**
 * What is drawn at one spot on the map: one idea's pin, or several ideas that are too close
 * together to tell apart at this zoom, drawn as one daisy with a count.
 */
export type Spot = Point & {
  /** Stays the same for as long as the same ideas are in it, so a pin on the map is not redrawn for nothing. */
  key: string;
  pins: MapPin[];
  /** The colour of its petals: the idea's list, or for several the list most of them belong to. */
  color: string;
};

/** The colour most of these pins have. When two are level, the one met first. */
function mostColor(pins: MapPin[]): string {
  const counts = new Map<string, number>();
  for (const pin of pins) counts.set(pin.color, (counts.get(pin.color) ?? 0) + 1);
  let best = pins[0]?.color ?? '';
  for (const [color, count] of counts) if (count > (counts.get(best) ?? 0)) best = color;
  return best;
}

/**
 * The pins as they are drawn at a zoom: those within reach of each other on the screen become
 * one spot. The pin of the idea that is open (`alone`) always stands by itself, so it is never
 * lost inside a count. Things the group did gather the same way.
 *
 * The pins are taken in a fixed order, north to south, so the same pins at the same zoom always
 * gather the same way. With `apart`, nothing is gathered at all.
 */
export function gather(pins: MapPin[], zoom: number, alone: string | null = null, reach: number = CLUSTER_REACH, apart: boolean = false): Spot[] {
  const ordered = [...pins].sort((a, b) => b.lat - a.lat || a.lng - b.lng || a.id.localeCompare(b.id));
  const groups: { x: number; y: number; pins: MapPin[]; single: boolean }[] = [];
  for (const pin of ordered) {
    const at = worldSpot(pin, zoom);
    // With one day on show nothing is gathered: a day's stops are each wanted by number, and the dots are small enough to sit side by side.
    if (apart || pin.kind === 'stop' || pin.kind === 'dot' || pin.id === alone) {
      groups.push({ ...at, pins: [pin], single: true });
      continue;
    }
    const near = groups.find((g) => !g.single && Math.hypot(g.x - at.x, g.y - at.y) <= reach);
    if (!near) {
      groups.push({ ...at, pins: [pin], single: false });
      continue;
    }
    // The spot moves to the middle of what it holds.
    const n = near.pins.length;
    near.x = (near.x * n + at.x) / (n + 1);
    near.y = (near.y * n + at.y) / (n + 1);
    near.pins.push(pin);
  }
  return groups.map((g) => {
    const where = g.pins.length === 1 ? { lat: g.pins[0].lat, lng: g.pins[0].lng } : pointAt(g, zoom);
    return { key: g.pins.map((p) => p.id).sort().join('+'), lat: where.lat, lng: where.lng, pins: g.pins, color: mostColor(g.pins) };
  });
}

/** The zoom the pins are gathered at: half steps, so pins do not regroup with every nudge of the map. */
export function gatherZoom(zoom: number): number {
  return Math.round(zoom * 2) / 2;
}

/** The box that holds a set of points, or null for none: its south-west and north-east corners. */
export function boundsOf(points: Point[]): { south: number; west: number; north: number; east: number } | null {
  if (points.length === 0) return null;
  let south = 90;
  let north = -90;
  let west = 180;
  let east = -180;
  for (const p of points) {
    south = Math.min(south, p.lat);
    north = Math.max(north, p.lat);
    west = Math.min(west, p.lng);
    east = Math.max(east, p.lng);
  }
  return { south, west, north, east };
}

/** Room at each edge of a map, in dots: what floats over it at the top, and the sheet at the bottom. */
export type MapRoom = { top: number; bottom: number; left: number; right: number };

/**
 * What to ask a fit for, so that the room left clear comes to `want`.
 *
 * The map counts the room it already keeps clear, which is what it was last moved with when a pin
 * was chosen, on top of whatever a fit asks for. So what it keeps is taken off first. Without
 * this a fit made after a pin has been chosen counts the sheet twice: it stops far too far out,
 * or does not move at all. An edge can come out below nothing, when the map keeps more than is
 * wanted now. That is right: the two still add up to what is wanted.
 */
export function roomToAsk(want: MapRoom, kept: Partial<MapRoom>): MapRoom {
  return {
    top: want.top - (kept.top ?? 0),
    bottom: want.bottom - (kept.bottom ?? 0),
    left: want.left - (kept.left ?? 0),
    right: want.right - (kept.right ?? 0),
  };
}

// ---------- What the sheet says ----------

/** "27 ideas on the map", "1 idea on the map", or that there are none yet. */
export function onMapWords(placed: number): string {
  if (placed === 0) return 'No ideas on the map yet';
  return placed === 1 ? '1 idea on the map' : `${placed} ideas on the map`;
}

/** "4 ideas have no place yet", or null when every idea has one. */
export function noPlaceWords(unplaced: number): string | null {
  if (unplaced === 0) return null;
  return unplaced === 1 ? '1 idea has no place yet' : `${unplaced} ideas have no place yet`;
}

/**
 * The other ideas within a short walk of one idea, nearest first. For the idea's page, which
 * says how many there are, and for its small map, which shows them.
 */
export function ideasNearby<I extends Pick<Idea, 'id' | 'list_id' | 'place'>>(of: { id: string; place: Place }, placed: Placed<I>[], km: number = NEARBY_KM): Placed<I>[] {
  return placed
    .filter((other) => other.idea.id !== of.id)
    .map((other) => ({ other, far: distanceKm(of.place, other.place) }))
    .filter((found) => found.far <= km)
    .sort((a, b) => a.far - b.far)
    .map((found) => found.other);
}

/** "2 more ideas are a short walk from here", or null when there are none. */
export function nearbyWords(count: number): string | null {
  if (count === 0) return null;
  return count === 1 ? '1 more idea is a short walk from here' : `${count} more ideas are a short walk from here`;
}

/** What the sheet says beside an idea's votes: who is still to answer, as a number, or that everyone is in. Null when there is nothing to say. */
export function waitingWords(waiting: number, allIn: boolean, members: number): string | null {
  if (allIn) return members === 2 ? 'Both in' : "Everyone's in";
  return waiting > 0 ? `Waiting on ${waiting}` : null;
}

/** The line under an idea's name on the map's sheet: where it is, then who added it. */
export function sheetLine(where: string, adder: string): string {
  return `${where} · Added by ${adder}`;
}

/**
 * What the button that chooses lists says: "All lists", the one list's name when only one is
 * showing, how many of them otherwise, and "No lists" when every one has been left off.
 */
export function filterWords(lists: { id: string; name: string }[], hidden: ReadonlySet<string>): string {
  const showing = lists.filter((l) => !hidden.has(l.id));
  if (showing.length === lists.length) return 'All lists';
  if (showing.length === 0) return 'No lists';
  if (showing.length === 1) return showing[0].name;
  return `${showing.length} of ${lists.length} lists`;
}

/** How far in a small map of one place is when it has nothing else to show, and the furthest out it goes to show what is near. */
export const SMALL_MAP_ZOOM = 14.5;
export const SMALL_MAP_WIDEST = 11.5;

/**
 * How far in a small map should be to show a place in its middle with the places near it still
 * inside its edges. `size` is the map's, in dots. It is as close as fits them all, never closer
 * than a small map usually is, and never so far out that the streets are lost: a place too far
 * off to fit at that is left outside.
 */
export function zoomToShow(middle: Point, others: Point[], size: { width: number; height: number }): number {
  // Room kept at each edge, so a pin that is just inside is drawn whole.
  const halfWide = Math.max(20, size.width / 2 - 26);
  const halfTall = Math.max(20, size.height / 2 - 34);
  const at = worldSpot(middle, 0);
  let zoom = SMALL_MAP_ZOOM;
  for (const other of others) {
    const there = worldSpot(other, 0);
    const across = Math.abs(there.x - at.x);
    const down = Math.abs(there.y - at.y);
    if (across > 0) zoom = Math.min(zoom, Math.log2(halfWide / across));
    if (down > 0) zoom = Math.min(zoom, Math.log2(halfTall / down));
  }
  return Math.max(SMALL_MAP_WIDEST, Math.round(zoom * 10) / 10);
}
