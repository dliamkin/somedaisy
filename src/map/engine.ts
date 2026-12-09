// MapLibre GL JS, set up so it draws the same on the website and in the phone app.
//
// MapLibre draws its tiles with a helper that runs beside the page (a "worker"). Its usual file
// makes that helper by copying part of its own code as text, which only works when the code
// reaches the browser exactly as MapLibre wrote it. The phone app's copy of the map's page is
// rewritten for older web views on the way, and there the helper stopped with "y is not defined".
//
// So this uses the other pair of files MapLibre ships: the map without a built-in helper, and the
// helper as a file of its own. The helper is kept as plain text (src/map/worker.json, made by
// scripts/make-map-worker.js), which nothing rewrites, and is handed to the browser from memory.
// Nothing is fetched for it, on the website or on a phone.
//
// Everything else that draws the map brings MapLibre in from here, never from the package itself.

import * as maplibregl from 'maplibre-gl/dist/maplibre-gl-csp';

import worker from './worker.json';

let ready = false;

/** MapLibre, with its helper in place. The helper is set up the first time this is asked for. */
export function engine(): typeof maplibregl {
  if (!ready) {
    ready = true;
    maplibregl.setWorkerUrl(URL.createObjectURL(new Blob([worker.source], { type: 'text/javascript' })));
  }
  return maplibregl;
}

/** Which MapLibre the helper was copied from. It has to be the one the app is built with. */
export const WORKER_VERSION: string = worker.version;
