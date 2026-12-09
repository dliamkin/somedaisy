import {
  distanceKm,
  distanceWords,
  googleMapsLink,
  makePlace,
  mapsKind,
  mapsLinks,
  middleOf,
  milesFor,
  nearby,
  NEARBY_KM,
  NO_PLACES,
  onEarth,
  phoneBrowser,
  canDropPin,
  PIN_ZOOM_MIN,
  movedPlace,
  pinPlace,
  pinStart,
  PLACE_FROM_LINK,
  placeForLink,
  placeFromLink,
  placeLine,
  placeOf,
  round5,
  ROUTE_STOPS,
  routeLink,
  SAME_AREA_KM,
  samePlace,
  searchHint,
  shortArea,
  ZONE_ZOOM,
  type Place,
} from '../places';

const PARK: Place = { name: 'Park Güell', area: 'Gràcia, Barcelona, Spain', lat: 41.4145, lng: 2.1527, source: 'search' };
const CATHEDRAL: Place = { name: 'Cathedral of Barcelona', area: 'Gothic Quarter, Barcelona, Spain', lat: 41.3839, lng: 2.1762, source: 'search' };
const CASA_VICENS = { lat: 41.4035, lng: 2.1506 };
const SEVILLE = { lat: 37.3891, lng: -5.9845 };

describe('makePlace', () => {
  it('tidies a place the way it is saved', () => {
    expect(makePlace({ name: '  Park \n Güell ', area: ' Gràcia,  Barcelona ', lat: 41.41449999, lng: 2.152712345, source: 'search' })).toEqual({
      name: 'Park Güell',
      area: 'Gràcia, Barcelona',
      lat: 41.4145,
      lng: 2.15271,
      source: 'search',
    });
  });

  it('keeps a place with no area, as an empty one', () => {
    expect(makePlace({ name: 'Our spot', lat: 1, lng: 2, source: 'pin' })).toEqual({ name: 'Our spot', area: '', lat: 1, lng: 2, source: 'pin' });
  });

  it('cuts a name and an area to what the database keeps', () => {
    const made = makePlace({ name: 'n'.repeat(200), area: 'a'.repeat(200), lat: 1, lng: 2, source: 'pin' });
    expect([made?.name.length, made?.area.length]).toEqual([120, 160]);
  });

  it('is nothing without a name, or off the earth', () => {
    expect(makePlace({ name: '   ', lat: 1, lng: 2, source: 'pin' })).toBeNull();
    expect(makePlace({ name: 5, lat: 1, lng: 2, source: 'pin' })).toBeNull();
    expect(makePlace({ name: 'x', lat: 91, lng: 2, source: 'pin' })).toBeNull();
    expect(makePlace({ name: 'x', lat: 1, lng: -181, source: 'pin' })).toBeNull();
    expect(makePlace({ name: 'x', lat: '1', lng: 2, source: 'pin' })).toBeNull();
    expect(makePlace({ name: 'x', lat: Number.NaN, lng: 2, source: 'pin' })).toBeNull();
  });
});

describe('placeOf', () => {
  it('reads a place the database holds', () => {
    expect(placeOf({ ...PARK })).toEqual(PARK);
    expect(placeOf({ name: 'Our spot', lat: 1, lng: 2, source: 'pin' })).toEqual({ name: 'Our spot', area: '', lat: 1, lng: 2, source: 'pin' });
  });

  it('is nothing for no place, or for anything that is not one', () => {
    for (const value of [null, undefined, 'Park Güell', 7, [], {}, { ...PARK, source: 'guess' }, { ...PARK, lat: '41.4' }, { ...PARK, name: '' }, { ...PARK, lng: 500 }]) {
      expect(placeOf(value)).toBeNull();
    }
  });
});

describe('samePlace', () => {
  it('tells a changed place from an unchanged one', () => {
    expect(samePlace(PARK, { ...PARK })).toBe(true);
    expect(samePlace(PARK, { ...PARK, name: 'The park' })).toBe(false);
    expect(samePlace(PARK, { ...PARK, lat: 41.4146 })).toBe(false);
    expect(samePlace(PARK, null)).toBe(false);
    expect(samePlace(null, null)).toBe(true);
  });
});

