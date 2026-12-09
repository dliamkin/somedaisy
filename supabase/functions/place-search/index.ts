// SomeDaisy server-side helper: look up a place while its name is being typed.
//
// An idea can have a place. The app asks this helper to search, so the key Geoapify gives us is
// never in the app. Nothing is stored here. The app saves the place that is chosen on the idea,
// as a name, a line saying roughly where, and two numbers (supabase/updates/039-idea-places.sql).
// After that the place is never looked up again.
//
// Deploying: see "Places" in README.md. This is one file on purpose, so it can be pasted into
// the Supabase dashboard's function editor. It needs one secret, GEOAPIFY_API_KEY, set under
// Edge Functions > Secrets in the dashboard. Without it the helper answers that search is off,
// and the app says so.
//
// It does one thing, by POST:
//   * { "query": "park gu", "near": { "lat": 41.39, "lng": 2.17 } } gives up to five places,
//     each with a name, an area and its coordinates. "near" is optional: places closer to it
//     come first. It is the middle of the places the group already has, never where anyone is.
//
// The places come from Geoapify, which works from OpenStreetMap. Its rules, which this helper
// and the app follow together:
//   * Wherever results show, so do "OpenStreetMap" and "Geoapify", each with a link.
//   * Results may be kept, which is what an idea's place is.
//   * The free plan allows so many searches a day, across everyone using the app.
//
// Each person gets a share of the hour. Before calling Geoapify the helper asks the database,
// as the person, whether they are still within it (take_place_search in
// supabase/updates/040-place-search-limit.sql). Until that update has been run there is no
// share, and everything else works as before.
//
// Safety:
//   * Only signed-in people can call it (auth: 'user'). Someone using the app without an email
//     is signed in too.
//   * One person cannot use up the day that Geoapify allows everyone.
//   * It only ever talks to api.geoapify.com.
//   * It passes on a name, an area and coordinates for each place, and nothing else.
//   * Its log says how many places were found, never what was searched for.

import { withSupabase } from 'npm:@supabase/server@^1';

const API = 'https://api.geoapify.com/v1/geocode/autocomplete';
/** The name of the secret that holds the key from Geoapify. */
export const SECRET = 'GEOAPIFY_API_KEY';
/** How many places one search gives. */
const MOST = 5;
/** Search starts at three letters. The app keeps the same limits. */
const QUERY_MIN = 3;
const QUERY_MAX = 80;
const NAME_MAX = 120;
const AREA_MAX = 160;
/** The longest any one part of an area is: a part of town, a town, a state or a country. */
const PART_MAX = 50;
const TIMEOUT_MS = 6000;

/** One place, as the app is given it. `area` is one line saying roughly where, and can be empty. */
export type Found = { name: string; area: string; lat: number; lng: number };

/** Why a search gave nothing: it is not set up, the day's searches are used up, or it failed. */
export type Why = 'off' | 'busy' | 'failed';
/** `mine` goes with "busy" when it is this person's own share of the hour that is used up, not everyone's. */
export type Answer = { places: Found[]; why?: Why; mine?: true };

/** As much of the database client as this helper uses: calling one of the database's functions. */
export type Asker = { rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

/**
 * Whether this person may make one more search in this hour. The database decides and keeps
 * count. When it cannot say (the update has not been run, or it could not be reached), the
 * answer is yes: a count that is not working is no reason for search to stop.
 */
export async function withinShare(client: Asker | null | undefined): Promise<boolean> {
  if (!client) return true;
  try {
    const { data, error } = await client.rpc('take_place_search');
    return error ? true : data !== false;
  } catch {
    return true;
  }
}

/** The words to search for, tidied, or null when there is too little to search for. */
export function cleanQuery(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const words = input.replace(/\s+/g, ' ').trim().slice(0, QUERY_MAX).trim();
  return words.length >= QUERY_MIN ? words : null;
}

const onEarth = (lat: unknown, lng: unknown): boolean =>
  typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** Five decimal places: about a metre on the ground. */
const round5 = (value: number) => Math.round(value * 1e5) / 1e5;

/**
 * Where to look first, or null when the app did not say. It is rounded to two decimal places,
 * about a kilometre: enough to put the right city first, and no more than that is sent on.
 */
export function cleanNear(input: unknown): { lat: number; lng: number } | null {
  const near = input as { lat?: unknown; lng?: unknown } | null;
  if (!near || typeof near !== 'object' || !onEarth(near.lat, near.lng)) return null;
  return { lat: Math.round((near.lat as number) * 100) / 100, lng: Math.round((near.lng as number) * 100) / 100 };
}

/** One line of plain text, no longer than `most`. Empty when there is nothing usable. */
function line(value: unknown, most: number): string {
  if (typeof value !== 'string') return '';
  // Control characters have no place in a name.
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most).trim();
}

type Result = {
  name?: unknown;
  address_line1?: unknown;
  address_line2?: unknown;
  formatted?: unknown;
  suburb?: unknown;
  district?: unknown;
  city?: unknown;
  county?: unknown;
  state?: unknown;
  country?: unknown;
  lat?: unknown;
  lon?: unknown;
};

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * One of Geoapify's results as the app is given it, or null if it has no name or is not a spot
 * on the earth. Geoapify answers either as a list of features, each with its details under
 * "properties", or as a plain list: both are read.
 *
 * The area is put together from the part of town, the town and the country, leaving out
 * whichever of those is the place's own name: "Gràcia, Barcelona, Spain" for a park, and
 * "Catalonia, Spain" for Barcelona itself.
 */
