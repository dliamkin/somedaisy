// Database tests for supabase/updates/044-link-preview-limit.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, REPO, rejects, rows, test } from './harness.mjs';

const UPDATE = '044-link-preview-limit.sql';
const sql = fs.readFileSync(path.join(REPO, 'supabase/updates', UPDATE), 'utf8');

const LINKS = 120;

async function world(updates = [UPDATE]) {
  const db = await freshDb(updates);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  // One link read, as that person. True when it was let through.
  const take = (user) => as(db, user, async () => (await one(db, `select take_link_preview() as ok`)).ok);
  // That many links, one after another. How many were let through.
  const takeMany = async (user, times) => {
    let through = 0;
    for (let n = 0; n < times; n += 1) if (await take(user)) through += 1;
    return through;
  };
  const noted = async (user) => (await one(db, `select count(*)::int as n from link_preview_uses where user_id = $1`, [user])).n;
  // Make everything noted so far look like it happened that many minutes ago.
  const age = (minutes) => db.query(`update link_preview_uses set at = at - make_interval(mins => $1)`, [minutes]);
  return { db, ann, bo, take, takeMany, noted, age };
}

console.log('\nA limit on reading links for each person');

await test('lets a person have a link read, and notes that they did', async () => {
  const w = await world();
  eq(await w.take(w.ann), true);
  eq(await w.noted(w.ann), 1);
});

await test('stops a person at 120 links in an hour, and notes nothing for the ones it refuses', async () => {
  const w = await world();
  eq(await w.takeMany(w.ann, LINKS), LINKS);
  eq(await w.take(w.ann), false);
  eq(await w.take(w.ann), false);
  eq(await w.noted(w.ann), LINKS);
});

await test("one person's links do not use up another's", async () => {
  const w = await world();
  await w.takeMany(w.ann, LINKS);
  eq(await w.take(w.ann), false);
  eq(await w.take(w.bo), true);
});

await test('a link stops counting once it is over an hour old, and its row is removed', async () => {
  const w = await world();
  await w.takeMany(w.ann, LINKS);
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

await test('the hour moves along: places come back one by one as links get old', async () => {
  const w = await world();
  await w.takeMany(w.ann, 60);
  await w.age(40);
  await w.takeMany(w.ann, 60);
  eq(await w.take(w.ann), false);
  // The first sixty are now over an hour old. The second sixty are not.
  await w.age(25);
  eq(await w.takeMany(w.ann, 61), 60);
});

await test('nobody signed in is refused, and nothing is noted', async () => {
  const w = await world();
  eq((await one(w.db, `select take_link_preview() as ok`)).ok, false);
  eq(await rows(w.db, `select id from link_preview_uses`), []);
});

await test('someone who is not signed in at all cannot call it', async () => {
  const w = await world();
  await w.db.exec('set role anon');
  try {
    await rejects(w.db.query(`select take_link_preview()`), /permission denied/);
  } finally {
    await w.db.exec('reset role');
  }
});

await test('a guest has a share like anyone else', async () => {
  const w = await world();
  eq(await as(w.db, w.ann, async () => (await one(w.db, `select take_link_preview() as ok`)).ok, { guest: true }), true);
  eq(await w.noted(w.ann), 1);
});

await test('the app can neither read the counts nor change them', async () => {
  const w = await world();
  await w.take(w.ann);
  const seen = await as(w.db, w.ann, () => rows(w.db, `select id from link_preview_uses`).catch((e) => String(e.message)));
  eq(Array.isArray(seen) ? seen : /permission denied/.test(seen) ? [] : seen, []);
  await rejects(as(w.db, w.ann, () => w.db.query(`insert into link_preview_uses (user_id) values ($1)`, [w.bo])), /row-level security|permission denied/);
  await as(w.db, w.ann, () => w.db.query(`delete from link_preview_uses`).catch(() => {}));
  eq(await w.noted(w.ann), 1);
});

await test('the app cannot run the clearing out', async () => {
  const w = await world();
  await rejects(as(w.db, w.ann, () => w.db.query(`select clear_link_preview_uses()`)), /permission denied/);
});

await test('clearing out removes only what is over an hour old', async () => {
  const w = await world();
  await w.take(w.bo);
  await w.db.query(`insert into link_preview_uses (user_id, at) values ($1, now() - interval '2 hours')`, [w.ann]);
  eq((await one(w.db, `select clear_link_preview_uses() as n`)).n, 1);
  eq([await w.noted(w.ann), await w.noted(w.bo)], [0, 1]);
});

await test("a person's counts go when their account does", async () => {
  const w = await world();
  await w.take(w.ann);
  await w.db.query(`delete from auth.users where id = $1`, [w.ann]);
  eq(await rows(w.db, `select id from link_preview_uses`), []);
});

await test('it holds who and when, and nothing about the link', async () => {
  const w = await world();
  const columns = (await rows(w.db, `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'link_preview_uses' order by column_name`)).map((c) => c.column_name);
  eq(columns, ['at', 'id', 'user_id']);
});

await test('it leaves the shares of photo search and place search alone', async () => {
  const w = await world(['021-photo-search-limit.sql', '040-place-search-limit.sql', UPDATE]);
  await w.takeMany(w.ann, LINKS);
  eq(await w.take(w.ann), false);
  eq((await as(w.db, w.ann, () => one(w.db, `select take_photo_search('search') as ok`))).ok, true);
  eq((await as(w.db, w.ann, () => one(w.db, `select take_place_search() as ok`))).ok, true);
});

await test('running the update twice changes nothing, and keeps what was noted', async () => {
  const w = await world();
  await w.takeMany(w.ann, LINKS);
  await w.db.exec(sql);
  eq(await w.noted(w.ann), LINKS);
  eq(await w.take(w.ann), false);
  eq(await w.take(w.bo), true);
});
