// Where the map's tiles come from. This is the one file to change if the provider changes.
//
// The tiles are OpenFreeMap's: free, with no key, no sign-up and no stated limit. It publishes
// styles that MapLibre reads as they are. It is offered as-is with no guarantee, which is why the
// address and the credit are kept together here, and why every screen with a map on it still
// works when the map cannot load.
//
// A map shows its credit wherever it shows, the small ones included (`MapCredit` in
// src/components/map-credit.tsx). The words are the ones OpenFreeMap asks for. The app draws
// them itself, over the map and clear of the sheet, in place of the map's own corner control.

/** The style the map starts from in each mode, before it is recolored (see src/map/style.ts). */
export const STYLE = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const;

/** Who to credit, in the order they are said, each with where its name leads. */
export const MAP_CREDIT = [
  { label: 'OpenFreeMap', link: 'https://openfreemap.org' },
  { label: '© OpenMapTiles', link: 'https://www.openmaptiles.org/' },
  { label: 'Data from OpenStreetMap', link: 'https://www.openstreetmap.org/copyright' },
] as const;

/** The credit as one line, for a screen reader and for where there is no room for links. */
export const MAP_CREDIT_LINE = MAP_CREDIT.map((part) => part.label).join(' ');
