// Database tests for supabase/updates/039-idea-places.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, REPO, rejects, test } from './harness.mjs';

const UPDATE = '039-idea-places.sql';
const sql = fs.readFileSync(path.join(REPO, 'supabase/updates', UPDATE), 'utf8');

const PLACE = { name: 'Park Güell', area: 'Gràcia, Barcelona, Spain', lat: 41.4145, lng: 2.1527, source: 'search' };

// The database keeps a place's parts in an order of its own, so two places are compared with
// their parts sorted by name.
const sorted = (place) => (place && typeof place === 'object' ? Object.fromEntries(Object.entries(place).sort(([a], [b]) => (a < b ? -1 : 1))) : place);
const same = (actual, expected) => eq(sorted(actual), sorted(expected));

// Ann and Bo share "Spain trip", which has a Barcelona list with one idea on it. Zed is a stranger.
async function world(updates = [UPDATE]) {
  const db = await freshDb(updates);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const zed = await newUser(db, 'Zed');
  const trip = await as(db, ann, async () => (await one(db, `select create_group('Spain trip', 'sky', array['Barcelona']) as id`)).id);
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [trip]);
  await as(db, bo, () => db.query(`select join_group($1)`, [code]));
  const { id: list } = await one(db, `select id from lists where group_id = $1`, [trip]);
  const add = (user, title, place) => as(db, user, async () =>
    (await one(db, `insert into ideas (group_id, list_id, title, added_by, place) values ($1, $2, $3, $4, $5) returning id`, [trip, list, title, user, place === undefined ? null : JSON.stringify(place)])).id);
  const park = await add(ann, 'Park Güell');
  const setPlace = (user, idea, place) => as(db, user, () => db.query(`update ideas set place = $2 where id = $1`, [idea, place === null ? null : JSON.stringify(place)]));
  const placeOf = async (idea) => (await one(db, `select place from ideas where id = $1`, [idea])).place;
  const setBox = (user, value) => as(db, user, () => db.query(`update lists set places = $2 where id = $1`, [list, value]));
  const boxOf = async (id = list) => (await one(db, `select places from lists where id = $1`, [id])).places;
  return { db, ann, bo, zed, trip, list, park, add, setPlace, placeOf, setBox, boxOf };
}

console.log('\nA place on an idea');

await test('an idea starts with no place', async () => {
  const w = await world();
  eq(await w.placeOf(w.park), null);
});

await test('anyone in the group can give an idea a place, and take it off again', async () => {
  const w = await world();
  await w.setPlace(w.bo, w.park, PLACE);
  same(await w.placeOf(w.park), PLACE);
  await w.setPlace(w.ann, w.park, null);
  eq(await w.placeOf(w.park), null);
});

await test('an idea can be added with its place already chosen', async () => {
  const w = await world();
  const cathedral = await w.add(w.bo, 'Cathedral of Barcelona', { ...PLACE, name: 'Cathedral of Barcelona', lat: 41.3839, lng: 2.1762 });
  eq((await w.placeOf(cathedral)).name, 'Cathedral of Barcelona');
});

await test('someone outside the group cannot change it', async () => {
  const w = await world();
  await w.setPlace(w.zed, w.park, PLACE);
  eq(await w.placeOf(w.park), null);
});

await test('the area can be empty, or left out', async () => {
  const w = await world();
  await w.setPlace(w.ann, w.park, { ...PLACE, area: '' });
  eq((await w.placeOf(w.park)).area, '');
  const { area: _area, ...bare } = PLACE;
  await w.setPlace(w.ann, w.park, bare);
  same(await w.placeOf(w.park), bare);
});

await test('each way of setting a place is kept', async () => {
  const w = await world();
  for (const source of ['search', 'pin', 'link']) {
    await w.setPlace(w.ann, w.park, { ...PLACE, source });
    eq((await w.placeOf(w.park)).source, source);
  }
});

