import worker from '../worker.json';

// The project has no types for Node's own tools, so the little that is used is described here.
declare const __dirname: string;
const fs = jest.requireActual<{ readFileSync: (file: string, encoding: 'utf8') => string }>('fs');
const path = jest.requireActual<{ join: (...parts: string[]) => string }>('path');

// The map's helper is kept as a copy of a file in the maplibre-gl package (see src/map/engine.ts
// for why). The copy and the package have to be the same version, or the map and its helper stop
// understanding each other.
describe("the copy of the map's worker", () => {
  const root = path.join(__dirname, '..', '..', '..');
  const packaged = path.join(root, 'node_modules', 'maplibre-gl');

  it('is the one from the maplibre-gl the app is built with. If this fails, run: node ./scripts/make-map-worker.js', () => {
    const { version } = JSON.parse(fs.readFileSync(path.join(packaged, 'package.json'), 'utf8')) as { version: string };
    expect(worker.version).toBe(version);
    expect(worker.source === fs.readFileSync(path.join(packaged, 'dist', 'maplibre-gl-csp-worker.js'), 'utf8')).toBe(true);
  });

  it('is a whole file, with the licence it came with', () => {
    expect(worker.source.length).toBeGreaterThan(100000);
    expect(worker.source).toContain('MapLibre GL JS');
    expect(worker.source).toContain('@license');
  });
});
