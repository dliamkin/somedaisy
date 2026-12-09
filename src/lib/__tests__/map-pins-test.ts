import {
  boundsOf,
  CLUSTER_REACH,
  filterWords,
  gather,
  gatherZoom,
  hasPlaces,
  ideasNearby,
  mapIdeas,
  nearbyWords,
  noPlaceWords,
  onMapWords,
  planTag,
  pointAt,
  roomToAsk,
  sheetLine,
  SMALL_MAP_WIDEST,
  SMALL_MAP_ZOOM,
  toPins,
  waitingWords,
  worldSpot,
  zoomToShow,
  type MapPin,
} from '../map-pins';
import type { Place } from '../places';

const place = (name: string, lat: number, lng: number): Place => ({ name, area: 'Barcelona, Spain', lat, lng, source: 'search' });
const PARK = place('Park Güell', 41.4145, 2.1527);
const VICENS = place('Casa Vicens', 41.4035, 2.1506);
const CATHEDRAL = place('Cathedral of Barcelona', 41.3839, 2.1762);
const SEVILLE = place('Plaza de España', 37.3772, -5.9869);

const idea = (id: string, list_id: string, where: Place | null, more: Record<string, unknown> = {}) => ({ id, list_id, title: `Idea ${id}`, place: where, planned_for: null as string | null, planned_until: null as string | null, ...more });
const pin = (id: string, lat: number, lng: number, color = '#E0489E', more: Partial<MapPin> = {}): MapPin => ({ id, title: id, lat, lng, color, planned: false, tag: null, ...more });

describe('mapIdeas', () => {
  const ideas = [idea('a', 'bcn', PARK), idea('b', 'bcn', null), idea('c', 'svq', SEVILLE), idea('d', 'svq', { name: 'broken' } as never), idea('e', 'mad', CATHEDRAL)];

  it('splits the ideas into those with a place and those without', () => {
    const { placed, unplaced } = mapIdeas(ideas);
    expect(placed.map((p) => p.idea.id)).toEqual(['a', 'c', 'e']);
    expect(placed[0].place).toEqual(PARK);
    expect(unplaced.map((i) => i.id)).toEqual(['b', 'd']);
  });

  it('leaves the ideas of a filtered-out list out of both', () => {
    const { placed, unplaced } = mapIdeas(ideas, new Set(['svq']));
    expect(placed.map((p) => p.idea.id)).toEqual(['a', 'e']);
    expect(unplaced.map((i) => i.id)).toEqual(['b']);
  });

  it('is empty for a group with no ideas', () => {
    expect(mapIdeas([])).toEqual({ placed: [], unplaced: [] });
  });

  it('tells whether a group has anything to put on a map', () => {
    expect(hasPlaces(ideas)).toBe(true);
    expect(hasPlaces([idea('b', 'bcn', null), idea('d', 'svq', { name: 'broken' } as never)])).toBe(false);
    expect(hasPlaces([])).toBe(false);
  });
});

describe('planTag', () => {
  // Wednesday 9 December 2026, mid-morning.
  const now = new Date(2026, 11, 9, 10, 30);
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

  it('says the time for a plan today', () => {
    expect(planTag(at(9, 19), null, now)).toBe('Today 7 PM');
    expect(planTag(at(9, 20, 30), null, now)).toBe('Today 8:30 PM');
    // Still today once its time has gone by, until it is marked as done.
    expect(planTag(at(9, 9), null, now)).toBe('Today 9 AM');
  });

  it('says "Tomorrow" with no time', () => {
    expect(planTag(at(10, 19), null, now)).toBe('Tomorrow');
  });

  it('says the day of the week and of the month for any other day', () => {
    expect(planTag(at(11, 19), null, now)).toBe('Fri 11');
    expect(planTag(new Date(2027, 0, 2, 12).toISOString(), null, now)).toBe('Sat 2');
    expect(planTag(at(7, 19), null, now)).toBe('Mon 7');
  });

  it('says "Today" for a plan of several days that has begun, and for one that starts today at no time in particular', () => {
    expect(planTag(at(8, 15), at(10, 15), now)).toBe('Today');
    expect(planTag(at(9, 0), at(11, 0), now)).toBe('Today');
    // One that is over is back to its first day.
    expect(planTag(at(5, 15), at(7, 15), now)).toBe('Sat 5');
  });
});

