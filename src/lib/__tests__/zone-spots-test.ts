import { onEarth, pinStart, ZONE_ZOOM } from '../places';
import { deviceSpot, zoneSpot } from '../zone-spots';
import table from '../zone-spots.json';

const far = (a: { lat: number; lng: number } | null, lat: number, lng: number) => (a ? Math.max(Math.abs(a.lat - lat), Math.abs(a.lng - lng)) : Infinity);

describe('where a time zone is', () => {
  it('is the city the zone is named after, to the nearest degree', () => {
    expect(far(zoneSpot('America/Los_Angeles'), 34.05, -118.24)).toBeLessThanOrEqual(1);
    expect(far(zoneSpot('America/Chicago'), 41.88, -87.63)).toBeLessThanOrEqual(1);
    expect(far(zoneSpot('America/New_York'), 40.71, -74.01)).toBeLessThanOrEqual(1);
    expect(far(zoneSpot('Europe/London'), 51.51, -0.13)).toBeLessThanOrEqual(1);
    expect(far(zoneSpot('Asia/Tokyo'), 35.68, 139.69)).toBeLessThanOrEqual(1);
    expect(far(zoneSpot('Australia/Sydney'), -33.87, 151.21)).toBeLessThanOrEqual(1);
    expect(far(zoneSpot('America/Sao_Paulo'), -23.55, -46.63)).toBeLessThanOrEqual(1);
  });

  it('knows a zone by the older name a device may still use', () => {
    expect(zoneSpot('Asia/Calcutta')).toEqual(zoneSpot('Asia/Kolkata'));
    expect(zoneSpot('Europe/Kiev')).toEqual(zoneSpot('Europe/Kyiv'));
    expect(zoneSpot('America/Buenos_Aires')).toEqual(zoneSpot('America/Argentina/Buenos_Aires'));
    expect(zoneSpot('Asia/Saigon')).toEqual(zoneSpot('Asia/Ho_Chi_Minh'));
    expect(zoneSpot('US/Pacific')).toEqual(zoneSpot('America/Los_Angeles'));
    expect(zoneSpot('Asia/Kolkata')).not.toBeNull();
  });

  it('is nothing for a zone that is nowhere in particular, or not a zone at all', () => {
    for (const zone of ['UTC', 'Etc/UTC', 'GMT', 'Etc/GMT+5', '', 'Mars/Olympus', 'america/chicago', 'toString', 'constructor', '__proto__']) {
      expect(zoneSpot(zone)).toBeNull();
    }
    expect(zoneSpot(null)).toBeNull();
    expect(zoneSpot(undefined)).toBeNull();
  });

  it('has a spot on the earth for every zone in the table, in whole degrees', () => {
    const names = Object.keys(table.spots);
    expect(names.length).toBeGreaterThan(500);
    for (const name of names) {
      const spot = zoneSpot(name);
      expect(spot).not.toBeNull();
      expect(onEarth(spot?.lat, spot?.lng)).toBe(true);
      expect(Number.isInteger(spot?.lat) && Number.isInteger(spot?.lng)).toBe(true);
    }
    expect(table.version).toMatch(/^\d{4}[a-z]$/);
  });

  it("gives the map for dropping a pin somewhere to open that is this device's part of the world", () => {
    const spot = deviceSpot();
    // The computer running this has a time zone of its own, which may be one with no place.
    if (spot) expect(pinStart(null, null, spot)).toEqual({ ...spot, zoom: ZONE_ZOOM });
    else expect(pinStart(null, null, spot).zoom).toBe(1);
    // Someone on the west coast of the United States is no longer started over the north of Africa.
    const west = pinStart(null, null, zoneSpot('America/Los_Angeles'));
    expect(west.lng).toBeLessThan(-100);
    expect(west.zoom).toBe(ZONE_ZOOM);
  });
});
