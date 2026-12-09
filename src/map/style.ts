// Recoloring a map style. The provider's styles are greys (src/map/provider.ts). The app's map
// is tinted to sit with the app, so each layer of the style is given a colour from the map's own
// set (src/map/palette.ts) before the map is drawn. Nothing else about the style is changed: its
// shapes, widths, names and what shows at which zoom stay the provider's.
//
// The rules go by what a layer draws (the part of the map data it reads, and whether it is an
// area, a line or a name), not by what the provider happens to call it, so they hold for both of
// its styles and should hold for another provider's that reads the same data.
//
// This is plain data in and plain data out, with no map in it, so it can be tested.

import type { MapColors } from './palette';

/** As much of a style's layer as recoloring reads and writes. */
export type StyleLayer = {
  id: string;
  type: string;
  'source-layer'?: string;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
  [more: string]: unknown;
};

/** A style, as the provider gives it. */
export type MapStyle = { layers: StyleLayer[]; [more: string]: unknown };

const has = (id: string, ...words: string[]) => words.some((word) => id.includes(word));

/** The paint a layer gets, or null to leave it as it is. `hide` takes the layer off the map. */
function paintFor(layer: StyleLayer, c: MapColors): Record<string, unknown> | 'hide' | null {
  const id = layer.id.toLowerCase();
  const data = layer['source-layer'] ?? '';
  switch (layer.type) {
    case 'background':
      return { 'background-color': c.land };
    // A picture of the hills from far out, in colours of its own that no palette reaches.
    case 'raster':
    case 'hillshade':
      return 'hide';
    case 'fill':
      if (data === 'water') return { 'fill-color': c.water };
      if (data === 'park') return { 'fill-color': c.green };
      if (data === 'landcover') return { 'fill-color': has(id, 'ice', 'glacier', 'snow') ? c.ice : has(id, 'sand', 'rock') ? c.land : c.green };
      if (data === 'landuse') return { 'fill-color': has(id, 'park', 'wood', 'grass', 'cemetery', 'pitch', 'garden') ? c.green : c.settled };
      if (data === 'building') return { 'fill-color': c.building, 'fill-outline-color': c.buildingEdge };
      if (data === 'aeroway') return { 'fill-color': c.settled };
      if (data === 'transportation') return { 'fill-color': has(id, 'pier') ? c.land : c.roadMinor };
      return null;
    case 'fill-extrusion':
      return { 'fill-extrusion-color': c.building };
    case 'line':
      if (data === 'waterway' || data === 'water') return { 'line-color': c.water };
      if (data === 'boundary') return { 'line-color': c.border };
      if (data === 'aeroway') return { 'line-color': has(id, 'casing') ? c.roadEdge : c.roadMinor };
      if (data === 'transportation') {
        if (has(id, 'pier')) return { 'line-color': c.land };
        // A railway is drawn twice: a line, and dashes of the ground's colour over it.
        if (has(id, 'rail', 'transit')) return { 'line-color': has(id, 'dash') ? c.land : c.rail };
        if (has(id, 'casing')) return { 'line-color': c.roadEdge };
        if (has(id, 'motorway', 'major', 'trunk', 'primary')) return { 'line-color': c.roadMajor };
        return { 'line-color': c.roadMinor };
      }
      return null;
    case 'symbol': {
      // Arrows and road numbers are pictures from the provider's own sheet, in colours of their own.
      if (has(id, 'oneway', 'shield')) return 'hide';
      const ink = data === 'water_name' || data === 'waterway' ? c.waterLabel : data === 'place' ? c.label : c.labelFaint;
      return { 'text-color': ink, 'text-halo-color': data === 'water_name' || data === 'waterway' ? c.water : c.halo, 'icon-opacity': 0 };
    }
    default:
      return null;
  }
}

/**
 * A copy of a style with every layer in the map's own colours. The style passed in is left as
 * it was.
 */
export function recolor(style: MapStyle, colors: MapColors): MapStyle {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      const paint = paintFor(layer, colors);
      if (paint === null) return layer;
      if (paint === 'hide') return { ...layer, layout: { ...layer.layout, visibility: 'none' } };
      if (layer.type !== 'symbol') {
        // An area filled with a picture from the provider's sheet, such as trees for a wood, is filled with its colour instead.
        const { 'fill-pattern': _pattern, ...rest } = layer.paint ?? {};
        return { ...layer, paint: { ...rest, ...paint } };
      }
      // A name keeps its words and loses the small picture beside it, which is the provider's
      // own drawing in the provider's own colours.
      const { 'icon-image': _picture, ...layout } = layer.layout ?? {};
      return { ...layer, layout, paint: { ...layer.paint, ...paint } };
    }),
  };
}
