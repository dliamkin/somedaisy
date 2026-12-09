// Roughly where in the world a time zone is.
//
// It is for one thing: where the map for dropping a pin opens when a group has no places yet
// (`pinStart` in src/lib/places.ts). The app never asks where anyone is. The time zone the
// device's clock is set to says which part of the world to start from, and the person moves the
// map from there.
//
// The spot is the city the zone is named after, to the nearest degree, so "America/Chicago" is
// the same spot for someone in Chicago as for someone in Texas. It is worked out on the device
// and is not sent anywhere.
//
// The table is src/lib/zone-spots.json, made by scripts/make-zone-spots.js from the time zone
// database that IANA keeps, which is in the public domain.

import { deviceZone } from './garden-look';
import type { Point } from './places';
import table from './zone-spots.json';

const SPOTS: Record<string, number[] | undefined> = table.spots;

/**
 * Roughly where a time zone such as "Europe/London" is. Null for a zone that is nowhere in
 * particular, such as "UTC", and for one the table does not know.
 */
export function zoneSpot(timeZone: string | null | undefined): Point | null {
  if (typeof timeZone !== 'string' || !Object.prototype.hasOwnProperty.call(SPOTS, timeZone)) return null;
  const spot = SPOTS[timeZone];
  return spot && spot.length === 2 ? { lat: spot[0], lng: spot[1] } : null;
}

/** The part of the world this device's clock is set to. Null when the device will not say, or says a zone with no place. */
export function deviceSpot(): Point | null {
  return zoneSpot(deviceZone());
}