describe('toPins', () => {
  const lists = [
    { id: 'bcn', name: 'Barcelona', color: '#D12C6A' },
    { id: 'svq', name: 'Seville', color: null },
  ];
  const now = new Date(2026, 11, 9, 10, 30);

  it('gives each idea a pin where its place is, in the colour of its list', () => {
    const [a, b] = toPins(mapIdeas([idea('a', 'bcn', PARK), idea('c', 'svq', SEVILLE)]).placed, lists, now);
    expect(a).toEqual({ id: 'a', title: 'Idea a', lat: 41.4145, lng: 2.1527, color: '#D12C6A', planned: false, tag: null });
    expect(b.color).toMatch(/^#[0-9A-F]{6}$/i);
    expect(b.color).not.toBe('#D12C6A');
  });

  it('marks an idea with a date as planned, with its tag', () => {
    const planned = idea('a', 'bcn', PARK, { planned_for: new Date(2026, 11, 9, 19).toISOString() });
    expect(toPins(mapIdeas([planned]).placed, lists, now)[0]).toMatchObject({ planned: true, tag: 'Today 7 PM' });
  });

  it('still pins an idea whose list is not known', () => {
    expect(toPins(mapIdeas([idea('z', 'gone', PARK)]).placed, lists, now)[0].color).toMatch(/^#[0-9A-F]{6}$/i);
  });
});

describe('the flat picture of the world', () => {
  it('puts the middle of the world in the middle, and doubles in size with each zoom', () => {
    expect(worldSpot({ lat: 0, lng: 0 }, 0)).toEqual({ x: 256, y: 256 });
    const far = worldSpot({ lat: 0, lng: 0 }, 3);
    expect(far.x).toBe(2048);
    expect(far.y).toBeCloseTo(2048, 6);
    expect(worldSpot({ lat: 0, lng: 180 }, 0).x).toBe(512);
  });

  it('puts north above south, and east to the right of west', () => {
    expect(worldSpot(PARK, 10).y).toBeLessThan(worldSpot(CATHEDRAL, 10).y);
    expect(worldSpot(PARK, 10).x).toBeLessThan(worldSpot(CATHEDRAL, 10).x);
  });

  it('never runs off the top or bottom of the picture', () => {
    expect(worldSpot({ lat: 90, lng: 0 }, 0).y).toBeCloseTo(0, 3);
    expect(worldSpot({ lat: -90, lng: 0 }, 0).y).toBeCloseTo(512, 3);
  });

  it('leads back to the same point', () => {
    for (const p of [PARK, SEVILLE, { lat: -33.8666, lng: 151.1957 }]) {
      const back = pointAt(worldSpot(p, 12), 12);
      expect(back.lat).toBeCloseTo(p.lat, 6);
      expect(back.lng).toBeCloseTo(p.lng, 6);
    }
  });
});

describe('gather', () => {
  const pins = [pin('park', PARK.lat, PARK.lng, '#D12C6A'), pin('vicens', VICENS.lat, VICENS.lng, '#D12C6A'), pin('cathedral', CATHEDRAL.lat, CATHEDRAL.lng, '#1FA98A'), pin('seville', SEVILLE.lat, SEVILLE.lng, '#7B3FE4')];

  it('draws ideas in one city as one daisy when the map is far out, with how many', () => {
    const spots = gather(pins, 5);
    expect(spots.map((s) => s.pins.length).sort()).toEqual([1, 3]);
    const city = spots.find((s) => s.pins.length === 3)!;
    expect(city.pins.map((p) => p.id).sort()).toEqual(['cathedral', 'park', 'vicens']);
    // It sits in the middle of what it holds.
    expect(city.lat).toBeGreaterThan(CATHEDRAL.lat);
    expect(city.lat).toBeLessThan(PARK.lat);
  });

  it('takes the colour of the list most of its ideas belong to', () => {
    expect(gather(pins, 5).find((s) => s.pins.length === 3)!.color).toBe('#D12C6A');
    const level = [pin('a', 1, 1, '#111111'), pin('b', 1, 1, '#222222')];
    expect(['#111111', '#222222']).toContain(gather(level, 5)[0].color);
  });

  it('draws every idea by itself once the map is close enough', () => {
    const spots = gather(pins, 15);
    expect(spots).toHaveLength(4);
    expect(spots.every((s) => s.pins.length === 1)).toBe(true);
    const park = spots.find((s) => s.key === 'park')!;
    expect([park.lat, park.lng, park.color]).toEqual([PARK.lat, PARK.lng, '#D12C6A']);
  });

  it('comes apart step by step as the map moves in', () => {
    // From the whole world, where two cities a country apart are one daisy, down to the streets.
    const counts = [1, 4, 6, 9, 11, 13, 16].map((zoom) => gather(pins, zoom).length);
    expect(counts[0]).toBe(1);
    expect(counts[counts.length - 1]).toBe(4);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1]);
  });

  it('never loses the idea that is open inside a count', () => {
    const spots = gather(pins, 5, 'vicens');
    expect(spots.find((s) => s.key === 'vicens')?.pins).toHaveLength(1);
    expect(spots.map((s) => s.pins.length).sort()).toEqual([1, 1, 2]);
  });

  it('gathers the same pins the same way whatever order they come in', () => {
    const keys = (list: MapPin[]) => gather(list, 9).map((s) => s.key).sort();
    expect(keys([...pins].reverse())).toEqual(keys(pins));
    expect(keys([pins[2], pins[0], pins[3], pins[1]])).toEqual(keys(pins));
  });

  it('keeps ideas at the very same place together however close the map is', () => {
    const same = [pin('a', 41.4, 2.15), pin('b', 41.4, 2.15)];
    expect(gather(same, 18)).toHaveLength(1);
    expect(gather(same, 18)[0].key).toBe('a+b');
  });

  it('goes by how far apart pins are on the screen', () => {
    const two = [pin('a', 0, 0), pin('b', 0, 0.01)];
    // At zoom 10, a hundredth of a degree is about 14 dots: one daisy. At zoom 13 it is about 116: two.
    expect(worldSpot(two[1], 10).x - worldSpot(two[0], 10).x).toBeLessThan(CLUSTER_REACH);
    expect(gather(two, 10)).toHaveLength(1);
    expect(gather(two, 13)).toHaveLength(2);
  });

  it('is nothing for no pins', () => {
    expect(gather([], 5)).toEqual([]);
  });

  it('regroups at half steps of zoom, not at every nudge', () => {
    expect(gatherZoom(11.2)).toBe(11);
    expect(gatherZoom(11.3)).toBe(11.5);
    expect(gatherZoom(11.74)).toBe(11.5);
    expect(gatherZoom(11.76)).toBe(12);
  });
});