await test('a place that is not shaped the way the app writes it is refused', async () => {
  const w = await world();
  const { name: _name, ...nameless } = PLACE;
  const { lat: _lat, ...noLat } = PLACE;
  const { lng: _lng, ...noLng } = PLACE;
  const { source: _source, ...noSource } = PLACE;
  const bad = [
    'just words',
    [],
    {},
    42,
    nameless,
    { ...PLACE, name: '   ' },
    { ...PLACE, name: 'a'.repeat(121) },
    { ...PLACE, name: 7 },
    { ...PLACE, area: 'a'.repeat(161) },
    { ...PLACE, area: 12 },
    { ...PLACE, area: ['Barcelona'] },
    noLat,
    noLng,
    { ...PLACE, lat: '41.4145' },
    { ...PLACE, lng: '2.1527' },
    { ...PLACE, lat: 'north' },
    { ...PLACE, lat: null },
    { ...PLACE, lat: 90.001 },
    { ...PLACE, lat: -90.001 },
    { ...PLACE, lng: 180.001 },
    { ...PLACE, lng: -180.001 },
    noSource,
    { ...PLACE, source: 'guess' },
    { ...PLACE, source: 3 },
    { ...PLACE, extra: 'x'.repeat(600) },
  ];
  for (const place of bad) {
    await rejects(w.setPlace(w.ann, w.park, place), /ideas_place_check/, JSON.stringify(place).slice(0, 60));
  }
  eq(await w.placeOf(w.park), null);
});

await test('the ends of the earth, a name of exactly 120 letters and an area of exactly 160 are kept', async () => {
  const w = await world();
  for (const place of [
    { ...PLACE, lat: 90, lng: 180 },
    { ...PLACE, lat: -90, lng: -180 },
    { ...PLACE, lat: 0, lng: 0 },
    { name: 'n'.repeat(120), area: 'a'.repeat(160), lat: 1.5, lng: -1.5, source: 'pin' },
  ]) {
    await w.setPlace(w.ann, w.park, place);
    same(await w.placeOf(w.park), place);
  }
});

await test('an idea keeps its place when it is marked as done, and a link beside it', async () => {
  const w = await world();
  await w.setPlace(w.ann, w.park, PLACE);
  await as(w.db, w.bo, () => w.db.query(`update ideas set done_at = now(), link = 'https://example.com/park' where id = $1`, [w.park]));
  const idea = await one(w.db, `select place, link, done_at is not null as done from ideas where id = $1`, [w.park]);
  same(idea.place, PLACE);
  eq([idea.link, idea.done], ['https://example.com/park', true]);
});

await test('something the group did and then deleted loses its place with everything else', async () => {
  const w = await world(['001-push-notifications.sql', '002-account-transfer.sql', '003-comments.sql', '008-you-did-it.sql', '013-undo-done.sql', '026-comment-reactions.sql', '027-delete-done.sql', UPDATE]);
  await w.setPlace(w.ann, w.park, PLACE);
  await as(w.db, w.ann, () => w.db.query(`update ideas set done_at = now() where id = $1`, [w.park]));
  eq((await as(w.db, w.bo, () => one(w.db, `select delete_done($1) as gone`, [w.park]))).gone, true);
  eq(await one(w.db, `select count(*)::int as n from ideas where id = $1`, [w.park]), { n: 0 });
});

console.log('\nWhether a list shows the place box');

await test('a list starts with nothing said, which the app reads as following its kind', async () => {
  const w = await world();
  eq(await w.boxOf(), null);
});

await test('any member can turn it on or off, or hand the choice back', async () => {
  const w = await world();
  await w.setBox(w.bo, false);
  eq(await w.boxOf(), false);
  await w.setBox(w.ann, true);
  eq(await w.boxOf(), true);
  await w.setBox(w.bo, null);
  eq(await w.boxOf(), null);
});

await test('a new list can be made with the choice already said', async () => {
  const w = await world();
  const made = await as(w.db, w.ann, () => one(w.db, `insert into lists (group_id, name, position, places) values ($1, 'Packing', 2, true) returning id`, [w.trip]));
  eq(await w.boxOf(made.id), true);
});

await test('someone outside the group cannot change it', async () => {
  const w = await world();
  await w.setBox(w.zed, false);
  eq(await w.boxOf(), null);
});

await test('turning the box off leaves a place already set alone', async () => {
  const w = await world();
  await w.setPlace(w.ann, w.park, PLACE);
  await w.setBox(w.ann, false);
  same(await w.placeOf(w.park), PLACE);
});

await test('it sits beside what each list already asks for', async () => {
  const w = await world(['015-list-options.sql', '033-checklists.sql', UPDATE]);
  await w.setBox(w.ann, true);
  eq(await one(w.db, `select dates, checks, links, notes, places from lists where id = $1`, [w.list]), { dates: true, checks: false, links: true, notes: true, places: true });
});

await test('running the update twice changes nothing, and keeps what was saved', async () => {
  const w = await world();
  await w.setPlace(w.ann, w.park, PLACE);
  await w.setBox(w.ann, false);
  await w.db.exec(sql);
  same(await w.placeOf(w.park), PLACE);
  eq(await w.boxOf(), false);
  await rejects(w.setPlace(w.ann, w.park, {}), /ideas_place_check/);
});
