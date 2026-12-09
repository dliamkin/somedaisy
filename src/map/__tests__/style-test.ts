import { contrast } from '@/lib/covers';
import { dark as darkTheme, light as lightTheme } from '@/lib/theme';

import { MAP_DARK, MAP_LIGHT, mapColors, type MapColors } from '../palette';
import { MAP_CREDIT, MAP_CREDIT_LINE, STYLE } from '../provider';
import { recolor, type MapStyle, type StyleLayer } from '../style';

// The project has no types for Node's own tools, and reading a file is only needed here and in
// the test beside this one, so the little that is used is described where it is used.
declare const __dirname: string;
const fs = jest.requireActual<{ readFileSync: (file: string, encoding: 'utf8') => string; readdirSync: (folder: string) => string[] }>('fs');
const path = jest.requireActual<{ join: (...parts: string[]) => string }>('path');

/** A style the size of a thumbnail, with one layer of each kind the provider's styles have. */
const style: MapStyle = {
  version: 8,
  sources: { openmaptiles: { type: 'vector', url: 'https://tiles.example.org/planet' } },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': 'rgb(12,12,12)' } },
    { id: 'shaded', type: 'raster', source: 'ne2_shaded' },
    { id: 'water', type: 'fill', 'source-layer': 'water', paint: { 'fill-color': 'rgb(27,27,29)', 'fill-antialias': false } },
    { id: 'park', type: 'fill', 'source-layer': 'park', paint: { 'fill-color': '#ccc' } },
    { id: 'landcover_wood', type: 'fill', 'source-layer': 'landcover', paint: { 'fill-color': '#222', 'fill-pattern': 'wood-pattern' } },
    { id: 'landcover_glacier', type: 'fill', 'source-layer': 'landcover', paint: { 'fill-color': '#fff' } },
    { id: 'landuse_residential', type: 'fill', 'source-layer': 'landuse', paint: { 'fill-color': '#111' } },
    { id: 'landuse_park', type: 'fill', 'source-layer': 'landuse', paint: { 'fill-color': '#222' } },
    { id: 'building', type: 'fill', 'source-layer': 'building', paint: { 'fill-color': '#0a0a0a', 'fill-outline-color': '#1b1b1d' } },
    { id: 'waterway', type: 'line', 'source-layer': 'waterway', paint: { 'line-color': '#1b1b1d', 'line-width': 2 } },
    { id: 'road_pier', type: 'line', 'source-layer': 'transportation', paint: { 'line-color': '#0c0c0c' } },
    { id: 'highway_minor', type: 'line', 'source-layer': 'transportation', paint: { 'line-color': '#181818' } },
    { id: 'highway_major_casing', type: 'line', 'source-layer': 'transportation', paint: { 'line-color': 'rgba(60,60,60,0.8)' } },
    { id: 'highway_major_inner', type: 'line', 'source-layer': 'transportation', paint: { 'line-color': ['interpolate', ['linear'], ['zoom'], 5, '#111', 6, '#222'] } },
    { id: 'railway', type: 'line', 'source-layer': 'transportation', paint: { 'line-color': '#232323' } },
    { id: 'railway_dashline', type: 'line', 'source-layer': 'transportation', paint: { 'line-color': '#0c0c0c' } },
    { id: 'boundary_country', type: 'line', 'source-layer': 'boundary', paint: { 'line-color': '#3a3a3a' } },
    { id: 'road_oneway', type: 'symbol', 'source-layer': 'transportation', layout: { 'icon-image': 'oneway' } },
    { id: 'highway-shield-non-us', type: 'symbol', 'source-layer': 'transportation_name', layout: { 'icon-image': 'road_1' } },
    { id: 'water_name', type: 'symbol', 'source-layer': 'water_name', layout: { 'text-field': '{name}' }, paint: { 'text-color': '#000' } },
    { id: 'highway_name_other', type: 'symbol', 'source-layer': 'transportation_name', layout: { 'text-field': '{name}' }, paint: { 'text-color': '#505050' } },
    { id: 'place_city', type: 'symbol', 'source-layer': 'place', layout: { 'text-field': '{name}', 'icon-image': 'circle-11', 'text-size': 10 }, paint: { 'text-color': '#656565', 'text-halo-width': 1 } },
    { id: 'something_new', type: 'heatmap', 'source-layer': 'poi', paint: { 'heatmap-radius': 4 } },
  ],
};