describe('boundsOf', () => {
  it('is the box that holds every point', () => {
    expect(boundsOf([PARK, CATHEDRAL, SEVILLE])).toEqual({ south: SEVILLE.lat, west: SEVILLE.lng, north: PARK.lat, east: CATHEDRAL.lng });
  });

  it('is a box of no size for one point, and nothing for none', () => {
    expect(boundsOf([PARK])).toEqual({ south: PARK.lat, west: PARK.lng, north: PARK.lat, east: PARK.lng });
    expect(boundsOf([])).toBeNull();
  });
});

describe('roomToAsk', () => {
  const want = { top: 174, bottom: 244, left: 36, right: 36 };

  it('asks for all of it when the map keeps nothing clear', () => {
    expect(roomToAsk(want, {})).toEqual(want);
    expect(roomToAsk(want, { top: 0, bottom: 0, left: 0, right: 0 })).toEqual(want);
  });

  it('takes off what the map already keeps clear, so the sheet is not counted twice', () => {
    expect(roomToAsk(want, { top: 118, bottom: 200, left: 0, right: 0 })).toEqual({ top: 56, bottom: 44, left: 36, right: 36 });
  });

  it('goes below nothing when the map keeps more than is wanted now: a tall sheet has since closed', () => {
    const kept = { top: 118, bottom: 307, left: 0, right: 0 };
    const ask = roomToAsk(want, kept);
    expect(ask.bottom).toBe(-63);
    // What the map keeps and what is asked for always come to what is wanted.
    for (const edge of ['top', 'bottom', 'left', 'right'] as const) expect(kept[edge] + ask[edge]).toBe(want[edge]);
  });
});

