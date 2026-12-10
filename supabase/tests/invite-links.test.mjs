// Database tests for supabase/updates/043-invite-links.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, REPO, rejects, rows, test } from './harness.mjs';

const UPDATE = '043-invite-links.sql';
const BEFORE = ['001-push-notifications.sql', '002-account-transfer.sql', '003-comments.sql', '004-profile-photo.sql', '005-delete-account.sql', '007-group-settings.sql'];
const sql = fs.readFileSync(path.join(REPO, 'supabase/updates', UPDATE), 'utf8');

const IN_AN_HOUR = 10;
const IN_A_DAY = 30;
const LONG = /^[0-9a-f]{24}$/;
const TOO_MANY = /Too many invite links that did not work/;

// Ann starts "Friends". Bo and Zed are strangers to it. Gus has not given a name yet.
async function world(updates = [...BEFORE, UPDATE]) {
  const db = await freshDb(updates);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const zed = await newUser(db, 'Zed');
  const gus = await newUser(db);
  const makeGroup = (user, name) => as(db, user, async () => (await one(db, `select create_group($1, 'sky', array['Food']) as id`, [name])).id);
  const friends = await makeGroup(ann, 'Friends');
  const codeOf = async (g) => (await one(db, `select invite_code from groups where id = $1`, [g])).invite_code;
  const code = await codeOf(friends);
  // What a code shows, as that person: the rows the app would get.
  const preview = (user, c, options) => as(db, user, () => rows(db, `select * from group_preview($1)`, [c]), options);
  // Joining with a code, as that person: the group's id, or null.
  const join = (user, c, options) => as(db, user, async () => (await one(db, `select join_group($1) as id`, [c])).id, options);
  // That many wrong codes, one after another, each a different one.
  const wrong = async (user, times) => {
    for (let n = 0; n < times; n += 1) await preview(user, `no-such-code-${n}`);
  };
  const noted = async (user) => (await one(db, `select count(*)::int as n from invite_tries where user_id = $1`, [user])).n;
  const members = async (g) => (await one(db, `select count(*)::int as n from group_members where group_id = $1`, [g])).n;
  // Make everything noted so far look like it happened that many minutes ago.
  const age = (minutes) => db.query(`update invite_tries set at = at - make_interval(mins => $1)`, [minutes]);
  return { db, ann, bo, zed, gus, friends, code, codeOf, makeGroup, preview, join, wrong, noted, members, age };
}

console.log('\nLonger invite links');

await test('a new group gets a code of 24 characters, and no two groups the same one', async () => {
  const w = await world();
  eq(LONG.test(w.code), true, w.code);
  const other = await w.codeOf(await w.makeGroup(w.zed, 'Zed only'));
  eq(LONG.test(other), true, other);
  eq(other === w.code, false);
});

await test('a code is all chance: none of its places is the same in every code', async () => {
  const w = await world();
  const codes = (await rows(w.db, `select public.new_invite_code() as code from generate_series(1, 200)`)).map((r) => r.code);
  eq(codes.every((c) => LONG.test(c)), true);
  eq(new Set(codes).size, 200);
  for (let place = 0; place < 24; place += 1) eq(new Set(codes.map((c) => c[place])).size > 1, true, `place ${place}`);
});

await test('replacing the invite link gives a long code, and the old one stops working', async () => {
  const w = await world();
  const fresh = (await as(w.db, w.ann, () => one(w.db, `select reset_invite_code($1) as code`, [w.friends]))).code;
  eq(LONG.test(fresh), true, fresh);
  eq(fresh === w.code, false);
  eq(await w.codeOf(w.friends), fresh);
  eq(await w.join(w.bo, w.code), null);
  eq(await w.join(w.bo, fresh), w.friends);
});

