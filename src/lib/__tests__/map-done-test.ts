import { doneDayWords, doneLine, doneOnMap, donePins, doneTowns, doneWhere, doneWords, MOST_RECENT, noPlaceDoneWords, recentDone, SAME_TOWN_KM, TOWN_ITSELF_KM, townOf, townsOf } from '../map-done';
import { gather } from '../map-pins';
import { distanceKm, type Place } from '../places';

// Wednesday 9 December 2026, half past ten in the morning.
const NOW = new Date(2026, 11, 9, 10, 30);
const on = (month: number, day: number, hour = 18, year = 2026) => new Date(year, month - 1, day, hour).toISOString();

const place = (name: string, area: string, lat: number, lng: number, source: Place['source'] = 'search'): Place => ({ name, area, lat, lng, source });
const SAGRADA = place('Sagrada Família', 'Eixample, Barcelona, Spain', 41.4036, 2.1744);
const PARK = place('Park Güell', 'Gràcia, Barcelona, Spain', 41.4145, 2.1527);
const BEACH = place('Barceloneta Beach', 'Barcelona, Spain', 41.3784, 2.1925);
const FLAMENCO = place('La Carbonería', 'Casco Antiguo, Seville, Spain', 37.3886, -5.9869);
const PALACE = place('Royal Palace of Madrid', 'Centro, Madrid, Spain', 40.418, -3.7142);
/** A pin dropped by hand: it has a name and no area. */
const dropped = (name: string, lat: number, lng: number) => place(name, '', lat, lng, 'pin');

const thing = (id: string, where: Place | null, done_at: string, more: Record<string, unknown> = {}) => ({ id, list_id: 'sights', title: `Thing ${id}`, place: where, done_at, ...more });
const LISTS = [
  { id: 'sights', name: 'Sights', color: '#D12C6A' },
  { id: 'food', name: 'Food', color: '#1FA98A' },
];

describe('doneOnMap', () => {
  const done = [thing('old', SAGRADA, on(6, 12)), thing('none', null, on(6, 20)), thing('new', FLAMENCO, on(6, 15)), thing('broken', { name: 'no numbers' } as never, on(6, 16)), thing('newest', PALACE, on(6, 17))];

  it('keeps the things done that have a place, most recently done first', () => {
    const { placed } = doneOnMap(done);
    expect(placed.map((p) => p.idea.id)).toEqual(['newest', 'new', 'old']);
    expect(placed[2].place).toEqual(SAGRADA);
  });

  it('counts the ones with no place, which are not on the map', () => {
    expect(doneOnMap(done).unplaced).toBe(2);
    expect(doneOnMap([thing('a', SAGRADA, on(6, 12))]).unplaced).toBe(0);
  });

  it('goes by when a thing was done, however the time is written', () => {
    const mixed = [thing('a', SAGRADA, '2026-06-12T18:00:00+00:00'), thing('b', PARK, '2026-06-12T19:30:00.000Z'), thing('c', BEACH, '2026-06-12T21:00:00+02:00')];
    expect(doneOnMap(mixed).placed.map((p) => p.idea.id)).toEqual(['b', 'c', 'a']);
  });

  it('puts things done at the same moment in the same order every time', () => {
    const same = [thing('b', SAGRADA, on(6, 12)), thing('a', PARK, on(6, 12))];
    expect(doneOnMap(same).placed.map((p) => p.idea.id)).toEqual(['a', 'b']);
    expect(doneOnMap([...same].reverse()).placed.map((p) => p.idea.id)).toEqual(['a', 'b']);
  });

  it('is empty for a group that has done nothing', () => {
    expect(doneOnMap([])).toEqual({ placed: [], unplaced: 0 });
  });
});

