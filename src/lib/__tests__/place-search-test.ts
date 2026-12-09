import {
  cleanPlaceSearch,
  CREDIT,
  forgetPlaceSearches,
  hintFor,
  MOST_PLACES,
  NO_PLACES_FOUND,
  PLACE_SAYS,
  placeFromFound,
  placesFrom,
  SEARCH_MAX,
  SEARCH_MIN,
  SEARCH_WAIT,
  searchPlaces,
  type FoundPlace,
} from '../place-search';
import { placeOf } from '../places';
import { db } from '../supabase';

jest.mock('../supabase', () => ({ db: jest.fn() }));

/** A stand-in for Supabase: `invoke` answers as the helper would. */
function fakeClient(invoke: (name: string, options: { body: unknown }) => Promise<{ data: unknown; error: unknown }>) {
  const client = { functions: { invoke: jest.fn(invoke) } };
  jest.mocked(db).mockReturnValue(client as never);
  return client;
}

const PARK: FoundPlace = { name: 'Park Güell', area: 'Gràcia, Barcelona, Spain', lat: 41.41449, lng: 2.15269 };
const VIEW: FoundPlace = { name: 'Park Güell Viewpoint', area: "Carrer d'Olot, Barcelona, Spain", lat: 41.41361, lng: 2.15301 };

beforeEach(() => forgetPlaceSearches());

describe('cleanPlaceSearch', () => {
  it('tidies what was typed, and wants at least three letters', () => {
    expect(cleanPlaceSearch('  park   güell ')).toBe('park güell');
    expect(cleanPlaceSearch('pa')).toBeNull();
    expect(cleanPlaceSearch('   ')).toBeNull();
    expect(cleanPlaceSearch('par')).toBe('par');
    expect(SEARCH_MIN).toBe(3);
  });

  it('reads no more than the most letters', () => {
    expect(cleanPlaceSearch('a'.repeat(300))).toHaveLength(SEARCH_MAX);
  });

  it('waits about a third of a second for the typing to pause', () => {
    expect(SEARCH_WAIT).toBeGreaterThanOrEqual(300);
    expect(SEARCH_WAIT).toBeLessThanOrEqual(400);
  });
});

describe('placesFrom', () => {
  it("reads the places in the helper's answer", () => {
    expect(placesFrom({ places: [PARK, VIEW] })).toEqual([PARK, VIEW]);
  });

  it('keeps only a name, an area and coordinates, whatever else is sent', () => {
    expect(placesFrom({ places: [{ ...PARK, id: 'abc', phone: '123', lat: 41.414494812 }] })).toEqual([PARK]);
  });

  it('does without an area', () => {
    expect(placesFrom({ places: [{ name: 'Spain', lat: 40, lng: -4 }] })).toEqual([{ name: 'Spain', area: '', lat: 40, lng: -4 }]);
  });

  it('never shows a place with no name, or one that is not a spot on the earth', () => {
    const bad = [null, 'Park Güell', { ...PARK, name: '  ' }, { ...PARK, name: 7 }, { ...PARK, lat: '41.4' }, { ...PARK, lat: 95 }, { ...PARK, lng: undefined }];
    expect(placesFrom({ places: [...bad, VIEW] })).toEqual([VIEW]);
  });

  it('leaves out the same place given twice, and stops at five', () => {
    expect(placesFrom({ places: [PARK, { ...PARK, lat: 41.5 }, VIEW] })).toEqual([PARK, VIEW]);
    const many = Array.from({ length: 9 }, (_, n) => ({ ...PARK, name: `Park ${n}` }));
    expect(placesFrom({ places: many })).toHaveLength(MOST_PLACES);
  });

  it('is empty for an answer that is not one', () => {
    for (const data of [null, undefined, 'places', {}, { places: 'none' }, { places: null }]) expect(placesFrom(data)).toEqual([]);
  });
});

describe('placeFromFound', () => {
  it('is the place an idea keeps, marked as found by search', () => {
    const place = placeFromFound(PARK);
    expect(place).toEqual({ ...PARK, source: 'search' });
    // And it is one the app reads back the same from the database.
    expect(placeOf(JSON.parse(JSON.stringify(place)))).toEqual(place);
  });
});

describe('hintFor', () => {
  it('rounds where to look to about a kilometre', () => {
    expect(hintFor({ lat: 41.38512, lng: 2.17345 })).toEqual({ lat: 41.39, lng: 2.17 });
    expect(hintFor({ lat: -33.8666, lng: 151.1957 })).toEqual({ lat: -33.87, lng: 151.2 });
  });

  it('is nothing when there is nowhere to look first', () => {
    expect(hintFor(null)).toBeNull();
    expect(hintFor(undefined)).toBeNull();
    expect(hintFor({ lat: 95, lng: 0 })).toBeNull();
  });
});