await test('only the owner can replace it, as before', async () => {
  const w = await world();
  await w.join(w.bo, w.code);
  await rejects(as(w.db, w.bo, () => w.db.query(`select reset_invite_code($1)`, [w.friends])), /Only the group's owner/, 'a member');
  await rejects(as(w.db, w.zed, () => w.db.query(`select reset_invite_code($1)`, [w.friends])), /Only the group's owner/, 'a stranger');
  eq(await w.codeOf(w.friends), w.code);
});

await test('a code that was there before the update is left alone, and still works', async () => {
  const w = await world(BEFORE);
  eq(w.code.length, 10);
  await w.db.exec(sql);
  eq(await w.codeOf(w.friends), w.code);
  eq((await w.preview(w.bo, w.code))[0].name, 'Friends');
  eq(await w.join(w.bo, w.code), w.friends);
  // A group started after it gets a long one.
  eq(LONG.test(await w.codeOf(await w.makeGroup(w.zed, 'Zed only'))), true);
});

await test('the line for replacing every short code at once does that, and leaves long ones alone', async () => {
  const w = await world(BEFORE);
  await w.db.exec(sql);
  const later = await w.makeGroup(w.zed, 'Zed only');
  const long = await w.codeOf(later);
  const line = /^-- (update public\.groups set invite_code = .*;)$/m.exec(sql)?.[1];
  eq(typeof line, 'string', 'the line is in the file');
  await w.db.exec(line);
  eq(LONG.test(await w.codeOf(w.friends)), true);
  eq(await w.codeOf(later), long);
  eq(await w.join(w.bo, w.code), null);
});

console.log('\nWhat a code shows, and joining with one');

await test('a right code shows the name, the colour and how many are in the group, and nothing is noted', async () => {
  const w = await world();
  eq(await w.preview(w.bo, w.code), [{ name: 'Friends', cover: 'sky', member_count: 1 }]);
  eq(await w.noted(w.bo), 0);
});

await test('a right code lets a person in, once however often they use it', async () => {
  const w = await world();
  eq(await w.join(w.bo, w.code), w.friends);
  eq(await w.join(w.bo, w.code), w.friends);
  eq(await w.members(w.friends), 2);
  eq(await w.noted(w.bo), 0);
});

await test('a wrong code shows nothing, lets nobody in, and is noted each time', async () => {
  const w = await world();
  eq(await w.preview(w.bo, 'wrong-code'), []);
  eq(await w.join(w.bo, 'wrong-code'), null);
  eq(await w.join(w.bo, ''), null);
  eq(await w.join(w.bo, null), null);
  eq(await w.noted(w.bo), 4);
  eq(await w.members(w.friends), 1);
});

await test('joining still needs a name first, and seeing the group does not', async () => {
  const w = await world();
  eq((await w.preview(w.gus, w.code))[0].name, 'Friends');
  await rejects(w.join(w.gus, w.code), /Set your name first/);
  eq(await w.members(w.friends), 1);
});

console.log('\nA limit on wrong codes');

await test('ten wrong codes in an hour stop a person, for a right code too, and nothing more is noted', async () => {
  const w = await world();
  await w.wrong(w.bo, IN_AN_HOUR);
  eq(await w.noted(w.bo), IN_AN_HOUR);
  await rejects(w.preview(w.bo, 'one-more-wrong'), TOO_MANY, 'a wrong code');
  await rejects(w.preview(w.bo, w.code), TOO_MANY, 'the right code, to look');
  await rejects(w.join(w.bo, w.code), TOO_MANY, 'the right code, to join');
  eq(await w.noted(w.bo), IN_AN_HOUR);
  eq(await w.members(w.friends), 1);
});

await test('nine wrong codes do not: the right one still works', async () => {
  const w = await world();
  await w.wrong(w.bo, IN_AN_HOUR - 1);
  eq(await w.join(w.bo, w.code), w.friends);
});

await test('wrong codes sent to join count the same as wrong codes sent to look', async () => {
  const w = await world();
  for (let n = 0; n < IN_AN_HOUR; n += 1) eq(await w.join(w.bo, `guess-${n}`), null);
  await rejects(w.join(w.bo, w.code), TOO_MANY);
});

await test("one person's wrong codes do not stop another", async () => {
  const w = await world();
  await w.wrong(w.bo, IN_AN_HOUR);
  eq(await w.join(w.zed, w.code), w.friends);
  eq(await w.noted(w.zed), 0);
});

await test('right codes are never counted, however many', async () => {
  const w = await world();
  for (let n = 0; n < IN_AN_HOUR * 2; n += 1) await w.preview(w.bo, w.code);
  eq(await w.noted(w.bo), 0);
  eq(await w.join(w.bo, w.code), w.friends);
});

await test('a wrong code stops counting towards the hour once it is over an hour old', async () => {
  const w = await world();
  await w.wrong(w.bo, IN_AN_HOUR);
  await w.age(59);
  await rejects(w.preview(w.bo, w.code), TOO_MANY);
  await w.age(2);
  eq((await w.preview(w.bo, w.code))[0].name, 'Friends');
});

await test('thirty wrong codes in a day stop a person, even with none in the last hour', async () => {
  const w = await world();
  for (let round = 0; round < IN_A_DAY / IN_AN_HOUR; round += 1) {
    await w.wrong(w.bo, IN_AN_HOUR);
    await w.age(61);
  }
  eq(await w.noted(w.bo), IN_A_DAY);
  await rejects(w.preview(w.bo, w.code), TOO_MANY, 'the right code');
  await rejects(w.join(w.bo, 'a-wrong-one'), TOO_MANY, 'a wrong code');
});

await test('a day later they can try again, and the old rows are removed with the next wrong code', async () => {
  const w = await world();
  for (let round = 0; round < IN_A_DAY / IN_AN_HOUR; round += 1) {
    await w.wrong(w.bo, IN_AN_HOUR);
    await w.age(61);
  }
  await w.age(24 * 60);
  eq((await w.preview(w.bo, w.code))[0].name, 'Friends');
  eq(await w.preview(w.bo, 'wrong-again'), []);
  eq(await w.noted(w.bo), 1);
});

await test("a wrong code also clears out other people's old rows", async () => {
  const w = await world();
  await w.wrong(w.zed, 3);
  await w.age(24 * 60 + 1);
  await w.wrong(w.bo, 1);
  eq(await w.noted(w.zed), 0);
});

await test('a guest is counted like anyone else', async () => {
  const w = await world();
  eq(await w.preview(w.bo, 'wrong-code', { guest: true }), []);
  eq(await w.noted(w.bo), 1);
  eq(await w.join(w.bo, w.code, { guest: true }), w.friends);
});

console.log('\nWho can reach what');

await test('someone who is not signed in at all cannot look or join', async () => {
  const w = await world();
  await w.db.exec('set role anon');
  try {
    await rejects(w.db.query(`select * from group_preview($1)`, [w.code]), /permission denied/, 'looking');
    await rejects(w.db.query(`select join_group($1)`, [w.code]), /permission denied/, 'joining');
  } finally {
    await w.db.exec('reset role');
  }
});

await test('the app cannot call the parts that are the database\'s own', async () => {
  const w = await world();
  await rejects(as(w.db, w.bo, () => w.db.query(`select invite_group($1)`, [w.code])), /permission denied/, 'looking a code up directly');
  await rejects(as(w.db, w.bo, () => w.db.query(`select new_invite_code()`)), /permission denied/, 'making a code');
  await rejects(as(w.db, w.bo, () => w.db.query(`select clear_invite_tries()`)), /permission denied/, 'clearing out');
});

await test('the app can neither read the count nor change it', async () => {
  const w = await world();
  await w.wrong(w.bo, 2);
  const seen = await as(w.db, w.bo, () => rows(w.db, `select id from invite_tries`).catch((e) => String(e.message)));
  eq(Array.isArray(seen) ? seen : /permission denied/.test(seen) ? [] : seen, []);
  await rejects(as(w.db, w.bo, () => w.db.query(`insert into invite_tries (user_id) values ($1)`, [w.zed])), /row-level security|permission denied/);
  await as(w.db, w.bo, () => w.db.query(`delete from invite_tries`).catch(() => {}));
  eq(await w.noted(w.bo), 2);
});

await test('a member still cannot set the invite code directly', async () => {
  const w = await world();
  await w.join(w.bo, w.code);
  await rejects(as(w.db, w.bo, () => w.db.query(`update groups set invite_code = 'guessable1' where id = $1`, [w.friends])), /cannot be changed directly/);
});

console.log('\nWhat is kept');

await test('it holds who and when, and nothing about the code that was tried', async () => {
  const w = await world();
  const columns = (await rows(w.db, `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'invite_tries' order by column_name`)).map((c) => c.column_name);
  eq(columns, ['at', 'id', 'user_id']);
});

await test('clearing out removes only what is over a day old', async () => {
  const w = await world();
  await w.wrong(w.bo, 1);
  await w.db.query(`insert into invite_tries (user_id, at) values ($1, now() - interval '25 hours')`, [w.zed]);
  eq((await one(w.db, `select clear_invite_tries() as n`)).n, 1);
  eq([await w.noted(w.zed), await w.noted(w.bo)], [0, 1]);
});

await test("a person's count goes when their account does", async () => {
  const w = await world();
  await w.wrong(w.bo, 2);
  await w.db.query(`delete from auth.users where id = $1`, [w.bo]);
  eq(await rows(w.db, `select id from invite_tries`), []);
});

await test('running the update again changes nothing', async () => {
  const w = await world();
  await w.wrong(w.bo, 2);
  await w.db.exec(sql);
  eq(await w.codeOf(w.friends), w.code);
  eq(await w.noted(w.bo), 2);
  eq(await w.join(w.bo, w.code), w.friends);
  await rejects(as(w.db, w.bo, () => w.db.query(`select invite_group($1)`, [w.code])), /permission denied/);
});

await test('it says which update it needs when that one is missing', async () => {
  const db = await freshDb();
  await rejects(db.exec(sql), /Run update 007/);
});
