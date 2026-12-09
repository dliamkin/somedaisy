// Where an idea is: its place.
//
// A place is looked up once, when it is added to an idea, and kept as a name and two numbers
// (supabase/updates/039-idea-places.sql). Everything after that is a sum done here, on the device:
// how far one place is from another, the middle of a set of places, which ideas are nearby, and
// the link that hands a place to the phone's own maps app. Nothing is looked up when a place is
// shown.
//
// The rules this keeps (docs/MAPS.md):
//   * A place belongs to an idea, never to a person. Nothing here asks where anyone is.
//   * Directions are the maps app's job. The app hands a place over by a link and draws no
//     routes or travel times of its own.
//   * Every distance is a straight line.

import { Linking, Platform } from 'react-native';

/** How a place was set: found by search, a pin dropped on the map, or read from a pasted map link. */
export type PlaceSource = 'search' | 'pin' | 'link';

/** A point on the earth: degrees north and degrees east. */
export type Point = { lat: number; lng: number };

/** A place, as an idea keeps it. `area` is one line saying roughly where, and can be empty. */
export type Place = Point & { name: string; area: string; source: PlaceSource };

/** The longest name and area a place can have. The database keeps the same limits. */
export const PLACE_NAME_MAX = 120;
export const PLACE_AREA_MAX = 160;

/**
 * Said when a place cannot be saved because the database does not have update 039. It names the
 * update on purpose: only whoever looks after the database can put this right.
 */
export const NO_PLACES = 'A place cannot be saved on an idea yet. The database is missing update 039 (idea places).';

const SOURCES: PlaceSource[] = ['search', 'pin', 'link'];

/** One line of plain text, no longer than `most`. Empty when there is nothing usable. */
function line(value: unknown, most: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, most)
    .trim();
}

/** A number kept to five decimal places, which is about a metre on the ground and plenty for a place. */
export function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}