describe('onEarth and round5', () => {
  it('knows the ends of the earth', () => {
    expect(onEarth(90, 180)).toBe(true);
    expect(onEarth(-90, -180)).toBe(true);
    expect(onEarth(90.1, 0)).toBe(false);
    expect(onEarth(0, 180.1)).toBe(false);
    expect(onEarth(Infinity, 0)).toBe(false);
  });

  it('keeps five decimal places', () => {
    expect(round5(41.41449999)).toBe(41.4145);
    expect(round5(-2.152716)).toBe(-2.15272);
  });
});

describe('distanceKm', () => {
  it('is nothing from a place to itself', () => {
    expect(distanceKm(PARK, PARK)).toBe(0);
  });

  it('measures a short walk and a long trip, as the crow flies', () => {
    // Park Güell to Casa Vicens is a little over a kilometre. Barcelona to Seville is about 830.
    expect(distanceKm(PARK, CASA_VICENS)).toBeGreaterThan(1.1);
    expect(distanceKm(PARK, CASA_VICENS)).toBeLessThan(1.4);
    expect(distanceKm(PARK, SEVILLE)).toBeGreaterThan(810);
    expect(distanceKm(PARK, SEVILLE)).toBeLessThan(850);
  });

  it('is the same both ways, and takes the short way round the date line', () => {
    expect(distanceKm(PARK, SEVILLE)).toBeCloseTo(distanceKm(SEVILLE, PARK), 9);
    expect(distanceKm({ lat: 0, lng: 179.5 }, { lat: 0, lng: -179.5 })).toBeLessThan(120);
  });

  it('is half the world for opposite sides of it', () => {
    expect(distanceKm({ lat: 0, lng: 0 }, { lat: 0, lng: 180 })).toBeCloseTo(Math.PI * 6371, 0);
  });
});

describe('middleOf', () => {
  it('is nothing for no points, and the point itself for one', () => {
    expect(middleOf([])).toBeNull();
    expect(middleOf([PARK])).toEqual({ lat: PARK.lat, lng: PARK.lng });
  });

  it('is between the points', () => {
    const middle = middleOf([PARK, CATHEDRAL])!;
    expect(middle.lat).toBeCloseTo((PARK.lat + CATHEDRAL.lat) / 2, 3);
    expect(middle.lng).toBeCloseTo((PARK.lng + CATHEDRAL.lng) / 2, 3);
  });

  it('is on the date line for points either side of it, not on the far side of the world', () => {
    const middle = middleOf([
      { lat: 10, lng: 179 },
      { lat: 10, lng: -179 },
    ])!;
    expect(Math.abs(middle.lng)).toBeCloseTo(180, 3);
    expect(middle.lat).toBeCloseTo(10, 1);
  });

  it('still answers for points that cancel out', () => {
    expect(middleOf([{ lat: 0, lng: 0 }, { lat: 0, lng: 180 }])).toEqual({ lat: 0, lng: 0 });
  });
});

describe('nearby', () => {
  const ideas = [
    { id: 'vicens', at: CASA_VICENS },
    { id: 'cathedral', at: CATHEDRAL },
    { id: 'nowhere', at: null },
    { id: 'seville', at: SEVILLE },
    { id: 'gate', at: { lat: 41.4138, lng: 2.153 } },
  ];

  it('finds what is within a short walk, nearest first, and leaves out what has no place', () => {
    const found = nearby(PARK, ideas, (idea) => idea.at);
    expect(found.map((f) => f.thing.id)).toEqual(['gate', 'vicens']);
    expect(found[0].km).toBeLessThan(found[1].km);
  });

  it('reaches as far as it is told to', () => {
    expect(nearby(PARK, ideas, (idea) => idea.at, 5).map((f) => f.thing.id)).toEqual(['gate', 'vicens', 'cathedral']);
    expect(nearby(PARK, ideas, (idea) => idea.at, 0.01)).toEqual([]);
  });

  it('takes a short walk to be a kilometre and a half', () => {
    expect(NEARBY_KM).toBe(1.5);
  });
});

