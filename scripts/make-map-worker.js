// Copies the map's worker out of the maplibre-gl package, as text, into src/map/worker.json.
//
//   node ./scripts/make-map-worker.js
//
// Run it again whenever the maplibre-gl package changes version. A test fails until it has been
// (src/map/__tests__/worker-test.ts), so a copy that has fallen behind cannot go unnoticed.
//
// Why there is a copy at all: MapLibre draws its tiles with a helper that runs beside the page
// (a "worker"). Its usual file makes that helper by copying part of its own code as text. That
// only works when the code reaches the browser exactly as MapLibre wrote it. For the phone app,
// the map's page is rewritten for older web views on the way, and the copied text then refers to
// things that are not in it: the helper stops with "y is not defined" and the map never draws.
// The website's build does not rewrite it that way, so it was only the phone that broke.
//
// MapLibre also ships the helper as a file of its own, for sites that cannot let a page run text
// as code. This keeps that file as plain text, which nothing rewrites, and src/map/engine.ts
// hands it to the browser untouched.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const from = path.join(root, 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl-csp-worker.js');
const to = path.join(root, 'src', 'map', 'worker.json');

const { version } = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'maplibre-gl', 'package.json'), 'utf8'));
const source = fs.readFileSync(from, 'utf8');
fs.writeFileSync(to, `${JSON.stringify({ version, source })}\n`);
console.log(`Wrote the worker of maplibre-gl ${version} to src/map/worker.json (${Math.round(source.length / 1024)} KB).`);