describe('ideasNearby', () => {
  const placed = mapIdeas([idea('park', 'bcn', PARK), idea('vicens', 'bcn', VICENS), idea('cathedral', 'bcn', CATHEDRAL), idea('seville', 'svq', SEVILLE), idea('gate', 'bcn', place('The gate', 41.4138, 2.153))]).placed;

  it('finds the other ideas within a short walk, nearest first, and never the idea itself', () => {
    expect(ideasNearby({ id: 'park', place: PARK }, placed).map((p) => p.idea.id)).toEqual(['gate', 'vicens']);
  });

  it('reaches as far as it is told to', () => {
    expect(ideasNearby({ id: 'park', place: PARK }, placed, 5).map((p) => p.idea.id)).toEqual(['gate', 'vicens', 'cathedral']);
    expect(ideasNearby({ id: 'seville', place: SEVILLE }, placed)).toEqual([]);
  });
});

describe('what the sheet says', () => {
  it('counts the ideas on the map', () => {
    expect(onMapWords(27)).toBe('27 ideas on the map');
    expect(onMapWords(1)).toBe('1 idea on the map');
    expect(onMapWords(0)).toBe('No ideas on the map yet');
  });

  it('counts the ideas with no place, and says nothing when there are none', () => {
    expect(noPlaceWords(4)).toBe('4 ideas have no place yet');
    expect(noPlaceWords(1)).toBe('1 idea has no place yet');
    expect(noPlaceWords(0)).toBeNull();
  });

  it('counts the ideas a short walk away', () => {
    expect(nearbyWords(2)).toBe('2 more ideas are a short walk from here');
    expect(nearbyWords(1)).toBe('1 more idea is a short walk from here');
    expect(nearbyWords(0)).toBeNull();
  });

  it('says who is still to answer, or that everyone is in', () => {
    expect(waitingWords(3, false, 5)).toBe('Waiting on 3');
    expect(waitingWords(0, false, 5)).toBeNull();
    expect(waitingWords(0, true, 5)).toBe("Everyone's in");
    expect(waitingWords(0, true, 2)).toBe('Both in');
  });

  it('says where an idea is and who added it', () => {
    expect(sheetLine('Gothic Quarter, Barcelona', 'Stef')).toBe('Gothic Quarter, Barcelona · Added by Stef');
  });

  it('says which lists are on the map', () => {
    const lists = [
      { id: 'a', name: 'Barcelona' },
      { id: 'b', name: 'Seville' },
      { id: 'c', name: 'Madrid' },
    ];
    expect(filterWords(lists, new Set())).toBe('All lists');
    expect(filterWords(lists, new Set(['b']))).toBe('2 of 3 lists');
    expect(filterWords(lists, new Set(['a', 'c']))).toBe('Seville');
    expect(filterWords(lists, new Set(['a', 'b', 'c']))).toBe('No lists');
  });

  it('uses plain words with no dash', () => {
    for (const words of [onMapWords(3), noPlaceWords(3), nearbyWords(3), waitingWords(3, false, 5), filterWords([{ id: 'a', name: 'A' }], new Set(['a']))]) {
      expect(words).not.toMatch(/[—–]/);
    }
  });
});