describe('searchHint', () => {
  const ideas = [
    { list_id: 'barcelona', place: PARK },
    { list_id: 'barcelona', place: CATHEDRAL },
    { list_id: 'seville', place: { name: 'Alcázar', area: 'Seville, Spain', ...SEVILLE, source: 'search' } },
    { list_id: 'seville', place: null },
    { list_id: 'madrid' },
  ];

  it('is the middle of the places on the list the idea is going on', () => {
    expect(searchHint(ideas, 'seville')).toEqual(SEVILLE);
    expect(searchHint(ideas, 'barcelona')).toEqual(middleOf([PARK, CATHEDRAL]));
  });

  it('is the middle of all the group has when that list has no places yet', () => {
    expect(searchHint(ideas, 'madrid')).toEqual(middleOf([PARK, CATHEDRAL, SEVILLE]));
    expect(searchHint(ideas, null)).toEqual(middleOf([PARK, CATHEDRAL, SEVILLE]));
  });

  it('is nothing for a group with no places', () => {
    expect(searchHint([{ list_id: 'a' }, { list_id: 'b', place: 'somewhere' }], 'a')).toBeNull();
    expect(searchHint([], 'a')).toBeNull();
  });
});

describe('saying a distance', () => {
  it('says kilometres with one decimal place under ten, and none from there', () => {
    expect(distanceWords(0.6)).toBe('0.6 km');
    expect(distanceWords(1.14)).toBe('1.1 km');
    expect(distanceWords(9.94)).toBe('9.9 km');
    expect(distanceWords(9.96)).toBe('10 km');
    expect(distanceWords(832.4)).toBe('832 km');
  });

  it('says miles where miles are used', () => {
    expect(distanceWords(1.609344, true)).toBe('1.0 mi');
    expect(distanceWords(0.6, true)).toBe('0.4 mi');
    expect(distanceWords(100, true)).toBe('62 mi');
  });

  it('does not say "0.0"', () => {
    expect(distanceWords(0)).toBe('under 0.1 km');
    expect(distanceWords(0.04)).toBe('under 0.1 km');
    expect(distanceWords(0.05)).toBe('0.1 km');
    expect(distanceWords(-3)).toBe('under 0.1 km');
    expect(distanceWords(0.05, true)).toBe('under 0.1 mi');
  });

  it('knows which regions use miles', () => {
    for (const locale of ['en-US', 'en_US', 'es-US', 'en-GB', 'en-Latn-US', 'en-lr', 'my-MM']) expect(milesFor(locale)).toBe(true);
    for (const locale of ['en-AU', 'es-ES', 'fr-CA', 'en', 'de', '', null, undefined]) expect(milesFor(locale)).toBe(false);
  });
});

describe('the line on a card', () => {
  it('drops the country from an area of three parts or more', () => {
    expect(shortArea('Gothic Quarter, Barcelona, Spain')).toBe('Gothic Quarter, Barcelona');
    expect(shortArea('Pla de la Seu, Gothic Quarter, Barcelona, Spain')).toBe('Pla de la Seu, Gothic Quarter, Barcelona');
    expect(shortArea('Barcelona, Spain')).toBe('Barcelona, Spain');
    expect(shortArea('Spain')).toBe('Spain');
    expect(shortArea('')).toBe('');
  });

  it('says where a place is when its name is the idea’s own', () => {
    expect(placeLine(CATHEDRAL, 'Cathedral of Barcelona')).toBe('Gothic Quarter, Barcelona');
    expect(placeLine(CATHEDRAL, '  cathedral of barcelona ')).toBe('Gothic Quarter, Barcelona');
  });

  it('says the name of a place that has one of its own', () => {
    expect(placeLine(PARK, 'Walk up to see the view')).toBe('Park Güell');
  });

  it('says the name when there is no area to say instead', () => {
    expect(placeLine({ ...PARK, area: '' }, 'Park Güell')).toBe('Park Güell');
  });
});