/** Whether two numbers are a real spot on the earth. */
export function onEarth(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

/**
 * A place, tidied the way it is saved: a name of one line, an area of one line that may be
 * empty, and coordinates to five decimal places. Null when there is no name or the coordinates
 * are not on the earth.
 */
export function makePlace(input: { name: unknown; area?: unknown; lat: unknown; lng: unknown; source: PlaceSource }): Place | null {
  const name = line(input.name, PLACE_NAME_MAX);
  if (!name || !onEarth(input.lat, input.lng)) return null;
  return { name, area: line(input.area, PLACE_AREA_MAX), lat: round5(input.lat as number), lng: round5(input.lng as number), source: input.source };
}

/**
 * An idea's place, read from what the database holds. Null when it has none, or when what is
 * there is not a place the app can show.
 */
export function placeOf(value: unknown): Place | null {
  const place = value as { name?: unknown; area?: unknown; lat?: unknown; lng?: unknown; source?: unknown } | null;
  if (!place || typeof place !== 'object') return null;
  const source = SOURCES.find((s) => s === place.source);
  return source ? makePlace({ name: place.name, area: place.area, lat: place.lat, lng: place.lng, source }) : null;
}

/** Whether two places are the same in every part. */
export function samePlace(one: Place | null, other: Place | null): boolean {
  if (!one || !other) return one === other;
  return one.name === other.name && one.area === other.area && one.lat === other.lat && one.lng === other.lng && one.source === other.source;
}

// ---------- Sums ----------

const EARTH_KM = 6371;
const rad = (degrees: number) => (degrees * Math.PI) / 180;
const deg = (radians: number) => (radians * 180) / Math.PI;

/** How far apart two points are in kilometres, in a straight line over the ground. */
export function distanceKm(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * The middle of a set of points, or null for none. It is worked out on the globe and not as an
 * average of the numbers, so places either side of the date line have their middle between them
 * and not on the far side of the world.
 */
export function middleOf(points: Point[]): Point | null {
  if (points.length === 0) return null;
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += Math.cos(rad(p.lat)) * Math.cos(rad(p.lng));
    y += Math.cos(rad(p.lat)) * Math.sin(rad(p.lng));
    z += Math.sin(rad(p.lat));
  }
  // Points that cancel out exactly, such as two on opposite sides of the earth, have no middle. The first one will do.
  if (Math.hypot(x, y, z) < 1e-9) return { lat: points[0].lat, lng: points[0].lng };
  return { lat: round5(deg(Math.atan2(z, Math.hypot(x, y)))), lng: round5(deg(Math.atan2(y, x))) };
}

/** How far counts as nearby, in kilometres: a short walk. A first guess (docs/MAPS.md, section 12). */
export const NEARBY_KM = 1.5;

/**
 * The things within a distance of a point, nearest first, each with how far it is. `pointOf`
 * says where a thing is, or null for one with no place, which is left out.
 */
export function nearby<T>(from: Point, things: T[], pointOf: (thing: T) => Point | null, km: number = NEARBY_KM): { thing: T; km: number }[] {
  const found: { thing: T; km: number }[] = [];
  for (const thing of things) {
    const at = pointOf(thing);
    if (!at) continue;
    const far = distanceKm(from, at);
    if (far <= km) found.push({ thing, km: far });
  }
  return found.sort((a, b) => a.km - b.km);
}

/**
 * Where to tell place search to look first: the middle of the places on the list the idea is
 * going on, or failing that the middle of every place the group has. A trip keeps a list for
 * each city, and a search for "cathedral" on the Seville list should find Seville's. Null when
 * the group has no places yet, and then search looks everywhere alike.
 */
export function searchHint(ideas: { list_id: string; place?: unknown }[], listId: string | null): Point | null {
  const placed = ideas.map((idea) => ({ listId: idea.list_id, place: placeOf(idea.place) })).filter((idea): idea is { listId: string; place: Place } => idea.place !== null);
  const onList = placed.filter((idea) => idea.listId === listId);
  return middleOf((onList.length > 0 ? onList : placed).map((idea) => idea.place));
}

// ---------- Saying it ----------

const KM_IN_A_MILE = 1.609344;
// Where people measure the road in miles: the United States, the United Kingdom, Liberia and Myanmar.
const MILE_REGIONS = ['US', 'GB', 'LR', 'MM'];

/** Whether a device set to this language and region measures distance in miles: "en-US" does, "en-AU" does not. */
export function milesFor(locale: string | null | undefined): boolean {
  const region = /[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(locale ?? '')?.[1]?.toUpperCase();
  return region ? MILE_REGIONS.includes(region) : false;
}

/** Whether this device measures distance in miles, going by the region it is set to. Kilometres when it cannot be told. */
export function deviceUsesMiles(): boolean {
  try {
    return milesFor(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return false;
  }
}

/**
 * A distance in words: "0.6 km", "12 km", or "0.4 mi" where miles are used. One decimal place
 * under ten, none from there up. Anything too short to say is "under 0.1".
 */
export function distanceWords(km: number, miles: boolean = false): string {
  const unit = miles ? 'mi' : 'km';
  const far = Math.max(0, miles ? km / KM_IN_A_MILE : km);
  if (far < 0.05) return `under 0.1 ${unit}`;
  if (far < 9.95) return `${far.toFixed(1)} ${unit}`;
  return `${Math.round(far)} ${unit}`;
}

/**
 * An area without its country, for where there is little room: "Gothic Quarter, Barcelona" for
 * "Gothic Quarter, Barcelona, Spain". An area of one or two parts is left whole.
 */
export function shortArea(area: string): string {
  const parts = area
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return (parts.length >= 3 ? parts.slice(0, -1) : parts).join(', ');
}

/**
 * The one line a card shows for an idea's place. A place named after its idea would only say the
 * name twice, so then the line says where it is instead: "Gothic Quarter, Barcelona" on the card
 * for "Cathedral of Barcelona". A place with a name of its own shows that name.
 */
export function placeLine(place: Place, title: string): string {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const area = shortArea(place.area);
  return area && same(place.name, title) ? area : place.name;
}

// ---------- Reading a place from a map link ----------

/** What a map link says about a place: where it is and, when the link names it, what it is called. */
export type LinkPlace = Point & { name: string | null };

const NUMBER = '-?\\d{1,3}(?:\\.\\d+)?';
const PAIR = new RegExp(`^\\s*(?:loc:)?(${NUMBER})\\s*,\\s*(${NUMBER})\\s*$`);

/** Two numbers as a spot on the earth, or null. The spot 0, 0 is what a link says when it has no coordinates at all. */
function spot(lat: string | undefined, lng: string | undefined): Point | null {
  if (lat === undefined || lng === undefined) return null;
  const point = { lat: Number(lat), lng: Number(lng) };
  if (!onEarth(point.lat, point.lng) || (point.lat === 0 && point.lng === 0)) return null;
  return { lat: round5(point.lat), lng: round5(point.lng) };
}

/** "41.4145,2.1527" as a spot, or null for anything else. */
function pair(value: string | null | undefined): Point | null {
  const found = PAIR.exec(value ?? '');
  return found ? spot(found[1], found[2]) : null;
}

/** Whether a site is a map: the only kind of link a place is read from. */
function mapSite(url: URL): boolean {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.toLowerCase();
  if (/^maps\.google\.[a-z.]{2,6}$/.test(host)) return true;
  if (/^google\.[a-z.]{2,6}$/.test(host)) return path === '/maps' || path.startsWith('/maps/');
  if (host === 'maps.apple.com') return true;
  if (host === 'openstreetmap.org' || host === 'osm.org') return true;
  if (host === 'waze.com' || host === 'ul.waze.com') return true;
  if (host === 'bing.com') return path.startsWith('/maps');
  return false;
}

/** A name from a link, as one line, or null when there is none or it is only numbers. */
function linkName(value: string | null | undefined): string | null {
  if (!value || pair(value)) return null;
  let words = value.replace(/\+/g, ' ');
  try {
    words = decodeURIComponent(words);
  } catch {
    // Left as it is: a name with a stray percent sign in it.
  }
  const name = line(words, PLACE_NAME_MAX);
  return name && !/^[\d\s.,;:+-]+$/.test(name) ? name : null;
}

/**
 * Read a place from a map link, when the link carries coordinates in its address. Links copied
 * from a maps app often do. Null when it is not a link to a map, or nothing can be read from it:
 * then it is just a link.
 *
 * The forms it knows, in the order they are trusted:
 *   * "!3d41.4145!4d2.1527": Google's own note of exactly where the place is.
 *   * "q=", "query=", "ll=", "sll=", "center=", "coordinate=", "destination=", "daddr=" or
 *     "cp=" with two numbers, and "mlat=" with "mlon=".
 *   * "@41.4145,2.1527": the middle of the map in a Google link.
 *   * "#map=17/41.4145/2.1527": the middle of the map in an OpenStreetMap link.
 *
 * A short share link says nothing itself. It has to be followed first, which the link-preview
 * helper does: pass the address it ended up at.
 */
export function placeFromLink(link: string | null | undefined): LinkPlace | null {
  let url: URL;
  try {
    url = new URL((link ?? '').trim());
  } catch {
    return null;
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !mapSite(url)) return null;
  const asked = url.searchParams;
  const whole = url.toString();

  let at: Point | null = null;
  const exact = new RegExp(`!3d(${NUMBER})!4d(${NUMBER})`).exec(whole);
  if (exact) at = spot(exact[1], exact[2]);
  for (const key of ['q', 'query', 'll', 'sll', 'center', 'coordinate', 'destination', 'daddr']) {
    at ??= pair(asked.get(key));
  }
  // Bing writes its pair with a tilde between the numbers. Waze writes "ll.41.4,2.15" for where to go.
  at ??= pair(asked.get('cp')?.replace('~', ','));
  at ??= pair(asked.get('to')?.replace(/^ll\./, ''));
  if (asked.has('mlat') && asked.has('mlon')) at ??= pair(`${asked.get('mlat')},${asked.get('mlon')}`);
  const centred = new RegExp(`/@(${NUMBER}),(${NUMBER})(?:[,/?]|$)`).exec(url.pathname);
  if (centred) at ??= spot(centred[1], centred[2]);
  const mapped = new RegExp(`map=\\d+(?:\\.\\d+)?/(${NUMBER})/(${NUMBER})`).exec(url.hash);
  if (mapped) at ??= spot(mapped[1], mapped[2]);
  if (!at) return null;

  // The name: Google writes it into the path ("/maps/place/Park+Güell/"). Apple gives "name=", or "q=" beside "ll=".
  const inPath = /\/maps\/(?:place|search)\/([^/@]+)/.exec(url.pathname)?.[1];
  const name = linkName(inPath) ?? linkName(asked.get('name')) ?? linkName(asked.get('q')) ?? linkName(asked.get('query'));
  return { ...at, name };
}

/** What a place read from a link is called when neither the link nor the idea has a name to give it. */
export const PLACE_FROM_LINK = 'Place from the map link';

/**
 * The place an idea gets from the link in its link box, or null when the link says nothing about
 * one. `landed` is where the link ended up, for a short link that had to be followed (see
 * `fetchPreview` in `src/lib/preview.ts`). The place is named by the link when the link names
 * it, and after the idea otherwise. Its area is left empty: a link does not say.
 */
export function placeForLink(link: string | null | undefined, landed: string | null | undefined, title: string): Place | null {
  const read = placeFromLink(link) ?? placeFromLink(landed);
  if (!read) return null;
  return makePlace({ name: read.name ?? (title.trim() || PLACE_FROM_LINK), area: '', lat: read.lat, lng: read.lng, source: 'link' });
}

// ---------- Dropping a pin ----------

/** How far in the map has to be before a pin can be dropped: close enough that the spot under the pin is one place and not a whole town. */
export const PIN_ZOOM_MIN = 12;

/** How far in the map opens when all there is to go on is the device's time zone: a part of the world, a few countries wide. */
export const ZONE_ZOOM = 3;

/**
 * Where the map opens for dropping a pin, and how far in. On the place the idea had, if it had
 * one, close enough to nudge. Otherwise on the middle of the places the group already has, far
 * enough out to find the way from there.
 *
 * A group with no places yet gives nothing to go on, and the app never asks where anyone is. So
 * the map opens on `zone`: the part of the world the device's clock is set to (`deviceSpot` in
 * src/lib/zone-spots.ts), far enough out to show a few countries. That is nearer than the whole
 * world, which is what is left when the device will not say.
 */
export function pinStart(had: Point | null | undefined, near: Point | null | undefined, zone?: Point | null): Point & { zoom: number } {
  if (had && onEarth(had.lat, had.lng)) return { lat: had.lat, lng: had.lng, zoom: 16 };
  if (near && onEarth(near.lat, near.lng)) return { lat: near.lat, lng: near.lng, zoom: 13 };
  if (zone && onEarth(zone.lat, zone.lng)) return { lat: zone.lat, lng: zone.lng, zoom: ZONE_ZOOM };
  return { lat: 25, lng: 10, zoom: 1 };
}

/** Whether the map is close enough for the pin to mean one spot. */
export function canDropPin(zoom: number | null | undefined): boolean {
  return typeof zoom === 'number' && zoom >= PIN_ZOOM_MIN;
}

/**
 * The place a dropped pin makes: the name the person typed and the spot under the pin. It has no
 * area, since nothing is looked up for it. Null without a name, or for a spot that is not on the
 * earth.
 */
export function pinPlace(name: string, spot: Point | null | undefined): Place | null {
  if (!spot) return null;
  // A map can be slid round the world more than once, and then counts its degrees past 180.
  const lng = ((((spot.lng + 180) % 360) + 360) % 360) - 180;
  return makePlace({ name, area: '', lat: spot.lat, lng, source: 'pin' });
}

/** How far a pin can be moved and still be in the area its place had, in kilometres. */
export const SAME_AREA_KM = 1;

/**
 * A place after its pin has been moved by hand ("Move the pin"): the spot now under the pin and
 * the name typed there. Nothing is looked up for it, so the line saying roughly where the place
 * is can only be kept or dropped. It is kept when the pin moved no farther than `SAME_AREA_KM`,
 * which is putting it on the right door or the right end of a park. Farther than that the line
 * may no longer be true, so the place has none, like any dropped pin.
 *
 * A pin left within a few metres of where it was has not been moved: the place stays as it was,
 * with the name typed. Null without a name, or for a spot that is not on the earth.
 */
export function movedPlace(was: Place, name: string, spot: Point | null | undefined): Place | null {
  const dropped = pinPlace(name, spot);
  if (!dropped) return null;
  const far = distanceKm(was, dropped);
  if (far < 0.003) return makePlace({ ...was, name });
  return far <= SAME_AREA_KM ? { ...dropped, area: was.area } : dropped;
}

// ---------- Handing a place to the maps app ----------

/**
 * Which kind of link suits where the app is running: "android" for the Android app, which can
 * hand a place straight to whichever maps app the phone uses; "apple" for an iPhone or iPad, in
 * the app or in a browser, where Apple Maps is the kinder default; and "web" for everything else.
 */
export type MapsKind = 'android' | 'apple' | 'web';

/** `os` is what the app is running as, and `agent` is how a browser describes itself. */
export function mapsKind(os: string, agent?: string | null): MapsKind {
  if (os === 'android') return 'android';
  if (os === 'ios') return 'apple';
  return /iPhone|iPad|iPod/i.test(agent ?? '') ? 'apple' : 'web';
}

const coordinates = (place: Point) => `${round5(place.lat)},${round5(place.lng)}`;

/**
 * The link that opens a place on Google Maps, on any device and with no key: Google's "Maps
 * URLs". It is the coordinates alone. Google's format has no way to put a name beside them, and
 * searching by the name instead could open the wrong place.
 */
export function googleMapsLink(place: Point): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coordinates(place))}`;
}

/**
 * The links to try, in order, for opening a place in a maps app. Each is the coordinates, with
 * the place's name as its label wherever the format has room for one:
 *
 *   * Android: "geo:0,0?q=41.4145,2.1527(Park Güell)", which the phone's own maps app opens with
 *     the name under the pin. Then Google's web link, for a phone with no maps app.
 *   * Apple: "https://maps.apple.com/place?coordinate=41.4145,2.1527&name=Park Güell".
 *   * Anywhere else: Google's web link.
 */
export function mapsLinks(place: Point & { name?: string | null }, kind: MapsKind): string[] {
  const at = coordinates(place);
  // Brackets would end the label early, so a name gives them up.
  const label = line(place.name ?? '', PLACE_NAME_MAX)
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (kind === 'android') return [`geo:0,0?q=${at}${label ? `(${encodeURIComponent(label)})` : ''}`, googleMapsLink(place)];
  if (kind === 'apple') return [`https://maps.apple.com/place?coordinate=${at}${label ? `&name=${encodeURIComponent(label)}` : ''}`];
  return [googleMapsLink(place)];
}

