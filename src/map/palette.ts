// The map's own colours. A map is a picture of a place, with land, water and roads of its own,
// so these are the one set of colours besides the garden's (src/garden/palette.ts) that are not
// theme tokens. They are all here. Everything drawn over the map, pins included, takes its
// colours from the theme like the rest of the app.
//
// Each mode has a set with the same names. They are tinted towards the app's violet so the map
// sits with the page around it: the dark land is the app's dark background lifted a little, and
// the light land is its light background.

export type MapColors = {
  /** Open ground, and whatever has no colour of its own. */
  land: string;
  /** Ground that is built on: a town's blocks. */
  settled: string;
  /** Parks, woods and grass. */
  green: string;
  water: string;
  /** Snow and ice. */
  ice: string;
  building: string;
  buildingEdge: string;
  /** The roads that carry a city, and the edge drawn round them. */
  roadMajor: string;
  roadEdge: string;
  /** Side streets and paths. */
  roadMinor: string;
  rail: string;
  /** The lines between countries and states. */
  border: string;
  /** Names of towns and countries, and the fainter names of streets. */
  label: string;
  labelFaint: string;
  /** Names written on water. */
  waterLabel: string;
  /** The soft edge round a name, so it reads over a road. */
  halo: string;
  /**
   * The glow behind the things a group has done, on the map of where it has been. It runs from
   * its faint edge, through its middle, to its bright heart: the more done at a spot, the
   * further along it gets. How see-through each is, is the map's to say (src/map/scene.ts).
   */
  glowEdge: string;
  glowMiddle: string;
  glowHeart: string;
};

export const MAP_LIGHT: MapColors = {
  land: '#F6F0FB',
  settled: '#EFE6F8',
  green: '#CDEFE0',
  water: '#C3DBFB',
  ice: '#FFFFFF',
  building: '#E7DBF3',
  buildingEdge: '#D9C9EA',
  roadMajor: '#FFFFFF',
  roadEdge: '#DCCDEC',
  roadMinor: '#FFFFFF',
  rail: '#D3C4E3',
  border: '#B49FCF',
  label: '#4A3D5E',
  labelFaint: '#7A6C8F',
  waterLabel: '#3F64A3',
  halo: '#F6F0FB',
  glowEdge: '#7B3FE4',
  glowMiddle: '#E0489E',
  glowHeart: '#F5A623',
};

export const MAP_DARK: MapColors = {
  land: '#221A35',
  settled: '#261D3B',
  green: '#1F4036',
  water: '#16264A',
  ice: '#2C2444',
  building: '#2B2142',
  buildingEdge: '#342950',
  roadMajor: '#42355F',
  roadEdge: '#1B142B',
  roadMinor: '#2F2647',
  rail: '#3A2E55',
  border: '#5A4A78',
  label: '#B5A6CC',
  labelFaint: '#8C7CA3',
  waterLabel: '#6F8FCF',
  halo: '#1B142B',
  glowEdge: '#8A4BE6',
  glowMiddle: '#E678CE',
  glowHeart: '#FFD25A',
};

/** The set for a mode. */
export function mapColors(dark: boolean): MapColors {
  return dark ? MAP_DARK : MAP_LIGHT;
}
