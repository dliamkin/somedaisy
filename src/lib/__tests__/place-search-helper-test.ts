// Tests for the server-side helper in supabase/functions/place-search/index.ts. It runs on
// Supabase, not in the app, but its rules are plain functions that can be checked here. The
// Supabase wrapper it imports only exists on the server, so it is replaced.

jest.mock('npm:@supabase/server@^1', () => ({ withSupabase: (_options: unknown, handler: unknown) => handler }), { virtual: true });

type Found = { name: string; area: string; lat: number; lng: number };
type Fetcher = (url: string, init?: { headers?: Record<string, string> }) => Promise<Response>;
type Asker = { rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
type Helper = {
  SECRET: string;
  cleanQuery: (input: unknown) => string | null;
  cleanNear: (input: unknown) => { lat: number; lng: number } | null;
  placeFrom: (result: unknown) => Found | null;
  search: (query: unknown, near: unknown, key: string | null | undefined, fetcher: Fetcher) => Promise<{ places: Found[]; why?: string }>;
  withinShare: (client: Asker | null | undefined) => Promise<boolean>;
  default: { fetch: (req: Request, ctx?: { supabase?: Asker }) => Promise<Response> };
};
const helper = jest.requireActual<Helper>('../../../supabase/functions/place-search/index');
const { cleanQuery, cleanNear, placeFrom, search, withinShare } = helper;

/** One of Geoapify's results, the way it sends them: a feature, with the details under "properties". */
const feature = (change: Record<string, unknown> = {}) => ({
  type: 'Feature',
  properties: {
    name: 'Park Güell',
    suburb: 'Gràcia',
    city: 'Barcelona',
    state: 'Catalonia',
    country: 'Spain',
    lat: 41.41449481,
    lon: 2.15269452,
    formatted: 'Park Güell, Carrer d\'Olot, 08024 Barcelona, Spain',
    address_line1: 'Park Güell',
    address_line2: 'Carrer d\'Olot, 08024 Barcelona, Spain',
    result_type: 'amenity',
    place_id: 'abc123',
    ...change,
  },
  geometry: { type: 'Point', coordinates: [2.15269452, 41.41449481] },
});

const PARK: Found = { name: 'Park Güell', area: 'Gràcia, Barcelona, Spain', lat: 41.41449, lng: 2.15269 };

const answering = (body: unknown, status = 200) => jest.fn<Promise<Response>, Parameters<Fetcher>>(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

describe('cleanQuery', () => {
  it('tidies what was typed, and wants at least three letters', () => {
    expect(cleanQuery('  park   güell ')).toBe('park güell');
    expect(cleanQuery('pa')).toBeNull();
    expect(cleanQuery(' p a ')).toBe('p a');
    expect(cleanQuery('')).toBeNull();
    expect(cleanQuery(42)).toBeNull();
    expect(cleanQuery(null)).toBeNull();
  });

  it('reads no more than eighty letters', () => {
    expect(cleanQuery('a'.repeat(200))).toHaveLength(80);
  });
});

describe('cleanNear', () => {
  it('takes a spot on the earth, rounded to about a kilometre', () => {
    expect(cleanNear({ lat: 41.38512, lng: 2.17345 })).toEqual({ lat: 41.39, lng: 2.17 });
    expect(cleanNear({ lat: -33.8666, lng: 151.1957 })).toEqual({ lat: -33.87, lng: 151.2 });
  });

  it('is nothing for anything else', () => {
    for (const near of [null, undefined, 'Barcelona', {}, { lat: 41.4 }, { lat: '41.4', lng: '2.1' }, { lat: 95, lng: 2 }, { lat: 1, lng: 200 }, { lat: Number.NaN, lng: 2 }]) {
      expect(cleanNear(near)).toBeNull();
    }
  });
});

describe('placeFrom', () => {
  it('gives a name, an area and coordinates, and nothing else', () => {
    expect(placeFrom(feature())).toEqual(PARK);
  });

  it('reads a plain result as well as a feature', () => {
    expect(placeFrom(feature().properties)).toEqual(PARK);
  });

  it('takes the coordinates from the feature when the details have none, longitude first', () => {
    expect(placeFrom(feature({ lat: undefined, lon: undefined }))).toEqual(PARK);
  });

  it('places a town by its state and country, and a part of town by its town', () => {
    expect(placeFrom(feature({ name: 'Barcelona', suburb: undefined, address_line1: 'Barcelona' }))?.area).toBe('Catalonia, Spain');
    expect(placeFrom(feature({ name: 'Gràcia' }))?.area).toBe('Barcelona, Spain');
    expect(placeFrom(feature({ name: 'Catalonia', suburb: undefined, city: undefined }))?.area).toBe('Spain');
    expect(placeFrom(feature({ name: 'Spain', suburb: undefined, city: undefined, state: undefined, address_line2: '' }))?.area).toBe('');
  });

  it('uses the district or the county when there is no suburb or city', () => {
    expect(placeFrom(feature({ suburb: undefined, district: 'Horta-Guinardó' }))?.area).toBe('Horta-Guinardó, Barcelona, Spain');
    expect(placeFrom(feature({ suburb: undefined, city: undefined, county: 'Barcelonès' }))?.area).toBe('Barcelonès, Spain');
  });

  it('does not say the same thing twice', () => {
    expect(placeFrom(feature({ suburb: 'Barcelona' }))?.area).toBe('Barcelona, Spain');
    expect(placeFrom(feature({ name: 'Luxembourg', suburb: undefined, city: 'Luxembourg', state: 'Luxembourg', country: 'Luxembourg', address_line2: 'Luxembourg' }))?.area).toBe('');
  });

  it('falls back on the rest of the address when it has no parts to go by', () => {
    expect(placeFrom(feature({ suburb: undefined, city: undefined, state: undefined, country: undefined }))?.area).toBe("Carrer d'Olot, 08024 Barcelona, Spain");
  });

  it('names a result that has no name of its own by the first line of its address', () => {
    expect(placeFrom(feature({ name: undefined, address_line1: 'Carrer d\'Olot 5' }))?.name).toBe("Carrer d'Olot 5");
    expect(placeFrom(feature({ name: undefined, address_line1: undefined }))?.name).toBe('Park Güell');
  });

  it('keeps names and areas to one line of a sensible length', () => {
    const place = placeFrom(feature({ name: `Park\n\tGüell ${'x'.repeat(300)}`, suburb: 's'.repeat(300) }));
    expect(place?.name).toHaveLength(120);
    expect(place?.name.startsWith('Park Güell x')).toBe(true);
    expect(place!.area.length).toBeLessThanOrEqual(160);
  });

  it('is nothing without a name, or off the earth', () => {
    expect(placeFrom(feature({ name: undefined, address_line1: undefined, formatted: undefined }))).toBeNull();
    expect(placeFrom({ properties: { name: 'Nowhere' } })).toBeNull();
    expect(placeFrom(feature({ lat: 91 }))).toBeNull();
    expect(placeFrom(feature({ lon: 500 }))).toBeNull();
    for (const result of [null, undefined, 'Park Güell', 7, []]) expect(placeFrom(result)).toBeNull();
  });
});

describe('search', () => {
  it('asks Geoapify for five places, with the key, and gives back what the app needs', async () => {
    const fetcher = answering({ type: 'FeatureCollection', features: [feature()] });
    expect(await search(' park  güell ', null, 'secret-key', fetcher)).toEqual({ places: [PARK] });
    const asked = new URL(fetcher.mock.calls[0][0]);
    expect(`${asked.origin}${asked.pathname}`).toBe('https://api.geoapify.com/v1/geocode/autocomplete');
    expect(Object.fromEntries(asked.searchParams)).toEqual({ text: 'park güell', limit: '5', format: 'geojson', apiKey: 'secret-key' });
  });

  it('says where to look first when the app did, longitude first and rounded', async () => {
    const fetcher = answering({ features: [] });
    await search('cathedral', { lat: 37.38912, lng: -5.98451 }, 'secret-key', fetcher);
    expect(new URL(fetcher.mock.calls[0][0]).searchParams.get('bias')).toBe('proximity:-5.98,37.39');
  });

  it('says nothing about where to look when the hint is not a spot on the earth', async () => {
    const fetcher = answering({ features: [] });
    await search('cathedral', { lat: 'north' }, 'secret-key', fetcher);
    expect(new URL(fetcher.mock.calls[0][0]).searchParams.has('bias')).toBe(false);
  });

  it('reads a plain list of results as well', async () => {
    expect(await search('park güell', null, 'k', answering({ results: [feature().properties] }))).toEqual({ places: [PARK] });
  });

  it('gives five at most, leaves out what is not a place, and shows the same place once', async () => {
    const many = Array.from({ length: 9 }, (_, n) => feature({ name: `Park ${n}` }));
    const found = await search('park', null, 'k', answering({ features: [feature(), feature(), null, { properties: {} }, ...many] }));
    expect(found.places.map((p) => p.name)).toEqual(['Park Güell', 'Park 0', 'Park 1', 'Park 2', 'Park 3']);
  });

  it('finds nothing, without failing, in an answer that is not one', async () => {
    expect(await search('park', null, 'k', answering({}))).toEqual({ places: [] });
    expect(await search('park', null, 'k', answering(null))).toEqual({ places: [] });
    expect(await search('park', null, 'k', answering({ features: 'none' }))).toEqual({ places: [] });
  });

  it('says search is off when there is no key, without calling Geoapify', async () => {
    const fetcher = answering({ features: [feature()] });
    expect(await search('park güell', null, null, fetcher)).toEqual({ places: [], why: 'off' });
    expect(await search('park güell', null, '', fetcher)).toEqual({ places: [], why: 'off' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('says search is off when Geoapify does not know the key', async () => {
    expect(await search('park', null, 'wrong', answering({ message: 'Invalid apiKey' }, 401))).toEqual({ places: [], why: 'off' });
    expect(await search('park', null, 'wrong', answering({}, 403))).toEqual({ places: [], why: 'off' });
  });

  it('says search is busy when the allowance is used up', async () => {
    expect(await search('park', null, 'k', answering({}, 429))).toEqual({ places: [], why: 'busy' });
  });

  it('says it failed for anything else Geoapify refuses', async () => {
    expect(await search('park', null, 'k', answering({}, 500))).toEqual({ places: [], why: 'failed' });
  });

  it('finds nothing, and calls nobody, when too little was typed', async () => {
    const fetcher = answering({ features: [feature()] });
    expect(await search('pa', null, 'k', fetcher)).toEqual({ places: [] });
    expect(await search(undefined, null, 'k', fetcher)).toEqual({ places: [] });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('the helper itself', () => {
  const call = (body: unknown, method = 'POST') =>
    helper.default.fetch(new Request('https://project.example.org/functions/v1/place-search', { method, body: method === 'POST' ? JSON.stringify(body) : undefined }));

  it('says search is off, not an error, until its key has been set', async () => {
    const response = await call({ query: 'park güell' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ places: [], why: 'off' });
    expect(await (await call('nonsense')).json()).toEqual({ places: [], why: 'off' });
  });

  it('only takes POST', async () => {
    expect((await call(null, 'GET')).status).toBe(405);
  });

  it('reads its key from the secret it is named for', () => {
    expect(helper.SECRET).toBe('GEOAPIFY_API_KEY');
  });
});

describe('withinShare', () => {
  const asker = (answer: { data?: unknown; error?: unknown }) => ({ rpc: jest.fn(async () => ({ data: null, error: null, ...answer })) });

  it('asks the database, as the person', async () => {
    const client = asker({ data: true });
    expect(await withinShare(client)).toBe(true);
    expect(client.rpc).toHaveBeenCalledWith('take_place_search');
  });

  it('is no when the database says the share is used up', async () => {
    expect(await withinShare(asker({ data: false }))).toBe(false);
  });

  it('is yes when the count cannot be kept: the update is not run, the database is down, or there is nobody to ask', async () => {
    expect(await withinShare(asker({ error: { code: 'PGRST202', message: 'Could not find the function' } }))).toBe(true);
    expect(await withinShare({ rpc: jest.fn(async () => Promise.reject(new Error('down'))) })).toBe(true);
    expect(await withinShare(null)).toBe(true);
    expect(await withinShare(undefined)).toBe(true);
  });
});

describe("the helper and each person's share", () => {
  const realFetch = globalThis.fetch;
  const realDeno = (globalThis as { Deno?: unknown }).Deno;
  let fetcher: jest.Mock;
  let logged: jest.SpyInstance;

  beforeEach(() => {
    fetcher = jest.fn(async () => new Response(JSON.stringify({ features: [feature()] }), { status: 200 }));
    globalThis.fetch = fetcher as never;
    (globalThis as { Deno?: unknown }).Deno = { env: { get: (name: string) => (name === 'GEOAPIFY_API_KEY' ? 'secret-key' : undefined) } };
    logged = jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    (globalThis as { Deno?: unknown }).Deno = realDeno;
    logged.mockRestore();
  });

  const call = (body: unknown, client?: Asker) =>
    helper.default.fetch(new Request('https://project.example.org/functions/v1/place-search', { method: 'POST', body: JSON.stringify(body) }), client ? { supabase: client } : undefined);
  const share = (data: unknown) => ({ rpc: jest.fn(async () => ({ data, error: null })) });

  it('searches when the person is within their share', async () => {
    const client = share(true);
    expect(await (await call({ query: 'park güell', near: { lat: 41.39, lng: 2.17 } }, client)).json()).toEqual({ places: [PARK] });
    expect(client.rpc).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not call Geoapify once the share is used up, and says it is this person who is over', async () => {
    expect(await (await call({ query: 'park güell' }, share(false))).json()).toEqual({ places: [], why: 'busy', mine: true });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('searches without a share until update 040 has been run', async () => {
    const client = { rpc: jest.fn(async () => ({ data: null, error: { code: 'PGRST202' } })) };
    expect(await (await call({ query: 'park güell' }, client)).json()).toEqual({ places: [PARK] });
    expect(await (await call({ query: 'park güell' })).json()).toEqual({ places: [PARK] });
  });

  it('counts nothing for a search that would not be made anyway', async () => {
    const client = share(true);
    await call({ query: 'pa' }, client);
    await call({}, client);
    expect(client.rpc).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('says it failed, and not why, when Geoapify cannot be reached', async () => {
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed: https://api.geoapify.com/v1/geocode/autocomplete?text=park&apiKey=secret-key'));
    expect(await (await call({ query: 'park güell' }, share(true))).json()).toEqual({ places: [], why: 'failed' });
  });

  it('logs how many places were found, and never the words, the hint or the key', async () => {
    await call({ query: 'park güell', near: { lat: 41.39, lng: 2.17 } }, share(true));
    fetcher.mockRejectedValueOnce(new TypeError('fetch failed: https://api.geoapify.com/v1/geocode/autocomplete?text=park&apiKey=secret-key'));
    await call({ query: 'park güell' }, share(true));
    await call({ query: 'park güell' }, share(false));
    const said = logged.mock.calls.map((line) => line.join(' ')).join('\n');
    expect(said).toContain('search: 1 places');
    expect(said).not.toMatch(/park|güell|secret-key|41\.39|2\.17|geoapify\.com/i);
  });
});
