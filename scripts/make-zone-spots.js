// Makes src/lib/zone-spots.json: for each time zone a device can be set to, roughly where in the
// world it is.
//
//   node ./scripts/make-zone-spots.js <folder holding zone.tab, backward and version>
//
// The three files come from the time zone database that IANA keeps, which is in the public
// domain. Fetch them from:
//
//   https://data.iana.org/time-zones/tzdb/zone.tab
//   https://data.iana.org/time-zones/tzdb/backward
//   https://data.iana.org/time-zones/tzdb/version
//
// What it is for: the map for dropping a pin has to open somewhere. For a group with no places
// yet there is nothing to go on, and the app never asks where anyone is. The device's time zone
// says which part of the world its clock is set to, and that is near enough to start from
// (src/lib/zone-spots.ts).
//
// What it keeps: each zone's name and the spot the database gives for it, which is the city the
// zone is named after, rounded to a whole degree. A device may still use an older name for its
// zone, such as "Asia/Calcutta" for "Asia/Kolkata", so every older name is kept too.
//
// It only needs running again when a new time zone appears, which is rare. A device with a zone
// this does not know opens the map on the whole world, as it did before.

const fs = require('fs');
const path = require('path');

const from = process.argv[2];
if (!from) {
  console.error('Say which folder holds zone.tab, backward and version.');
  process.exit(1);
}

const lines = (file) =>
  fs
    .readFileSync(path.join(from, file), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith('#'));

/** "+4230" or "-0333", or with seconds "+403005", as degrees. */
const degrees = (text, whole) => {
  const sign = text[0] === '-' ? -1 : 1;
  const digits = text.slice(1);
  const d = Number(digits.slice(0, whole));
  const m = Number(digits.slice(whole, whole + 2));
  const s = Number(digits.slice(whole + 2) || 0);
  return sign * (d + m / 60 + s / 3600);
};

const spots = {};
for (const line of lines('zone.tab')) {
  const [, where, name] = line.split('\t');
  const found = /^([+-]\d{4}(?:\d{2})?)([+-]\d{5}(?:\d{2})?)$/.exec(where ?? '');
  if (!found || !name) throw new Error(`Cannot read this line of zone.tab: ${line}`);
  // "|| 0" turns a minus nought into a plain nought.
  spots[name] = [Math.round(degrees(found[1], 2)) || 0, Math.round(degrees(found[2], 3)) || 0];
}

// Older names: "Link <the name now> <the older name>". One can point at another, so go round until nothing new turns up.
const links = lines('backward')
  .map((line) => line.split(/\s+/))
  .filter((parts) => parts[0] === 'Link' && parts[1] && parts[2]);
for (let added = true; added; ) {
  added = false;
  for (const [, now, older] of links) {
    if (spots[now] && !spots[older]) {
      spots[older] = spots[now];
      added = true;
    }
  }
}

const version = fs.readFileSync(path.join(from, 'version'), 'utf8').trim();
const names = Object.keys(spots).sort();
const body = names.map((name) => `    ${JSON.stringify(name)}: [${spots[name].join(', ')}]`).join(',\n');
const to = path.join(__dirname, '..', 'src', 'lib', 'zone-spots.json');
fs.writeFileSync(to, `{\n  "version": ${JSON.stringify(version)},\n  "spots": {\n${body}\n  }\n}\n`);
console.log(`Wrote ${names.length} time zones from version ${version} to src/lib/zone-spots.json.`);