describe('placeFromLink', () => {
  it("reads Google's own note of exactly where a place is, ahead of the middle of the map", () => {
    const link = 'https://www.google.com/maps/place/Park+G%C3%BCell/@41.4144948,2.1505121,17z/data=!3m1!4b1!4m6!3m5!1s0x12a4ae2e0d4f5c0d:0x1!8m2!3d41.4144948!4d2.1526945!16zL20vMDFfXzE?entry=ttu';
    expect(placeFromLink(link)).toEqual({ lat: 41.41449, lng: 2.15269, name: 'Park Güell' });
  });

  it('reads coordinates after an @', () => {
    expect(placeFromLink('https://www.google.com/maps/@41.3839,2.1762,15z')).toEqual({ lat: 41.3839, lng: 2.1762, name: null });
    expect(placeFromLink('https://www.google.com/maps/place/Catedral+de+Barcelona/@41.3839,2.1762,17z')).toEqual({ lat: 41.3839, lng: 2.1762, name: 'Catedral de Barcelona' });
    expect(placeFromLink('https://www.google.es/maps/search/tapas/@41.38,2.17,14z')).toEqual({ lat: 41.38, lng: 2.17, name: 'tapas' });
  });

  it('reads a q= or query= with two numbers', () => {
    expect(placeFromLink('https://maps.google.com/?q=41.4145,2.1527')).toEqual({ lat: 41.4145, lng: 2.1527, name: null });
    expect(placeFromLink('https://www.google.com/maps?q=41.4145%2C2.1527')).toEqual({ lat: 41.4145, lng: 2.1527, name: null });
    expect(placeFromLink('https://www.google.com/maps/search/?api=1&query=41.4145%2C2.1527')).toEqual({ lat: 41.4145, lng: 2.1527, name: null });
    expect(placeFromLink('https://maps.google.com/?q=loc:41.4145,+2.1527')).toEqual({ lat: 41.4145, lng: 2.1527, name: null });
  });

  it('reads an ll= with two numbers, and the name beside it', () => {
    expect(placeFromLink('https://maps.apple.com/?ll=41.4145,2.1527&q=Park%20G%C3%BCell')).toEqual({ lat: 41.4145, lng: 2.1527, name: 'Park Güell' });
    expect(placeFromLink('https://maps.apple.com/place?coordinate=41.4145,2.1527&name=Park+G%C3%BCell')).toEqual({ lat: 41.4145, lng: 2.1527, name: 'Park Güell' });
    expect(placeFromLink('https://maps.google.com/maps?ll=-33.8666,151.1957&z=15')).toEqual({ lat: -33.8666, lng: 151.1957, name: null });
  });

  it('reads the other maps people share from', () => {
    expect(placeFromLink('https://www.openstreetmap.org/?mlat=41.4145&mlon=2.1527#map=17/41.41000/2.15000')).toEqual({ lat: 41.4145, lng: 2.1527, name: null });
    expect(placeFromLink('https://www.openstreetmap.org/#map=17/41.4145/2.1527')).toEqual({ lat: 41.4145, lng: 2.1527, name: null });
    expect(placeFromLink('https://www.bing.com/maps?cp=41.4145~2.1527&lvl=16')).toEqual({ lat: 41.4145, lng: 2.1527, name: null });
    expect(placeFromLink('https://www.waze.com/ul?ll=41.4145%2C2.1527&navigate=yes')).toEqual({ lat: 41.4145, lng: 2.1527, name: null });
    expect(placeFromLink('https://www.waze.com/live-map/directions?to=ll.41.4145%2C2.1527')).toEqual({ lat: 41.4145, lng: 2.1527, name: null });
    expect(placeFromLink('https://www.google.com/maps/dir/?api=1&destination=41.4145,2.1527')).toEqual({ lat: 41.4145, lng: 2.1527, name: null });
  });

  it('keeps five decimal places, south and west included', () => {
    expect(placeFromLink('https://www.google.com/maps/@-33.86661234,-151.19571234,15z')).toEqual({ lat: -33.86661, lng: -151.19571, name: null });
  });

  it('is nothing for a map link with no coordinates in it', () => {
    for (const link of [
      'https://maps.app.goo.gl/AbCdEf123',
      'https://www.google.com/maps/place/Park+G%C3%BCell/',
      'https://www.google.com/maps/search/?api=1&query=Park+G%C3%BCell',
      'https://maps.apple.com/?q=Park%20G%C3%BCell',
      'https://www.google.com/maps',
    ]) {
      expect(placeFromLink(link)).toBeNull();
    }
  });

  it('is nothing for coordinates that are not on the earth, or are the empty spot', () => {
    expect(placeFromLink('https://www.google.com/maps/@91.5,2.1527,15z')).toBeNull();
    expect(placeFromLink('https://maps.google.com/?q=41.4,181.2')).toBeNull();
    expect(placeFromLink('https://maps.google.com/?q=0,0')).toBeNull();
  });

  it('is nothing for a link that is not to a map, whatever numbers are in it', () => {
    for (const link of [
      'https://example.com/?q=41.4145,2.1527',
      'https://example.com/maps/@41.4145,2.1527,15z',
      'https://www.google.com/search?q=41.4145,2.1527',
      'https://notgoogle.com/maps/@41.4145,2.1527,15z',
      'https://maps.google.com.evil.example/?q=41.4145,2.1527',
      'geo:41.4145,2.1527',
      'not a link',
      '',
      null,
      undefined,
    ]) {
      expect(placeFromLink(link)).toBeNull();
    }
  });

  it('does not take numbers for a name', () => {
    expect(placeFromLink('https://www.google.com/maps/place/41.4145,2.1527/@41.4145,2.1527,17z')?.name).toBeNull();
    expect(placeFromLink('https://www.google.com/maps/place/41%C2%B024%2752.2%22N+2%C2%B009%2709.7%22E/@41.4145,2.1527,17z')?.name).toBe('41°24\'52.2"N 2°09\'09.7"E');
  });
});

