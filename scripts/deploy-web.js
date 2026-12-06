// Builds the web version and publishes it to Cloudflare Pages (project "somedaisy").
// Run with: npm run deploy:web
// The Supabase URL and key are read from .env at build time and baked into the site.

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' });

// Rename a folder, trying again for up to ten seconds if Windows says it is in use. Straight
// after a build it sometimes is, for a moment: a virus scanner or the search index is still
// reading the files that were just written, and Windows will not rename a folder while a file in
// it is open. Any other failure, or one that lasts, is passed on as it is.
function renameWhenFree(from, to) {
  for (let tries = 0; ; tries += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || tries >= 40) throw error;
      // Wait a quarter of a second.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
}

fs.rmSync(dist, { recursive: true, force: true });
run('npx expo export -p web --clear');

// Cloudflare's uploader skips any folder named node_modules, and Expo puts the images that ship
// with its libraries in dist/assets/node_modules. Rename that folder and update the references.
const skipped = path.join(dist, 'assets', 'node_modules');
if (fs.existsSync(skipped)) {
  renameWhenFree(skipped, path.join(dist, 'assets', 'vendor'));
  const jsDir = path.join(dist, '_expo', 'static', 'js', 'web');
  for (const file of fs.readdirSync(jsDir)) {
    if (!file.endsWith('.js')) continue;
    const full = path.join(jsDir, file);
    const before = fs.readFileSync(full, 'utf8');
    const after = before.split('/assets/node_modules/').join('/assets/vendor/');
    if (after !== before) fs.writeFileSync(full, after);
  }
}

// The title, description and link-preview tags (see scripts/web-head.js).
const { withHead } = require('./web-head');
const page = path.join(dist, 'index.html');
fs.writeFileSync(page, withHead(fs.readFileSync(page, 'utf8')));
for (const file of ['og.png', 'manifest.json', 'robots.txt', 'sitemap.xml', 'icons/apple-touch-icon.png']) {
  if (!fs.existsSync(path.join(dist, file))) throw new Error(`The built site is missing ${file}, which the page's tags point at.`);
}
// Cloudflare reads this file for the rule that keeps the admin page out of search engines.
if (!fs.existsSync(path.join(dist, '_headers'))) throw new Error('The built site is missing _headers (from public/_headers).');

run('npx wrangler@latest pages deploy dist --project-name somedaisy --branch main --commit-dirty=true');
