// Looking a place up while its name is being typed.
//
// The places come from Geoapify, which works from OpenStreetMap. The app never talks to
// Geoapify itself: it asks a small server-side helper (supabase/functions/place-search), which
// holds the key. The place that is chosen is saved on the idea as a name, an area and
// coordinates (src/lib/places.ts), and is never looked up again.
//
// Geoapify's rules, which the app follows:
//   * Wherever results show, so do "OpenStreetMap" and "Geoapify", each as a link (`CREDIT`).
//   * The free plan allows a set number of searches a day, across everyone. So a search waits
//     for a pause in the typing, each person has a share of the hour, and what a search found
//     is remembered for the rest of the session.
//
// See docs/MAPS.md, sections 2 and 8.

import { makePlace, onEarth, round5, type Place, type Point } from './places';
import { db } from './supabase';

/** Search starts at this many letters, and stops reading at this many. The helper keeps the same limits. */
export const SEARCH_MIN = 3;
export const SEARCH_MAX = 80;
/** How long the typing has to pause before a search is made, in milliseconds: about a third of a second. */
export const SEARCH_WAIT = 350;
/** The most places one search shows. */
export const MOST_PLACES = 5;

/** A place found by a search. */
export type FoundPlace = Point & { name: string; area: string };

/**
 * Why a search gave nothing: it is not set up, the day's searches are used up for everyone, this
 * person has used up their own share of the hour, or it failed.
 */
export type PlaceTrouble = 'off' | 'busy' | 'limit' | 'failed';

/**
 * What is said for each. The first names the helper on purpose: only whoever looks after the
 * server can put that right.
 */
export const PLACE_SAYS: Record<PlaceTrouble, string> = {
  off: 'Place search is not set up yet. Its helper (place-search) or its key is missing. You can still drop a pin.',
  busy: 'Place search is busy right now. Try again in a while, or drop a pin.',
  limit: 'You have searched for a lot of places in the last hour. Try again later, or drop a pin.',
  failed: "We couldn't search for places. Check your connection and try again, or drop a pin.",
};

/** Said when a search worked and found nothing. */
export const NO_PLACES_FOUND = 'No places found. Try fewer words, or drop a pin.';

/** Where the places come from, which both ask to be said wherever results show. */
export const CREDIT = {
  data: { label: 'OpenStreetMap', link: 'https://www.openstreetmap.org/copyright' },
  search: { label: 'Geoapify', link: 'https://www.geoapify.com/' },
};

/** The words to search for, tidied, or null when there is too little to search for. */
export function cleanPlaceSearch(typed: string): string | null {
  const words = typed.replace(/\s+/g, ' ').trim().slice(0, SEARCH_MAX).trim();
  return words.length >= SEARCH_MIN ? words : null;
}

/**
 * The places in the helper's answer, each checked again here: one with no name, or that is not
 * a spot on the earth, is never shown, whatever the answer says.
 */
export function placesFrom(data: unknown): FoundPlace[] {
  const places = (data as { places?: unknown } | null)?.places;
  if (!Array.isArray(places)) return [];
  const found: FoundPlace[] = [];
  for (const item of places as ({ name?: unknown; area?: unknown; lat?: unknown; lng?: unknown } | null)[]) {
    if (!item || typeof item !== 'object') continue;
    const place = makePlace({ name: item.name, area: item.area, lat: item.lat, lng: item.lng, source: 'search' });
    if (!place || found.some((had) => had.name === place.name && had.area === place.area)) continue;
    found.push({ name: place.name, area: place.area, lat: place.lat, lng: place.lng });
    if (found.length === MOST_PLACES) break;
  }
  return found;
}

/** The place an idea keeps when a found one is chosen. */
export function placeFromFound(found: FoundPlace): Place {
  return { name: found.name, area: found.area, lat: found.lat, lng: found.lng, source: 'search' };
}

/**
 * Where to tell the helper to look first, rounded to two decimal places, which is about a
 * kilometre. That is enough to put the right city first, and it means searches from the same
 * part of a city share what they found.
 */
export function hintFor(near: Point | null | undefined): Point | null {
  if (!near || !onEarth(near.lat, near.lng)) return null;
  return { lat: round5(Math.round(near.lat * 100) / 100), lng: round5(Math.round(near.lng * 100) / 100) };
}

// What each search found, for the rest of the session, so asking for the same words again costs
// nothing. Geoapify allows the app a set number of searches a day, across everyone.
const kept = new Map<string, FoundPlace[]>();

/** Forget what the searches so far found. Only the tests need this. */
export function forgetPlaceSearches(): void {
  kept.clear();
}

/**
 * Search for places. `near` is where to look first: the middle of the places the group already
 * has (`searchHint` in src/lib/places.ts), never where anyone is. Never fails out loud: when the
 * search could not be done, `trouble` says why and there are no places.
 */
export async function searchPlaces(typed: string, near?: Point | null): Promise<{ places: FoundPlace[]; trouble: PlaceTrouble | null }> {
  const words = cleanPlaceSearch(typed);
  if (!words) return { places: [], trouble: null };
  const hint = hintFor(near);
  const key = `${words.toLowerCase()} @${hint ? `${hint.lat},${hint.lng}` : ''}`;
  const before = kept.get(key);
  if (before) return { places: before, trouble: null };
  try {
    const { data, error } = await db().functions.invoke('place-search', { body: hint ? { query: words, near: hint } : { query: words } });
    if (error) {
      // A helper that has not been deployed answers "not found".
      const status = (error as { context?: { status?: unknown } }).context?.status;
      return { places: [], trouble: status === 404 ? 'off' : 'failed' };
    }
    const { why, mine } = (data ?? {}) as { why?: unknown; mine?: unknown };
    // "Busy" with `mine` is this person's own share of the hour, not everyone's.
    if (why === 'busy' && mine === true) return { places: [], trouble: 'limit' };
    if (why === 'off' || why === 'busy' || why === 'failed') return { places: [], trouble: why };
    const places = placesFrom(data);
    kept.set(key, places);
    return { places, trouble: null };
  } catch {
    return { places: [], trouble: 'failed' };
  }
}