describe('the link to a maps app', () => {
  it('knows which kind suits where the app is running', () => {
    expect(mapsKind('android')).toBe('android');
    expect(mapsKind('ios')).toBe('apple');
    expect(mapsKind('web', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15')).toBe('apple');
    expect(mapsKind('web', 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('apple');
    expect(mapsKind('web', 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBe('web');
    expect(mapsKind('web', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('web');
    expect(mapsKind('web', null)).toBe('web');
  });

  it("is Google's universal link, with the coordinates and no key", () => {
    expect(googleMapsLink(PARK)).toBe('https://www.google.com/maps/search/?api=1&query=41.4145%2C2.1527');
    expect(mapsLinks(PARK, 'web')).toEqual(['https://www.google.com/maps/search/?api=1&query=41.4145%2C2.1527']);
  });

  it("hands the Android phone's maps app the coordinates with the name as a label, then falls back to the web", () => {
    expect(mapsLinks(PARK, 'android')).toEqual(['geo:0,0?q=41.4145,2.1527(Park%20G%C3%BCell)', 'https://www.google.com/maps/search/?api=1&query=41.4145%2C2.1527']);
  });

  it('gives Apple Maps the coordinates and the name', () => {
    expect(mapsLinks(PARK, 'apple')).toEqual(['https://maps.apple.com/place?coordinate=41.4145,2.1527&name=Park%20G%C3%BCell']);
  });

  it('does without a label when there is no name, and keeps brackets out of one', () => {
    expect(mapsLinks({ lat: 1.5, lng: -2.5 }, 'android')[0]).toBe('geo:0,0?q=1.5,-2.5');
    expect(mapsLinks({ lat: 1.5, lng: -2.5, name: '  ' }, 'apple')).toEqual(['https://maps.apple.com/place?coordinate=1.5,-2.5']);
    expect(mapsLinks({ lat: 1.5, lng: -2.5, name: 'Bar (the old one) & grill' }, 'android')[0]).toBe('geo:0,0?q=1.5,-2.5(Bar%20the%20old%20one%20%26%20grill)');
  });

  it('never carries a key', () => {
    for (const kind of ['android', 'apple', 'web'] as const) {
      for (const link of mapsLinks(PARK, kind)) expect(link).not.toMatch(/key=/i);
    }
  });
});

describe('the missing update', () => {
  it('is named, with no dash in what is said', () => {
    expect(NO_PLACES).toContain('update 039');
    expect(NO_PLACES).not.toMatch(/[—–]/);
  });
});

describe('placeForLink', () => {
  const full = 'https://www.google.com/maps/place/Park+G%C3%BCell/@41.4144948,2.1505121,17z/data=!8m2!3d41.4144948!4d2.1526945';

  it('is the place a map link carries, named by the link, with no area', () => {
    expect(placeForLink(full, null, 'An afternoon out')).toEqual({ name: 'Park Güell', area: '', lat: 41.41449, lng: 2.15269, source: 'link' });
  });

  it('is named after the idea when the link has no name to give', () => {
    expect(placeForLink('https://maps.google.com/?q=41.4145,2.1527', null, '  Picnic in the park ')).toEqual({ name: 'Picnic in the park', area: '', lat: 41.4145, lng: 2.1527, source: 'link' });
  });

  it('still has a name when neither has one', () => {
    expect(placeForLink('https://maps.google.com/?q=41.4145,2.1527', null, '  ')?.name).toBe(PLACE_FROM_LINK);
  });

  it('is read from where a short link ended up', () => {
    expect(placeForLink('https://maps.app.goo.gl/AbCdEf123', full, '')).toEqual({ name: 'Park Güell', area: '', lat: 41.41449, lng: 2.15269, source: 'link' });
  });

  it('goes by the link as typed before where it ended up', () => {
    expect(placeForLink('https://maps.google.com/?q=1.5,2.5', full, 'Here')).toMatchObject({ lat: 1.5, lng: 2.5 });
  });

  it('is nothing for a link that says nothing about a place, and nothing is said', () => {
    expect(placeForLink('https://www.youtube.com/watch?v=abc', null, 'A film')).toBeNull();
    expect(placeForLink('https://maps.app.goo.gl/AbCdEf123', null, 'A park')).toBeNull();
    expect(placeForLink('https://maps.app.goo.gl/AbCdEf123', 'https://consent.google.com/m?gl=ES', 'A park')).toBeNull();
    expect(placeForLink(null, undefined, 'A park')).toBeNull();
  });
});

describe('dropping a pin', () => {
  it('opens on the place the idea had, close enough to nudge', () => {
    expect(pinStart({ lat: 41.4145, lng: 2.1527 }, { lat: 37.39, lng: -5.98 })).toEqual({ lat: 41.4145, lng: 2.1527, zoom: 16 });
  });

  it("opens near the group's other places when the idea had none, far enough out to find the way", () => {
    expect(pinStart(null, { lat: 37.39, lng: -5.98 })).toEqual({ lat: 37.39, lng: -5.98, zoom: 13 });
    expect(pinStart(undefined, { lat: 37.39, lng: -5.98 }).zoom).toBe(13);
  });

  it("opens on the part of the world the device's clock is set to for a group with no places yet", () => {
    expect(pinStart(null, null, { lat: 34, lng: -118 })).toEqual({ lat: 34, lng: -118, zoom: ZONE_ZOOM });
    // A few countries wide: nearer than the whole world, and nowhere near close enough to be anyone's street.
    expect(ZONE_ZOOM).toBeGreaterThan(1);
    expect(ZONE_ZOOM).toBeLessThanOrEqual(4);
    expect(canDropPin(pinStart(null, null, { lat: 34, lng: -118 }).zoom)).toBe(false);
  });

  it("goes by the idea's place, then the group's places, before the device's time zone", () => {
    expect(pinStart({ lat: 41.4145, lng: 2.1527 }, null, { lat: 34, lng: -118 }).zoom).toBe(16);
    expect(pinStart(null, { lat: 37.39, lng: -5.98 }, { lat: 34, lng: -118 })).toEqual({ lat: 37.39, lng: -5.98, zoom: 13 });
  });

  it('opens on the whole world when the device will not say, and never on anywhere that is not on the earth', () => {
    expect(pinStart(null, null).zoom).toBe(1);
    expect(pinStart(null, null, null).zoom).toBe(1);
    expect(pinStart(null, null, { lat: 95, lng: 0 }).zoom).toBe(1);
    expect(pinStart({ lat: 95, lng: 0 }, null).zoom).toBe(1);
    expect(pinStart({ lat: 95, lng: 0 }, { lat: 1, lng: 2 })).toEqual({ lat: 1, lng: 2, zoom: 13 });
  });

  it('can only be dropped once the map is close enough to mean one spot', () => {
    expect(canDropPin(PIN_ZOOM_MIN)).toBe(true);
    expect(canDropPin(16.4)).toBe(true);
    expect(canDropPin(PIN_ZOOM_MIN - 0.1)).toBe(false);
    expect(canDropPin(1)).toBe(false);
    expect(canDropPin(null)).toBe(false);
    expect(canDropPin(undefined)).toBe(false);
    // Where the map opens near the group's places is already close enough. The whole world is not.
    expect(canDropPin(pinStart(null, { lat: 1, lng: 2 }).zoom)).toBe(true);
    expect(canDropPin(pinStart(null, null).zoom)).toBe(false);
  });

  it('makes a place of the name and the spot under the pin, with no area', () => {
    expect(pinPlace("  Grandma's  house ", { lat: 41.41449999, lng: 2.152712345 })).toEqual({ name: "Grandma's house", area: '', lat: 41.4145, lng: 2.15271, source: 'pin' });
  });

  it('is one the app reads back the same from the database', () => {
    const place = pinPlace('The lookout', { lat: -33.8666, lng: 151.1957 });
    expect(placeOf(JSON.parse(JSON.stringify(place)))).toEqual(place);
  });

  it('is nothing without a name or a spot', () => {
    expect(pinPlace('   ', { lat: 1, lng: 2 })).toBeNull();
    expect(pinPlace('The lookout', null)).toBeNull();
    expect(pinPlace('The lookout', undefined)).toBeNull();
    expect(pinPlace('The lookout', { lat: 95, lng: 2 })).toBeNull();
  });

  it('counts a map slid round the world back to where it really is', () => {
    expect(pinPlace('Here', { lat: 10, lng: 362.5 })).toMatchObject({ lat: 10, lng: 2.5 });
    expect(pinPlace('Here', { lat: 10, lng: -182 })).toMatchObject({ lat: 10, lng: 178 });
    expect(pinPlace('Here', { lat: 10, lng: -5.98 })).toMatchObject({ lat: 10, lng: -5.98 });
  });

  it('keeps the area of a place whose pin was only put right, and makes it a pin', () => {
    // About 150 metres north: the other gate of the same park.
    expect(movedPlace(PARK, 'Park Güell', { lat: 41.41585, lng: 2.1527 })).toEqual({ name: 'Park Güell', area: 'Gràcia, Barcelona, Spain', lat: 41.41585, lng: 2.1527, source: 'pin' });
    expect(distanceKm(PARK, { lat: 41.41585, lng: 2.1527 })).toBeLessThan(SAME_AREA_KM);
  });

  it('takes the name typed on the map', () => {
    expect(movedPlace(PARK, '  The lizard  park ', { lat: 41.41585, lng: 2.1527 })).toMatchObject({ name: 'The lizard park', area: 'Gràcia, Barcelona, Spain' });
  });

  it('drops the area once the pin has gone too far for it to be true', () => {
    // About three kilometres away, which may be another part of town.
    const far = { lat: 41.4415, lng: 2.1527 };
    expect(distanceKm(PARK, far)).toBeGreaterThan(SAME_AREA_KM);
    expect(movedPlace(PARK, "Grandma's house", far)).toEqual({ name: "Grandma's house", area: '', lat: 41.4415, lng: 2.1527, source: 'pin' });
  });

  it('leaves a place as it was when the pin was not moved, apart from its name', () => {
    expect(movedPlace(PARK, 'Park Güell', { lat: 41.4145, lng: 2.1527 })).toEqual(PARK);
    // The map can give back the same spot a hair off.
    expect(movedPlace(PARK, 'Park Güell', { lat: 41.414501, lng: 2.152699 })).toEqual(PARK);
    expect(movedPlace(PARK, 'The lizard park', { lat: 41.4145, lng: 2.1527 })).toEqual({ ...PARK, name: 'The lizard park' });
    expect(movedPlace({ ...PARK, source: 'link' }, 'Park Güell', { lat: 41.4145, lng: 2.1527 })?.source).toBe('link');
  });

  it('is nothing without a name or a spot on the earth', () => {
    expect(movedPlace(PARK, '   ', { lat: 41.41585, lng: 2.1527 })).toBeNull();
    expect(movedPlace(PARK, 'Park Güell', null)).toBeNull();
    expect(movedPlace(PARK, 'Park Güell', { lat: 95, lng: 2 })).toBeNull();
  });
});

describe('a route through a run of stops', () => {
  const a = { lat: 41.3847, lng: 2.1816 };
  const b = { lat: 41.3809, lng: 2.1735 };
  const c = { lat: 41.3784, lng: 2.1925 };

  it("is Google's directions link from the first stop to the last, with the rest between, and no key", () => {
    expect(routeLink([a, b, c], false)).toEqual({ link: 'https://www.google.com/maps/dir/?api=1&origin=41.3847%2C2.1816&destination=41.3784%2C2.1925&waypoints=41.3809%2C2.1735', carried: 3 });
    expect(routeLink([a, b, c], false)?.link).not.toMatch(/key=/i);
  });

  it('has no stops between for a run of two', () => {
    expect(routeLink([a, c], false)).toEqual({ link: 'https://www.google.com/maps/dir/?api=1&origin=41.3847%2C2.1816&destination=41.3784%2C2.1925', carried: 2 });
  });

  it('puts a bar between the stops in the middle, written the way a link needs it', () => {
    const d = { lat: 41.4, lng: 2.2 };
    expect(routeLink([a, b, c, d], false)?.link).toContain('waypoints=41.3809%2C2.1735%7C41.3784%2C2.1925');
  });

  it('is not a route for one stop or none', () => {
    expect(routeLink([a], false)).toBeNull();
    expect(routeLink([], false)).toBeNull();
  });

  it("carries five stops in a phone's browser and eleven anywhere else, leaving the rest off the end", () => {
    const many = Array.from({ length: 14 }, (_, n) => ({ lat: 41 + n * 0.01, lng: 2 }));
    const narrow = routeLink(many, true)!;
    expect(narrow.carried).toBe(ROUTE_STOPS.phoneBrowser);
    expect(narrow.link).toContain('destination=41.04%2C2');
    expect(narrow.link.split('%7C')).toHaveLength(3);
    const wide = routeLink(many, false)!;
    expect(wide.carried).toBe(ROUTE_STOPS.elsewhere);
    expect(wide.link).toContain('destination=41.1%2C2');
    expect(wide.link.split('%7C')).toHaveLength(9);
    expect(wide.link.length).toBeLessThan(2048);
  });

  it("knows a phone's browser from the app and from a computer's", () => {
    expect(phoneBrowser('web', 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131.0 Mobile Safari/537.36')).toBe(true);
    expect(phoneBrowser('web', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X)')).toBe(true);
    expect(phoneBrowser('web', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false);
    expect(phoneBrowser('android', 'anything')).toBe(false);
    expect(phoneBrowser('web', null)).toBe(false);
  });
});