/**
 * Open a place in the phone's maps app, or on a maps website. It costs nothing and needs no key:
 * the place is handed over by a link, and what happens next is the maps app's business.
 */
export function openInMaps(place: Point & { name?: string | null }): void {
  const agent = Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.userAgent : null;
  const links = mapsLinks(place, mapsKind(Platform.OS, agent));
  // A phone with no maps app is tried with the next link. Nothing opening at all is not worth an error on the screen.
  links.reduce<Promise<unknown>>((tried, link) => tried.catch(() => Linking.openURL(link)), Promise.reject(new Error('Not tried yet'))).catch(() => {});
}

// ---------- Handing a day's stops to the maps app ----------

/**
 * How many stops one link can carry. Google's link takes a start, an end and stops between: three
 * between in a phone's browser, and nine anywhere else.
 */
export const ROUTE_STOPS = { phoneBrowser: 5, elsewhere: 11 };

/** Whether a browser that describes itself this way is a phone's or a tablet's. */
export function phoneBrowser(os: string, agent?: string | null): boolean {
  return os === 'web' && /Android|iPhone|iPad|iPod|Mobile/i.test(agent ?? '');
}

/**
 * The link that opens a run of stops as one route in a maps app, in the order given: Google's
 * "Maps URLs" directions link, which needs no key. The route starts at the first stop and ends
 * at the last, so it is the way between the stops and says nothing of where anyone is. The maps
 * app works out the roads and the time. The app never does.
 *
 * `carried` is how many of the stops fit: a link holds only so many, and the rest are left off
 * its end. Null for fewer than two stops, which is a place and not a route (see `mapsLinks`).
 */