export function placeFrom(result: unknown): Found | null {
  const feature = result as { properties?: unknown; geometry?: { coordinates?: unknown } | null } | null;
  if (!feature || typeof feature !== 'object') return null;
  const r = (feature.properties && typeof feature.properties === 'object' ? feature.properties : feature) as Result;
  const name = line(r.name, NAME_MAX) || line(r.address_line1, NAME_MAX) || line(typeof r.formatted === 'string' ? r.formatted.split(',')[0] : '', NAME_MAX);
  // The numbers are with the details, or failing that with the feature, which gives longitude first.
  const drawn = Array.isArray(feature.geometry?.coordinates) ? (feature.geometry.coordinates as unknown[]) : [];
  const lat = typeof r.lat === 'number' ? r.lat : drawn[1];
  const lng = typeof r.lon === 'number' ? r.lon : drawn[0];
  if (!name || !onEarth(lat, lng)) return null;
  const town = line(r.city, PART_MAX) || line(r.county, PART_MAX);
  // Something in a town is placed by its part of town, the town and the country. A town itself,
  // or anything bigger, is placed by its state and country.
  const wanted = town && !same(town, name) ? [line(r.suburb, PART_MAX) || line(r.district, PART_MAX), town, line(r.country, PART_MAX)] : [line(r.state, PART_MAX), line(r.country, PART_MAX)];
  const parts: string[] = [];
  for (const part of wanted) {
    if (part && !same(part, name) && !parts.some((had) => same(had, part))) parts.push(part);
  }
  // With none of those to go by, the rest of the address as Geoapify writes it.
  const second = line(r.address_line2, AREA_MAX);
  const area = (parts.length > 0 ? parts.join(', ') : same(second, name) ? '' : second).slice(0, AREA_MAX).trim();
  return { name, area, lat: round5(lat as number), lng: round5(lng as number) };
}

/**
 * Search Geoapify. `key` is the key from Geoapify, or nothing when it has not been set. `near`
 * is where to look first, when the app said.
 */
export async function search(query: unknown, near: unknown, key: string | null | undefined, fetcher: typeof fetch = fetch): Promise<Answer> {
  if (!key) return { places: [], why: 'off' };
  const words = cleanQuery(query);
  if (!words) return { places: [] };
  const asked = new URLSearchParams({ text: words, limit: String(MOST), format: 'geojson', apiKey: key });
  const hint = cleanNear(near);
  // Geoapify takes the longitude first.
  if (hint) asked.set('bias', `proximity:${hint.lng},${hint.lat}`);
  const response = await fetcher(`${API}?${asked.toString()}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    // A key Geoapify does not know is the same, to the app, as no key. Too many searches is "busy".
    return { places: [], why: response.status === 401 || response.status === 403 ? 'off' : response.status === 429 ? 'busy' : 'failed' };
  }
  const body = (await response.json()) as { features?: unknown; results?: unknown } | null;
  const results = Array.isArray(body?.features) ? body.features : Array.isArray(body?.results) ? body.results : [];
  const places: Found[] = [];
  for (const result of results) {
    const place = placeFrom(result);
    // The same place given twice, as a building and as its grounds, is shown once.
    if (place && !places.some((had) => same(had.name, place.name) && same(had.area, place.area))) places.push(place);
  }
  return { places: places.slice(0, MOST) };
}

/** The key from Geoapify, from this helper's secrets. Nothing when it has not been set. */
function secret(): string | null {
  const server = (globalThis as { Deno?: { env?: { get?: (name: string) => string | undefined } } }).Deno;
  return server?.env?.get?.(SECRET)?.trim() || null;
}

export default {
  // `ctx.supabase` is the database as the signed-in person, so the count is kept against them.
  fetch: withSupabase({ auth: 'user' }, async (req: Request, ctx?: { supabase?: Asker }) => {
    if (req.method !== 'POST') return Response.json({ places: [] }, { status: 405 });
    let body: { query?: unknown; near?: unknown } | null = null;
    try {
      const sent: unknown = await req.json();
      if (sent && typeof sent === 'object') body = sent as { query?: unknown; near?: unknown };
    } catch {
      // Not JSON: treated as nothing asked.
    }
    const key = secret();
    try {
      // Nothing is counted for a search that would not reach Geoapify anyway.
      if (key && cleanQuery(body?.query) && !(await withinShare(ctx?.supabase))) {
        console.log('search: not made, this person has had their share for the hour');
        const spent: Answer = { places: [], why: 'busy', mine: true };
        return Response.json(spent);
      }
      const answer = await search(body?.query, body?.near, key, fetch);
      console.log(`search: ${answer.places.length} places${answer.why ? `, ${answer.why}` : ''}`);
      return Response.json(answer);
    } catch (e) {
      // Geoapify was slow or could not be reached. The app says to try again. Only the kind of
      // failure is noted: its message could hold the address that was asked for, key and all.
      console.log(`failed: ${e instanceof Error ? e.name : 'unknown'}`);
      const failed: Answer = { places: [], why: 'failed' };
      return Response.json(failed);
    }
  }),
};