describe('searchPlaces', () => {
  it('asks the helper, with the words tidied and where to look first', async () => {
    const client = fakeClient(async () => ({ data: { places: [PARK] }, error: null }));
    expect(await searchPlaces('  park   güell ', { lat: 41.38512, lng: 2.17345 })).toEqual({ places: [PARK], trouble: null });
    expect(client.functions.invoke).toHaveBeenCalledWith('place-search', { body: { query: 'park güell', near: { lat: 41.39, lng: 2.17 } } });
  });

  it('says nothing about where to look when the group has no places yet', async () => {
    const client = fakeClient(async () => ({ data: { places: [PARK] }, error: null }));
    await searchPlaces('park güell');
    await searchPlaces('park guell', null);
    expect(client.functions.invoke).toHaveBeenNthCalledWith(1, 'place-search', { body: { query: 'park güell' } });
    expect(client.functions.invoke).toHaveBeenNthCalledWith(2, 'place-search', { body: { query: 'park guell' } });
  });

  it('asks only once for the same words from the same part of town, whatever their capitals', async () => {
    const client = fakeClient(async () => ({ data: { places: [PARK] }, error: null }));
    await searchPlaces('Park Güell', { lat: 41.385, lng: 2.173 });
    expect(await searchPlaces(' park güell', { lat: 41.3852, lng: 2.1733 })).toEqual({ places: [PARK], trouble: null });
    expect(client.functions.invoke).toHaveBeenCalledTimes(1);
  });

  it('asks again for the same words from another city', async () => {
    const client = fakeClient(async () => ({ data: { places: [PARK] }, error: null }));
    await searchPlaces('cathedral', { lat: 41.38, lng: 2.17 });
    await searchPlaces('cathedral', { lat: 37.39, lng: -5.98 });
    await searchPlaces('cathedral');
    expect(client.functions.invoke).toHaveBeenCalledTimes(3);
  });

  it('asks nobody until three letters are typed', async () => {
    const client = fakeClient(async () => ({ data: { places: [PARK] }, error: null }));
    expect(await searchPlaces('pa')).toEqual({ places: [], trouble: null });
    expect(await searchPlaces('   ')).toEqual({ places: [], trouble: null });
    expect(client.functions.invoke).not.toHaveBeenCalled();
  });

  it('remembers a search that found nothing, too', async () => {
    const client = fakeClient(async () => ({ data: { places: [] }, error: null }));
    expect(await searchPlaces('zzzzzz')).toEqual({ places: [], trouble: null });
    await searchPlaces('zzzzzz');
    expect(client.functions.invoke).toHaveBeenCalledTimes(1);
  });

  it('passes on why the helper could not search, and asks again next time', async () => {
    for (const why of ['off', 'busy', 'failed'] as const) {
      forgetPlaceSearches();
      const client = fakeClient(async () => ({ data: { places: [], why }, error: null }));
      expect(await searchPlaces('park güell')).toEqual({ places: [], trouble: why });
      await searchPlaces('park güell');
      expect(client.functions.invoke).toHaveBeenCalledTimes(2);
    }
  });

  it("says so when it is the person's own share of the hour that is used up, and asks again next time", async () => {
    const client = fakeClient(async () => ({ data: { places: [], why: 'busy', mine: true }, error: null }));
    expect(await searchPlaces('park güell')).toEqual({ places: [], trouble: 'limit' });
    await searchPlaces('park güell');
    expect(client.functions.invoke).toHaveBeenCalledTimes(2);
  });

  it('says search is not set up when the helper is not there', async () => {
    fakeClient(async () => ({ data: null, error: { context: { status: 404 } } }));
    expect(await searchPlaces('park güell')).toEqual({ places: [], trouble: 'off' });
  });

  it('says it failed, and never throws, for anything else', async () => {
    fakeClient(async () => ({ data: null, error: { context: { status: 500 } } }));
    expect(await searchPlaces('park güell')).toEqual({ places: [], trouble: 'failed' });
    fakeClient(async () => ({ data: null, error: new Error('offline') }));
    expect(await searchPlaces('park güell')).toEqual({ places: [], trouble: 'failed' });
    fakeClient(async () => {
      throw new Error('offline');
    });
    expect(await searchPlaces('park güell')).toEqual({ places: [], trouble: 'failed' });
    jest.mocked(db).mockImplementation(() => {
      throw new Error('Supabase is not set up');
    });
    expect(await searchPlaces('park güell')).toEqual({ places: [], trouble: 'failed' });
  });
});

describe('what is said', () => {
  it('has something for each kind of trouble and for nothing found, in plain words with no dash', () => {
    for (const words of [...Object.values(PLACE_SAYS), NO_PLACES_FOUND]) {
      expect(words.length).toBeGreaterThan(10);
      expect(words).not.toMatch(/[—–]/);
    }
    expect(PLACE_SAYS.off).toContain('place-search');
  });

  it('credits where the places come from, each with a link', () => {
    expect(CREDIT.data).toEqual({ label: 'OpenStreetMap', link: 'https://www.openstreetmap.org/copyright' });
    expect(CREDIT.search).toEqual({ label: 'Geoapify', link: 'https://www.geoapify.com/' });
  });
});