export function routeLink(stops: Point[], narrow: boolean): { link: string; carried: number } | null {
  const fit = stops.slice(0, narrow ? ROUTE_STOPS.phoneBrowser : ROUTE_STOPS.elsewhere);
  if (fit.length < 2) return null;
  const between = fit.slice(1, -1).map(coordinates).join('|');
  const asked = [`origin=${encodeURIComponent(coordinates(fit[0]))}`, `destination=${encodeURIComponent(coordinates(fit[fit.length - 1]))}`, ...(between ? [`waypoints=${encodeURIComponent(between)}`] : [])];
  return { link: `https://www.google.com/maps/dir/?api=1&${asked.join('&')}`, carried: fit.length };
}

/** How many of a run's stops "Open in Maps" can carry where the app is running now. */
export function routeRoom(): number {
  const agent = Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.userAgent : null;
  return phoneBrowser(Platform.OS, agent) ? ROUTE_STOPS.phoneBrowser : ROUTE_STOPS.elsewhere;
}

/**
 * Open a run of stops in a maps app, in order: one place as a place, more as one route. Like
 * `openInMaps`, it hands over a link and nothing else.
 */
export function openRoute(stops: (Point & { name?: string | null })[]): void {
  if (stops.length === 0) return;
  const route = routeLink(stops, routeRoom() === ROUTE_STOPS.phoneBrowser);
  if (!route) {
    openInMaps(stops[0]);
    return;
  }
  Promise.resolve(Linking.openURL(route.link)).catch(() => {});
}