const byId = (styled: MapStyle, id: string): StyleLayer => styled.layers.find((layer) => layer.id === id)!;

describe.each([
  ['dark', MAP_DARK],
  ['light', MAP_LIGHT],
] as [string, MapColors][])('recoloring a style for %s mode', (_mode, c) => {
  const styled = recolor(style, c);

  it('gives the ground, the water and the green their colours', () => {
    expect(byId(styled, 'background').paint).toEqual({ 'background-color': c.land });
    expect(byId(styled, 'water').paint).toMatchObject({ 'fill-color': c.water });
    expect(byId(styled, 'waterway').paint).toMatchObject({ 'line-color': c.water });
    expect(byId(styled, 'park').paint).toMatchObject({ 'fill-color': c.green });
    expect(byId(styled, 'landcover_wood').paint).toMatchObject({ 'fill-color': c.green });
    expect(byId(styled, 'landuse_park').paint).toMatchObject({ 'fill-color': c.green });
    expect(byId(styled, 'landcover_glacier').paint).toMatchObject({ 'fill-color': c.ice });
    expect(byId(styled, 'landuse_residential').paint).toMatchObject({ 'fill-color': c.settled });
  });

  it('gives buildings, roads, railways and borders theirs', () => {
    expect(byId(styled, 'building').paint).toEqual({ 'fill-color': c.building, 'fill-outline-color': c.buildingEdge });
    expect(byId(styled, 'highway_minor').paint).toMatchObject({ 'line-color': c.roadMinor });
    expect(byId(styled, 'highway_major_casing').paint).toMatchObject({ 'line-color': c.roadEdge });
    // A colour that changed with the zoom becomes the one flat colour.
    expect(byId(styled, 'highway_major_inner').paint).toEqual({ 'line-color': c.roadMajor });
    expect(byId(styled, 'railway').paint).toMatchObject({ 'line-color': c.rail });
    expect(byId(styled, 'railway_dashline').paint).toMatchObject({ 'line-color': c.land });
    expect(byId(styled, 'road_pier').paint).toMatchObject({ 'line-color': c.land });
    expect(byId(styled, 'boundary_country').paint).toMatchObject({ 'line-color': c.border });
  });

  it('gives names their ink and a soft edge, and takes the small pictures off them', () => {
    expect(byId(styled, 'place_city').paint).toMatchObject({ 'text-color': c.label, 'text-halo-color': c.halo, 'text-halo-width': 1 });
    expect(byId(styled, 'place_city').layout).toEqual({ 'text-field': '{name}', 'text-size': 10 });
    expect(byId(styled, 'highway_name_other').paint).toMatchObject({ 'text-color': c.labelFaint, 'text-halo-color': c.halo });
    expect(byId(styled, 'water_name').paint).toMatchObject({ 'text-color': c.waterLabel, 'text-halo-color': c.water });
  });

  it("hides what is drawn in colours of the provider's own: the shaded hills, arrows and road numbers", () => {
    for (const id of ['shaded', 'road_oneway', 'highway-shield-non-us']) expect(byId(styled, id).layout).toMatchObject({ visibility: 'none' });
  });

  it('fills a patterned area with its colour instead of the pattern', () => {
    expect(byId(styled, 'landcover_wood').paint).not.toHaveProperty('fill-pattern');
  });

  it('keeps everything else about a layer: its widths, and the paint it has no colour for', () => {
    expect(byId(styled, 'waterway').paint).toMatchObject({ 'line-width': 2 });
    expect(byId(styled, 'water').paint).toMatchObject({ 'fill-antialias': false });
    expect(byId(styled, 'something_new')).toEqual(byId(style, 'something_new'));
  });

  it('keeps the rest of the style, and every layer in its order', () => {
    expect(styled.sources).toEqual(style.sources);
    expect(styled.version).toBe(8);
    expect(styled.layers.map((layer) => layer.id)).toEqual(style.layers.map((layer) => layer.id));
  });

  it('leaves the style it was given as it was', () => {
    expect(byId(style, 'background').paint).toEqual({ 'background-color': 'rgb(12,12,12)' });
    expect(byId(style, 'place_city').layout).toHaveProperty('icon-image', 'circle-11');
    expect(byId(style, 'landcover_wood').paint).toHaveProperty('fill-pattern');
  });
});