describe('zoomToShow', () => {
  const size = { width: 358, height: 132 };

  it('is as close as a small map usually is when there is nothing else to show', () => {
    expect(zoomToShow(PARK, [], size)).toBe(SMALL_MAP_ZOOM);
    expect(zoomToShow(PARK, [PARK], size)).toBe(SMALL_MAP_ZOOM);
  });

  it('stays that close when what is near already fits', () => {
    expect(zoomToShow(PARK, [{ lat: PARK.lat, lng: PARK.lng + 0.002 }], size)).toBe(SMALL_MAP_ZOOM);
  });

  it('moves out until the places near it are inside its edges', () => {
    // A few hundred metres south and east: too far for the closest view, and well within the widest.
    const near = { lat: PARK.lat - 0.003, lng: PARK.lng + 0.004 };
    const zoom = zoomToShow(PARK, [near], size);
    expect(zoom).toBeLessThan(SMALL_MAP_ZOOM);
    expect(zoom).toBeGreaterThan(SMALL_MAP_WIDEST);
    const middle = worldSpot(PARK, zoom);
    const there = worldSpot(near, zoom);
    expect(Math.abs(there.x - middle.x)).toBeLessThanOrEqual(size.width / 2 - 20);
    expect(Math.abs(there.y - middle.y)).toBeLessThanOrEqual(size.height / 2 - 20);
  });

  it('goes by the furthest of them, and a taller map need not move out as far', () => {
    const near = { lat: PARK.lat - 0.003, lng: PARK.lng + 0.004 };
    expect(zoomToShow(PARK, [near, { lat: PARK.lat, lng: PARK.lng + 0.002 }], size)).toBe(zoomToShow(PARK, [near], size));
    expect(zoomToShow(PARK, [near], { width: 358, height: 300 })).toBeGreaterThan(zoomToShow(PARK, [near], size));
  });

  it('never goes so far out that the streets are lost', () => {
    expect(zoomToShow(PARK, [SEVILLE], size)).toBe(SMALL_MAP_WIDEST);
  });
});

describe('gathering with one day on show', () => {
  const close = [pin('a', 41.4, 2.15), pin('b', 41.4001, 2.1501), pin('c', 41.4002, 2.1502)];

  it('gathers nothing when told to keep every pin apart', () => {
    expect(gather(close, 5)).toHaveLength(1);
    expect(gather(close, 5, null, undefined, true)).toHaveLength(3);
  });

  it("never gathers a day's stops or its dots, whatever is beside them", () => {
    const mixed = [pin('a', 41.4, 2.15, '#E0489E', { kind: 'stop', number: 1 }), pin('b', 41.4001, 2.1501, '#E0489E', { kind: 'dot' }), pin('c', 41.4002, 2.1502), pin('d', 41.4003, 2.1503)];
    const spots = gather(mixed, 5);
    expect(spots.map((s) => s.key).sort()).toEqual(['a', 'b', 'c+d']);
  });

  it('gathers the things a group did like ideas: close together they are one pin with a count', () => {
    const did = close.map((p) => ({ ...p, kind: 'done' as const }));
    const spots = gather(did, 5);
    expect(spots).toHaveLength(1);
    expect(spots[0].pins).toHaveLength(3);
    // The one that is open still stands by itself.
    expect(gather(did, 5, 'b').map((s) => s.key).sort()).toEqual(['a+c', 'b']);
    // And close in, each is its own.
    expect(gather(did, 18)).toHaveLength(3);
  });
});
