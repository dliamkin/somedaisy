// Where a group has been: the things it did that have a place, as pins on the map, and what the
// sheet under the map says about them. A done idea keeps its place, and that is all this is
// worked out from. Nothing is looked up to show it. A done thing that was deleted is not here:
// its idea is gone, and its place went with it.
//
// The map itself is drawn in src/map/ and shown through src/components/map-view.tsx. This file
// has no map in it, so it can be tested.
//
// See docs/MAPS.md, section 7.

import type { Idea } from './data';
import { lookFor } from './looks';
import { mapIdeas, type MapPin, type Placed } from './map-pins';
import { distanceKm, shortArea, type Place } from './places';
import { dayLabel } from './plans';

/** A thing a group did, as far as the map needs to know it. */
export type DoneThing = Pick<Idea, 'id' | 'list_id' | 'place' | 'title'> & { done_at: string };

/** A list, as far as a pin needs to know it. */
type PinList = { id: string; name?: string | null; icon?: string | null; color?: string | null };

/**
 * The things a group did that have a place, most recently done first, and how many have no
 * place and so are not on the map.
 */
export function doneOnMap<I extends DoneThing>(done: I[]): { placed: Placed<I>[]; unplaced: number } {
  const { placed, unplaced } = mapIdeas(done);
  placed.sort((a, b) => new Date(b.idea.done_at).getTime() - new Date(a.idea.done_at).getTime() || a.idea.id.localeCompare(b.idea.id));
  return { placed, unplaced: unplaced.length };
}

/**
 * The pins for the things a group did: each a green pin with a tick. Ones close together are
 * drawn as one with a count, like ideas. `lists` is every list of the group in its usual order,
 * which decides the colour a thing's row has on the sheet.
 */
export function donePins(placed: Placed<DoneThing>[], lists: PinList[]): MapPin[] {
  return placed.map(({ idea, place }) => {
    const at = lists.findIndex((l) => l.id === idea.list_id);
    return {
      id: idea.id,
      title: idea.title,
      lat: place.lat,
      lng: place.lng,
      color: lookFor(at === -1 ? null : lists[at], Math.max(0, at)).color,
      planned: false,
      tag: null,
      kind: 'done' as const,
    };
  });
}

// ---------- Towns ----------

/** How near a place with no town to go by must be to one that has one, to be counted in that town. In kilometres, in a straight line. */
export const SAME_TOWN_KM = 5;
/** How near a place named after a town must be to something in that town to be taken for the town itself. */
export const TOWN_ITSELF_KM = 50;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The town an area names: the part before its country. "Barcelona" for "Gràcia, Barcelona,
 * Spain" and for "Barcelona, Spain". Null for an area of one part, which is only a country, and
 * for no area at all, which is what a dropped pin has.
 */
export function townOf(area: string): string | null {
  const parts = area
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : null;
}

/**
 * The town each place is in, in the order the places are given, or null where it cannot be
 * worked out.
 *
 * A place's own area says, when it has one. Two more are worked out from the places round them:
 *
 *   * A place that is itself a town the others are in. "Barcelona" has the area "Catalonia,
 *     Spain", and is in Barcelona all the same when something close by is.
 *   * A place with no area, such as a dropped pin. It takes the town of the nearest place that
 *     has one, when that is a short way off.
 */
export function townsOf(places: Place[]): (string | null)[] {
  const said = places.map((place) => townOf(place.area));
  // One spelling for each town: the first one met.
  const known: string[] = [];
  for (const town of said) if (town && !known.some((had) => sameName(had, town))) known.push(town);
  const within = (i: number, town: string, km: number) => places.some((other, j) => j !== i && said[j] !== null && sameName(said[j] as string, town) && distanceKm(places[i], other) <= km);

  const named = places.map((place, i) => {
    const itself = known.find((town) => sameName(town, place.name) && within(i, town, TOWN_ITSELF_KM));
    if (itself) return itself;
    const town = said[i];
    return town ? (known.find((had) => sameName(had, town)) ?? town) : null;
  });

  return named.map((town, i) => {
    if (town) return town;
    let nearest: string | null = null;
    let reach = SAME_TOWN_KM;
    for (let j = 0; j < places.length; j++) {
      const there = named[j];
      if (!there) continue;
      const far = distanceKm(places[i], places[j]);
      if (far <= reach) {
        nearest = there;
        reach = far;
      }
    }
    return nearest;
  });
}

/**
 * The towns a group has done things in, each once, in the order they are met. Null when the
 * town of any one thing cannot be worked out: then how many there are cannot be said.
 */
export function doneTowns(towns: (string | null)[]): string[] | null {
  const found: string[] = [];
  for (const town of towns) {
    if (!town) return null;
    if (!found.includes(town)) found.push(town);
  }
  return found;
}

// ---------- What the sheet says ----------

/**
 * "11 things done in 3 cities". One town is named instead of counted: "4 things done in
 * Barcelona". When the towns cannot be worked out the second half is left off: "11 things done".
 */
export function doneWords(count: number, towns: string[] | null): string {
  if (count === 0) return 'Nothing done on the map yet';
  const things = count === 1 ? '1 thing done' : `${count} things done`;
  if (!towns || towns.length === 0) return things;
  return towns.length === 1 ? `${things} in ${towns[0]}` : `${things} in ${towns.length} cities`;
}

/** "Done today", "Done yesterday", "Done Sat 12 Jun": the words "Things we did" uses. */
export function doneDayWords(doneAt: string, now: Date): string {
  const day = dayLabel(new Date(doneAt), now);
  return `Done ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day}`;
}

/** The line under a done thing's name: its town and the day it was done, "Barcelona · Sat 12 Jun". Only the day when its town is not known. */
export function doneLine(town: string | null, doneAt: string, now: Date): string {
  const day = dayLabel(new Date(doneAt), now);
  return town ? `${town} · ${day}` : day;
}

/**
 * Where a done thing was, for its own sheet: the place's name and the part of town it is in,
 * "La Carbonería · Casco Antiguo, Seville". A place named after the thing would only say the
 * name twice, so then it is the part of town alone.
 */
export function doneWhere(place: Place, title: string): string {
  const area = shortArea(place.area);
  if (sameName(place.name, title)) return area || place.name;
  return area ? `${place.name} · ${area}` : place.name;
}

/** How many of the most recent things the sheet lists. The rest are on "Things we did". */
export const MOST_RECENT = 3;

/** One done thing as a row on the sheet. `color` is its list's. */
export type DoneRow = { id: string; title: string; line: string; color: string };

/**
 * The most recent few things done, as rows for the sheet. `placed` is most recent first, as
 * `doneOnMap` gives it, and `towns` is the town of each, in the same order.
 */
export function recentDone(placed: Placed<DoneThing>[], towns: (string | null)[], lists: PinList[], now: Date, most: number = MOST_RECENT): DoneRow[] {
  return placed.slice(0, most).map(({ idea }, i) => {
    const at = lists.findIndex((l) => l.id === idea.list_id);
    return { id: idea.id, title: idea.title, line: doneLine(towns[i] ?? null, idea.done_at, now), color: lookFor(at === -1 ? null : lists[at], Math.max(0, at)).color };
  });
}

/** What the sheet says about the things done that have no place, or null when every one has. */
export function noPlaceDoneWords(count: number): string | null {
  if (count === 0) return null;
  return count === 1 ? '1 more thing you did has no place, so it is not on the map.' : `${count} more things you did have no place, so they are not on the map.`;
}
