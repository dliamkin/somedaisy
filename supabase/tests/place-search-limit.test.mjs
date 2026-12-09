// Database tests for supabase/updates/040-place-search-limit.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, REPO, rejects, rows, test } from './harness.mjs';

const UPDATE = '040-place-search-limit.sql';
const sql = fs.readFileSync(path.join(REPO, 'supabase/updates', UPDATE), 'utf8');

const SEARCHES = 60;

async function world(updates = [UPDATE]) {
  const db = await freshDb(updates);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  // One search, as that person. True when it was let through.
  const take = (user) => as(db, user, async () => (await one(db, `select take_place_search() as ok`)).ok);
  // That many searches, one after another. How many were let through.
  const takeMany = async (user, times) => {
    let through = 0;
    for (let n = 0; n < times; n += 1) if (await take(user)) through += 1;
    return through;
  };
  const noted = async (user) => (await one(db, `select count(*)::int as n from place_search_uses where user_id = $1`, [user])).n;
  // Make everything noted so far look like it happened that many minutes ago.
  const age = (minutes) => db.query(`update place_search_uses set at = at - make_interval(mins => $1)`, [minutes]);
  return { db, ann, bo, take, takeMany, noted, age };
}

console.log('\nA limit on place search for each person');

await test('lets a person search, and notes that they did', async () => {
  const w = await world();
  eq(await w.take(w.ann), true);
  eq(await w.noted(w.ann), 1);
});

await test('stops a person at sixty searches in an hour, and notes nothing for the ones it refuses', async () => {
  const w = await world();
  eq(await w.takeMany(w.ann, SEARCHES), SEARCHES);
  eq(await w.take(w.ann), false);
  eq(await w.take(w.ann), false);
  eq(await w.noted(w.ann), SEARCHES);
});

await test("one person's searches do not use up another's", async () => {
  const w = await world();
  await w.takeMany(w.ann, SEARCHES);
  eq(await w.take(w.ann), false);
  eq(await w.take(w.bo), true);
});

await test('a search stops counting once it is over an hour old, and its row is removed', async () => {
  const w = await world();
  await w.takeMany(w.ann, SEARCHES);
  await w.age(59);
  eq(await w.take(w.ann), false);
  await w.age(2);
  eq(await w.take(w.ann), true);
  eq(await w.noted(w.ann), 1);
});

await test("asking also clears out other people's old rows", async () => {
  const w = await world();
  await w.take(w.bo);
  await w.age(61);
  await w.take(w.ann);
  eq(await w.noted(w.bo), 0);
});

await test('the hour moves along: places come back one by one as searches get old', async () => {
  const w = await world();
  await w.takeMany(w.ann, 30);
  await w.age(40);
  await w.takeMany(w.ann, 30);
  eq(await w.take(w.ann), false);
  // The first thirty are now over an hour old. The second thirty are not.
  await w.age(25);
  eq(await w.takeMany(w.ann, 31), 30);
});

await test('nobody signed in is refused, and nothing is noted', async () => {
  const w = await world();
  eq((await one(w.db, `select take_place_search() as ok`)).ok, false);
  eq(await rows(w.db, `select id from place_search_uses`), []);
});

await test('someone who is not signed in at all cannot call it', async () => {
  const w = await world();
  await w.db.exec('set role anon');
  try {
    await rejects(w.db.query(`select take_place_search()`), /permission denied/);
  } finally {
    await w.db.exec('reset role');
  }
});

await test('a guest has a share like anyone else', async () => {
  const w = await world();
  eq(await as(w.db, w.ann, async () => (await one(w.db, `select take_place_search() as ok`)).ok, { guest: true }), true);
  eq(await w.noted(w.ann), 1);
});

await test('the app can neither read the counts nor change them', async () => {
  const w = await world();
  await w.take(w.ann);
  const seen = await as(w.db, w.ann, () => rows(w.db, `select id from place_search_uses`).catch((e) => String(e.message)));
  eq(Array.isArray(seen) ? seen : /permission denied/.test(seen) ? [] : seen, []);
  await rejects(as(w.db, w.ann, () => w.db.query(`insert into place_search_uses (user_id) values ($1)`, [w.bo])), /row-level security|permission denied/);
  await as(w.db, w.ann, () => w.db.query(`delete from place_search_uses`).catch(() => {}));
  eq(await w.noted(w.ann), 1);
});

await test('the app cannot run the clearing out', async () => {
  const w = await world();
  await rejects(as(w.db, w.ann, () => w.db.query(`select clear_place_search_uses()`)), /permission denied/);
});

await test('clearing out removes only what is over an hour old', async () => {
  const w = await world();
  await w.take(w.bo);
  await w.db.query(`insert into place_search_uses (user_id, at) values ($1, now() - interval '2 hours')`, [w.ann]);
  eq((await one(w.db, `select clear_place_search_uses() as n`)).n, 1);
  eq([await w.noted(w.ann), await w.noted(w.bo)], [0, 1]);
});

await test("a person's counts go when their account does", async () => {
  const w = await world();
  await w.take(w.ann);
  await w.db.query(`delete from auth.users where id = $1`, [w.ann]);
  eq(await rows(w.db, `select id from place_search_uses`), []);
});

await test('it holds who and when, and nothing about what was searched for', async () => {
  const w = await world();
  const columns = (await rows(w.db, `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'place_search_uses' order by column_name`)).map((c) => c.column_name);
  eq(columns, ['at', 'id', 'user_id']);
});

await test('it leaves the share of photo search alone', async () => {
  const w = await world(['021-photo-search-limit.sql', UPDATE]);
  await w.takeMany(w.ann, SEARCHES);
  eq(await w.take(w.ann), false);
  eq((await as(w.db, w.ann, () => one(w.db, `select take_photo_search('search') as ok`))).ok, true);
  eq((await one(w.db, `select count(*)::int as n from photo_search_uses where user_id = $1`, [w.ann])).n, 1);
});

await test('running the update twice changes nothing, and keeps what was noted', async () => {
  const w = await world();
  await w.takeMany(w.ann, SEARCHES);
  await w.db.exec(sql);
  eq(await w.noted(w.ann), SEARCHES);
  eq(await w.take(w.ann), false);
  eq(await w.take(w.bo), true);
});