describe('donePins', () => {
  const { placed } = doneOnMap([thing('a', SAGRADA, on(6, 12)), thing('b', FLAMENCO, on(6, 15), { list_id: 'food' }), thing('c', PALACE, on(6, 17), { list_id: 'gone' })]);

  it('gives each thing done a green pin where its place is', () => {
    const pins = donePins(placed, LISTS);
    expect(pins.find((p) => p.id === 'a')).toEqual({ id: 'a', title: 'Thing a', lat: 41.4036, lng: 2.1744, color: '#D12C6A', planned: false, tag: null, kind: 'done' });
    expect(pins.every((p) => p.kind === 'done')).toBe(true);
  });

  it("keeps the colour of each thing's list, and still pins one whose list is not known", () => {
    const pins = donePins(placed, LISTS);
    expect(pins.find((p) => p.id === 'b')?.color).toBe('#1FA98A');
    expect(pins.find((p) => p.id === 'c')?.color).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('is drawn as one pin with a count where things were done close together, and apart once the map is close in', () => {
    const city = donePins(doneOnMap([thing('a', SAGRADA, on(6, 12)), thing('b', PARK, on(6, 13)), thing('c', BEACH, on(6, 14)), thing('d', FLAMENCO, on(6, 15))]).placed, LISTS);
    expect(gather(city, 5).map((s) => s.pins.length).sort()).toEqual([1, 3]);
    expect(gather(city, 15)).toHaveLength(4);
  });
});

describe('townOf', () => {
  it('is the part of an area before its country', () => {
    expect(townOf('Gràcia, Barcelona, Spain')).toBe('Barcelona');
    expect(townOf('Barcelona, Spain')).toBe('Barcelona');
    expect(townOf('  Casco Antiguo ,Seville,  Spain ')).toBe('Seville');
  });

  it('is unknown for a country by itself, and for no area', () => {
    expect(townOf('Spain')).toBeNull();
    expect(townOf('')).toBeNull();
    expect(townOf(' , ')).toBeNull();
  });
});

describe('townsOf', () => {
  it("reads each place's town from its area", () => {
    expect(townsOf([SAGRADA, FLAMENCO, PALACE, PARK])).toEqual(['Barcelona', 'Seville', 'Madrid', 'Barcelona']);
  });

  it('spells a town one way, however the places spell it', () => {
    expect(townsOf([SAGRADA, place('Bar', 'El Born, barcelona, Spain', 41.385, 2.182)])).toEqual(['Barcelona', 'Barcelona']);
  });

  it('takes a place that is itself the town the others are in for that town', () => {
    // Barcelona as a place: its area is its state and country.
    const city = place('Barcelona', 'Catalonia, Spain', 41.3874, 2.1686);
    expect(townsOf([SAGRADA, city])).toEqual(['Barcelona', 'Barcelona']);
    expect(distanceKm(SAGRADA, city)).toBeLessThan(TOWN_ITSELF_KM);
  });

  it('does not take a place for a town it is only named after', () => {
    // A restaurant called Barcelona, in Madrid.
    const restaurant = place('Barcelona', 'Centro, Madrid, Spain', 40.4168, -3.7038);
    expect(townsOf([SAGRADA, restaurant])).toEqual(['Barcelona', 'Madrid']);
  });

  it('gives a dropped pin the town of the nearest place that has one, when that is a short way off', () => {
    const pin = dropped('That bench', 41.404, 2.175);
    expect(distanceKm(pin, SAGRADA)).toBeLessThan(SAME_TOWN_KM);
    expect(townsOf([SAGRADA, pin, FLAMENCO])).toEqual(['Barcelona', 'Barcelona', 'Seville']);
  });

  it('takes the nearest when two towns are in reach', () => {
    const here = place('Here', 'Old Town, Here, Spain', 41.4, 2.1);
    const there = place('There', 'Old Town, There, Spain', 41.4, 2.14);
    const nearThere = dropped('Nearer there', 41.4, 2.13);
    expect(townsOf([here, there, nearThere])[2]).toBe('There');
    expect(townsOf([there, here, nearThere])[2]).toBe('There');
  });

  it('leaves a dropped pin without a town when nothing with one is near', () => {
    const far = dropped('Somewhere on the coast', 41.7, 2.9);
    expect(distanceKm(far, SAGRADA)).toBeGreaterThan(SAME_TOWN_KM);
    expect(townsOf([SAGRADA, far])).toEqual(['Barcelona', null]);
    expect(townsOf([far])).toEqual([null]);
  });

  it('does not pass a town along from one dropped pin to the next', () => {
    // The second pin is near the first pin, and too far from anything that says its town.
    const first = dropped('First', 41.43, 2.19);
    const second = dropped('Second', 41.46, 2.21);
    expect(distanceKm(first, SAGRADA)).toBeLessThan(SAME_TOWN_KM);
    expect(distanceKm(second, first)).toBeLessThan(SAME_TOWN_KM);
    expect(distanceKm(second, SAGRADA)).toBeGreaterThan(SAME_TOWN_KM);
    expect(townsOf([SAGRADA, first, second])).toEqual(['Barcelona', 'Barcelona', null]);
  });

  it('is nothing for no places', () => {
    expect(townsOf([])).toEqual([]);
  });
});

describe('doneTowns', () => {
  it('is each town once, in the order they are met', () => {
    expect(doneTowns(['Madrid', 'Seville', 'Barcelona', 'Barcelona', 'Seville'])).toEqual(['Madrid', 'Seville', 'Barcelona']);
  });

  it('cannot be said when the town of any one thing is not known', () => {
    expect(doneTowns(['Madrid', null, 'Barcelona'])).toBeNull();
  });

  it('is none for nothing done', () => {
    expect(doneTowns([])).toEqual([]);
  });
});

describe('doneWords', () => {
  it('says how many things were done, and in how many cities', () => {
    expect(doneWords(11, ['Barcelona', 'Seville', 'Madrid'])).toBe('11 things done in 3 cities');
    expect(doneWords(2, ['Barcelona', 'Seville'])).toBe('2 things done in 2 cities');
  });

  it('names the town when there is only one', () => {
    expect(doneWords(4, ['Barcelona'])).toBe('4 things done in Barcelona');
    expect(doneWords(1, ['Seville'])).toBe('1 thing done in Seville');
  });

  it('leaves the second half off when the towns cannot be worked out', () => {
    expect(doneWords(11, null)).toBe('11 things done');
    expect(doneWords(1, null)).toBe('1 thing done');
  });

  it('says so when nothing done is on the map', () => {
    expect(doneWords(0, [])).toBe('Nothing done on the map yet');
    expect(doneWords(0, null)).toBe('Nothing done on the map yet');
  });

  it('counts a whole trip the way the sheet shows it', () => {
    const places = [SAGRADA, PARK, BEACH, FLAMENCO, PALACE];
    expect(doneWords(places.length, doneTowns(townsOf(places)))).toBe('5 things done in 3 cities');
    // One pin dropped far from everything else, and the count of cities is no longer known.
    const withPin = [...places, dropped('A beach somewhere', 36.72, -4.42)];
    expect(doneWords(withPin.length, doneTowns(townsOf(withPin)))).toBe('6 things done');
  });
});

describe('the day a thing was done', () => {
  it('is said the way "Things we did" says it', () => {
    expect(doneDayWords(on(12, 9, 9), NOW)).toBe('Done today');
    expect(doneDayWords(on(12, 8), NOW)).toBe('Done yesterday');
    expect(doneDayWords(on(6, 12), NOW)).toBe('Done Fri 12 Jun');
    expect(doneDayWords(on(6, 12, 18, 2025), NOW)).toBe('Done Thu 12 Jun 2025');
  });

  it("goes after the thing's town on its row", () => {
    expect(doneLine('Barcelona', on(6, 12), NOW)).toBe('Barcelona · Fri 12 Jun');
    expect(doneLine('Seville', on(12, 8), NOW)).toBe('Seville · Yesterday');
  });

  it('stands by itself when the town is not known', () => {
    expect(doneLine(null, on(6, 12), NOW)).toBe('Fri 12 Jun');
  });
});

describe('doneWhere', () => {
  it("is the place's name and the part of town it is in, without the country", () => {
    expect(doneWhere(FLAMENCO, 'Flamenco night')).toBe('La Carbonería · Casco Antiguo, Seville');
    expect(doneWhere(BEACH, 'A swim')).toBe('Barceloneta Beach · Barcelona, Spain');
  });

  it('does not say the name twice when the place is named after the thing', () => {
    expect(doneWhere(SAGRADA, 'sagrada família ')).toBe('Eixample, Barcelona');
  });

  it('is only the name for a place with no area', () => {
    expect(doneWhere(dropped('That bench', 41.4, 2.17), 'Sit a while')).toBe('That bench');
    expect(doneWhere(dropped('That bench', 41.4, 2.17), 'That bench')).toBe('That bench');
  });
});

describe('recentDone', () => {
  const done = [
    thing('a', SAGRADA, on(6, 12)),
    thing('b', FLAMENCO, on(6, 15), { list_id: 'food', title: 'Flamenco night' }),
    thing('c', PALACE, on(6, 17)),
    thing('d', PARK, on(6, 11)),
    thing('e', dropped('A pin', 36.72, -4.42), on(6, 18)),
  ];
  const { placed } = doneOnMap(done);
  const towns = townsOf(placed.map((p) => p.place));

  it('is the most recent few, newest first, each with its town and its day', () => {
    const rows = recentDone(placed, towns, LISTS, NOW);
    expect(rows).toHaveLength(MOST_RECENT);
    expect(rows.map((r) => r.id)).toEqual(['e', 'c', 'b']);
    expect(rows[1]).toEqual({ id: 'c', title: 'Thing c', line: 'Madrid · Wed 17 Jun', color: '#D12C6A' });
    expect(rows[2]).toEqual({ id: 'b', title: 'Flamenco night', line: 'Seville · Mon 15 Jun', color: '#1FA98A' });
  });

  it('says only the day for a thing whose town is not known', () => {
    expect(recentDone(placed, towns, LISTS, NOW)[0].line).toBe('Thu 18 Jun');
  });

  it('lists as many as it is asked for, and no more than there are', () => {
    expect(recentDone(placed, towns, LISTS, NOW, 1)).toHaveLength(1);
    expect(recentDone(placed, towns, LISTS, NOW, 20)).toHaveLength(5);
    expect(recentDone([], [], LISTS, NOW)).toEqual([]);
  });
});

describe('noPlaceDoneWords', () => {
  it('says how many things done are not on the map', () => {
    expect(noPlaceDoneWords(1)).toBe('1 more thing you did has no place, so it is not on the map.');
    expect(noPlaceDoneWords(4)).toBe('4 more things you did have no place, so they are not on the map.');
  });

  it('says nothing when every one has a place', () => {
    expect(noPlaceDoneWords(0)).toBeNull();
  });
});
