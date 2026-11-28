// Database tests for supabase/updates/029-photo-search-more.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, REPO, rejects, rows, test } from './harness.mjs';

const LIMIT = '021-photo-search-limit.sql';
const UPDATE = '029-photo-search-more.sql';
const read = (file) => fs.readFileSync(path.join(REPO, 'supabase/updates', file), 'utf8');

// What update 021 gave each person, and what this one gives.
const BEFORE = 12;
const SEARCHES = 40;
const SAVES = 40;
// What Unsplash allows the app in an hour, across everyone, now that it is approved for production.
const ALLOWED = 1000;

async function world(updates = [LIMIT, UPDATE]) {
  const db = await freshDb(updates);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  // One request of a kind, as that person. True when it was let through.
  const take = (user, kind) => as(db, user, async () => (await one(db, `select take_photo_search($1) as ok`, [kind])).ok);
  // That many requests, one after another. How many were let through.
  const takeMany = async (user, kind, times) => {
    let through = 0;
    for (let n = 0; n < times; n += 1) if (await take(user, kind)) through += 1;
    return through;
  };
  const noted = async (user, kind) => (await one(db, `select count(*)::int as n from photo_search_uses where user_id = $1 and kind = $2`, [user, kind])).n;
  // Make everything noted so far look like it happened that many minutes ago.
  const age = (minutes) => db.query(`update photo_search_uses set at = at - make_interval(mins => $1)`, [minutes]);
  return { db, ann, bo, take, takeMany, noted, age };
}

console.log('\nA bigger share of photo search for each person');

await test('lets a person search forty times in an hour, and notes nothing for the ones it refuses', async () => {
  const w = await world();
  eq(await w.takeMany(w.ann, 'search', SEARCHES), SEARCHES);
  eq(await w.take(w.ann, 'search'), false);
  eq(await w.take(w.ann, 'search'), false);
  eq(await w.noted(w.ann, 'search'), SEARCHES);
});

await test('lets a person save forty found photos in an hour, apart from their searches', async () => {
  const w = await world();
  eq(await w.takeMany(w.ann, 'chosen', SAVES), SAVES);
  eq(await w.take(w.ann, 'chosen'), false);
  // Having saved that many does not stop a search.
  eq(await w.take(w.ann, 'search'), true);
});

await test('someone stopped at twelve can carry on once the update is run', async () => {
  const w = await world([LIMIT]);
  eq(await w.takeMany(w.ann, 'search', BEFORE), BEFORE);
  eq(await w.take(w.ann, 'search'), false);
  await w.db.exec(read(UPDATE));
  // The twelve already noted still count towards the forty.
  eq(await w.noted(w.ann, 'search'), BEFORE);
  eq(await w.takeMany(w.ann, 'search', SEARCHES), SEARCHES - BEFORE);
});

await test("one person's searches still do not use up another's", async () => {
  const w = await world();
  await w.takeMany(w.ann, 'search', SEARCHES);
  eq(await w.take(w.ann, 'search'), false);
  eq(await w.take(w.bo, 'search'), true);
});

await test('one person cannot use up much of what Unsplash allows everyone', async () => {
  const w = await world();
  const through = (await w.takeMany(w.ann, 'search', SEARCHES + 5)) + (await w.takeMany(w.ann, 'chosen', SAVES + 5));
  eq(through, SEARCHES + SAVES);
  // Ten people all at their limit in the same hour still leave room.
  eq(through * 10 < ALLOWED, true);
});

await test('a search still stops counting once it is over an hour old', async () => {
  const w = await world();
  await w.takeMany(w.ann, 'search', SEARCHES);
  await w.age(59);
  eq(await w.take(w.ann, 'search'), false);
  await w.age(2);
  eq(await w.take(w.ann, 'search'), true);
  eq(await w.noted(w.ann, 'search'), 1);
});

await test('still takes anything it does not know as a search', async () => {
  const w = await world();
  eq(await w.take(w.ann, 'nonsense'), true);
  eq(await w.take(w.ann, null), true);
  eq([await w.noted(w.ann, 'search'), await w.noted(w.ann, 'chosen')], [2, 0]);
});

await test('nobody signed in is still refused, and nothing is noted', async () => {
  const w = await world();
  eq((await one(w.db, `select take_photo_search('search') as ok`)).ok, false);
  eq(await rows(w.db, `select id from photo_search_uses`), []);
});

await test('someone who is not signed in at all still cannot call it', async () => {
  const w = await world();
  await w.db.exec('set role anon');
  try {
    await rejects(w.db.query(`select take_photo_search('search')`), /permission denied/);
  } finally {
    await w.db.exec('reset role');
  }
});

await test('the app still can neither read the counts nor change them', async () => {
  const w = await world();
  await w.take(w.ann, 'search');
  const seen = await as(w.db, w.ann, () => rows(w.db, `select id from photo_search_uses`).catch((e) => String(e.message)));
  eq(Array.isArray(seen) ? seen : /permission denied/.test(seen) ? [] : seen, []);
  await rejects(as(w.db, w.ann, () => w.db.query(`insert into photo_search_uses (user_id, kind) values ($1, 'search')`, [w.bo])), /row-level security|permission denied/);
});

await test('it says which update to run first when update 021 has not been run', async () => {
  const db = await freshDb();
  await rejects(db.exec(read(UPDATE)), /Run update 021/);
});

await test('running the update twice changes nothing, and keeps what was noted', async () => {
  const w = await world();
  await w.takeMany(w.ann, 'search', SEARCHES);
  await w.db.exec(read(UPDATE));
  eq(await w.noted(w.ann, 'search'), SEARCHES);
  eq(await w.take(w.ann, 'search'), false);
  eq(await w.take(w.bo, 'search'), true);
});