describe("the map's own colours", () => {
  it('have the same names in both modes, each a plain colour', () => {
    expect(Object.keys(MAP_DARK).sort()).toEqual(Object.keys(MAP_LIGHT).sort());
    for (const set of [MAP_DARK, MAP_LIGHT]) for (const value of Object.values(set)) expect(value).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('are picked by mode', () => {
    expect(mapColors(true)).toBe(MAP_DARK);
    expect(mapColors(false)).toBe(MAP_LIGHT);
  });

  it("sit with the app: the light land is the app's own light background, and the dark land is not far from its dark one", () => {
    expect(MAP_LIGHT.land).toBe(lightTheme.background);
    const part = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
    for (const at of [1, 3, 5]) expect(Math.abs(part(MAP_DARK.land, at) - part(darkTheme.background, at))).toBeLessThan(24);
  });

  it('let the names on the map be read on what they sit on, in both modes', () => {
    for (const set of [MAP_DARK, MAP_LIGHT]) {
      // Names of towns, on open ground and on a town's blocks.
      expect(contrast(set.label, set.land)).toBeGreaterThanOrEqual(7);
      expect(contrast(set.label, set.settled)).toBeGreaterThanOrEqual(7);
      // The fainter names of streets, on the ground and on the soft edge drawn round them over a road.
      expect(contrast(set.labelFaint, set.land)).toBeGreaterThanOrEqual(4);
      expect(contrast(set.labelFaint, set.halo)).toBeGreaterThanOrEqual(4);
      expect(contrast(set.waterLabel, set.water)).toBeGreaterThanOrEqual(4);
    }
  });

  it('keep the glow apart from the ground it is drawn over, in both modes', () => {
    for (const set of [MAP_DARK, MAP_LIGHT]) {
      for (const glow of [set.glowEdge, set.glowMiddle, set.glowHeart]) expect(contrast(glow, set.land)).toBeGreaterThanOrEqual(1.5);
    }
  });

  it('are the only colours in the map that are not theme tokens: no other file in src/map has one', () => {
    const folder = path.join(__dirname, '..');
    for (const file of fs.readdirSync(folder).filter((name) => /\.tsx?$/.test(name) && name !== 'palette.ts')) {
      const code = fs.readFileSync(path.join(folder, file), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect([file, code.match(/#[0-9a-fA-F]{6}\b/g) ?? []]).toEqual([file, []]);
    }
  });
});

describe('the map provider', () => {
  it('has a style for each mode, on a secure address, with no key in it', () => {
    for (const address of [STYLE.light, STYLE.dark]) {
      expect(address).toMatch(/^https:\/\/tiles\.openfreemap\.org\/styles\/[a-z]+$/);
      expect(address).not.toMatch(/key|token/i);
    }
    expect(STYLE.light).not.toBe(STYLE.dark);
  });

  it('credits the map the way the provider asks, each name with a link', () => {
    expect(MAP_CREDIT_LINE).toBe('OpenFreeMap © OpenMapTiles Data from OpenStreetMap');
    for (const part of MAP_CREDIT) expect(part.link).toMatch(/^https:\/\//);
    expect(MAP_CREDIT.map((part) => part.link)).toContain('https://www.openstreetmap.org/copyright');
  });
});
