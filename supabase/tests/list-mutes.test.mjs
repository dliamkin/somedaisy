// Database tests for supabase/updates/038-list-mutes.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, rejects, REPO, rows, test } from './harness.mjs';

const UPDATE = '038-list-mutes.sql';
const BEFORE = [
  '001-push-notifications.sql',
  '002-account-transfer.sql',
  '003-comments.sql',
  '008-you-did-it.sql',
  '010-notification-polish.sql',
  '024-nudges.sql',
  '026-comment-reactions.sql',
  '031-comment-pushes.sql',
  '032-find-a-day.sql',
];
const sql = () => fs.readFileSync(path.join(REPO, 'supabase/updates', UPDATE), 'utf8');
const GUEST = { guest: true };

// Ann, Bo and Cy share "Spain trip", which has a list for each of two cities. Ann added
// "Sagrada Familia" to Barcelona and "Royal Alcazar" to Seville. Zed is a stranger with a group
// of his own. Everyone has a phone registered.
async function world() {
  const db = await freshDb([...BEFORE, UPDATE]);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const cy = await newUser(db, 'Cy');
  const zed = await newUser(db, 'Zed');
  const group = await as(db, ann, async () => (await one(db, `select create_group('Spain trip', 'sky', array['Barcelona', 'Seville']) as id`)).id);
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
  for (const user of [bo, cy]) await as(db, user, () => db.query(`select join_group($1)`, [code]));
  const listOf = async (name) => (await one(db, `select id from lists where group_id = $1 and name = $2`, [group, name])).id;
  const barcelona = await listOf('Barcelona');
  const seville = await listOf('Seville');
  const elsewhere = await as(db, zed, async () => (await one(db, `select create_group('Zed alone', 'sky', array['Things']) as id`)).id);
  const { id: things } = await one(db, `select id from lists where group_id = $1`, [elsewhere]);
  for (const [user, name] of [[ann, 'ann'], [bo, 'bo'], [cy, 'cy'], [zed, 'zed']]) {
    await as(db, user, () => db.query(`select register_push_token($1, 'android', 'UTC')`, [`ExponentPushToken[${name}-phone]`]));
  }
  const addIdea = (user, list, title) => as(db, user, async () =>
    (await one(db, `insert into ideas (group_id, list_id, title, added_by) values ($1, $2, $3, $4) returning id`, [group, list, title, user])).id);
  const comment = (user, idea, body) => as(db, user, () =>
    db.query(`insert into comments (idea_id, group_id, user_id, body) values ($1, $2, $3, $4)`, [idea, group, user, body]));
  const react = (user, idea, emoji) => as(db, user, () =>
    db.query(`insert into reactions (idea_id, group_id, user_id, emoji) values ($1, $2, $3, $4)`, [idea, group, user, emoji]));
  const mute = (user, list, muted = true, opts) => as(db, user, () => db.query(`select set_list_muted($1, $2)`, [list, muted]), opts);
  // What the app reads: the lists this person has muted in the group, as their names.
  const mutedBy = (user, opts) => as(db, user, async () =>
    (await rows(db, `select l.name from list_mutes m join lists l on l.id = m.list_id where m.group_id = $1 order by l.name`, [group])).map((r) => r.name), opts);
  // The pushes queued since the last look, as who they went to.
  const sent = async () => {
    const calls = await rows(db, `select body from net.calls order by id`);
    await db.exec(`delete from net.calls`);
    return calls.flatMap((c) => c.body);
  };
  const to = (pushes) => pushes.map((p) => p.to.replace(/ExponentPushToken\[(.*)-phone\]/, '$1')).sort();

  const sagrada = await addIdea(ann, barcelona, 'Sagrada Familia');
  const alcazar = await addIdea(ann, seville, 'Royal Alcazar');
  await sent();
  return { db, ann, bo, cy, zed, group, code, barcelona, seville, things, sagrada, alcazar, addIdea, comment, react, mute, mutedBy, sent, to };
}

console.log('\nBefore it can run');

await test('it says which update to run first', async () => {
  const run = async (before) => (await freshDb(before)).exec(sql());
  await rejects(run([]), /Run update 002/);
  await rejects(run(['001-push-notifications.sql', '002-account-transfer.sql']), /Run update 008/);
  await rejects(run(['001-push-notifications.sql', '002-account-transfer.sql', '003-comments.sql', '008-you-did-it.sql']), /Run update 024/);
  await rejects(run(['001-push-notifications.sql', '002-account-transfer.sql', '003-comments.sql', '008-you-did-it.sql', '010-notification-polish.sql', '024-nudges.sql']), /Run update 032/);
});

await test('running the update a second time changes nothing', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  await w.db.exec(sql());
  eq(await w.mutedBy(w.bo), ['Barcelona']);
});

console.log('\nMuting a list');

await test('a member mutes a list, and unmutes it', async () => {
  const w = await world();
  eq(await w.mutedBy(w.bo), []);
  await w.mute(w.bo, w.barcelona);
  eq(await w.mutedBy(w.bo), ['Barcelona']);
  await w.mute(w.bo, w.seville);
  eq(await w.mutedBy(w.bo), ['Barcelona', 'Seville']);
  await w.mute(w.bo, w.barcelona, false);
  eq(await w.mutedBy(w.bo), ['Seville']);
});

await test('muting twice, or unmuting what is not muted, is no mistake', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  await w.mute(w.bo, w.barcelona);
  eq(await w.mutedBy(w.bo), ['Barcelona']);
  await w.mute(w.bo, w.seville, false);
  eq(await w.mutedBy(w.bo), ['Barcelona']);
});

await test('it is for that person only: nobody else can see it, and nothing changes for them', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  eq(await w.mutedBy(w.ann), []);
  eq(await w.mutedBy(w.cy), []);
  eq(await as(w.db, w.ann, async () => (await rows(w.db, `select 1 from list_mutes`)).length), 0, 'what Ann can read');
  eq(await as(w.db, w.zed, async () => (await rows(w.db, `select 1 from list_mutes`)).length), 0, 'what a stranger can read');
  eq(await as(w.db, w.ann, async () => (await rows(w.db, `select id from ideas where list_id = $1`, [w.barcelona])).length), 1, 'the ideas are still there');
});

await test('a guest can mute as well', async () => {
  const w = await world();
  const guest = await newUser(w.db, 'Guest');
  await as(w.db, guest, () => w.db.query(`select join_group($1)`, [w.code]), GUEST);
  await w.mute(guest, w.barcelona, true, GUEST);
  eq(await w.mutedBy(guest, GUEST), ['Barcelona']);
});

await test('only in your own groups, and only when signed in', async () => {
  const w = await world();
  await rejects(w.mute(w.zed, w.barcelona), /not in one of your groups/, 'a stranger');
  await rejects(w.mute(w.bo, w.things), /not in one of your groups/, "someone else's list");
  await rejects(w.mute(w.bo, '00000000-0000-4000-8000-000000000000'), /not in one of your groups/, 'a list that is not there');
  await rejects(as(w.db, null, () => w.db.query(`select set_list_muted($1, true)`, [w.barcelona])), /Not signed in|permission denied/, 'signed out');
});

await test('the table cannot be written to directly, and who muted what cannot be asked', async () => {
  const w = await world();
  await rejects(as(w.db, w.bo, () => w.db.query(`insert into list_mutes (list_id, user_id, group_id) values ($1, $2, $3)`, [w.barcelona, w.bo, w.group])), /row-level security/, 'insert');
  await rejects(as(w.db, w.bo, () => w.db.query(`insert into list_mutes (list_id, user_id, group_id) values ($1, $2, $3)`, [w.barcelona, w.ann, w.group])), /row-level security/, 'insert for someone else');
  await w.mute(w.bo, w.barcelona);
  await as(w.db, w.bo, () => w.db.query(`delete from list_mutes where list_id = $1`, [w.barcelona]));
  eq(await w.mutedBy(w.bo), ['Barcelona'], 'a direct delete does nothing');
  await rejects(as(w.db, w.ann, () => w.db.query(`select muted_list_of($1, $2)`, [w.bo, w.sagrada])), /permission denied/, 'muted_list_of');
});

console.log('\nWhat is forgotten');

await test('leaving the group forgets the lists muted there', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  await as(w.db, w.bo, () => w.db.query(`delete from group_members where group_id = $1 and user_id = $2`, [w.group, w.bo]));
  eq((await rows(w.db, `select 1 from list_mutes where user_id = $1`, [w.bo])).length, 0);
  await as(w.db, w.bo, () => w.db.query(`select join_group($1)`, [w.code]));
  eq(await w.mutedBy(w.bo), [], 'and coming back starts afresh');
});

await test('removing the list forgets who muted it', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  await w.db.query(`delete from ideas where list_id = $1`, [w.barcelona]);
  await w.db.query(`delete from lists where id = $1`, [w.barcelona]);
  eq((await rows(w.db, `select 1 from list_mutes`)).length, 0);
});

console.log('\nNotifications');

await test('a comment on an idea in a muted list does not reach whoever muted it', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  await w.comment(w.cy, w.sagrada, 'Book tickets early');
  eq(w.to(await w.sent()), ['ann']);
});

await test('their other lists still reach them, and so does the list once unmuted', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  await w.comment(w.cy, w.alcazar, 'Go in the morning');
  eq(w.to(await w.sent()), ['ann', 'bo'], 'another list');
  await w.mute(w.bo, w.barcelona, false);
  await w.comment(w.cy, w.sagrada, 'Book tickets early');
  eq(w.to(await w.sent()), ['ann', 'bo'], 'after unmuting');
});

await test('nothing changes for those who have not muted it', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  await w.comment(w.bo, w.sagrada, 'Have fun without me');
  const pushes = await w.sent();
  eq(w.to(pushes), ['ann', 'cy']);
  eq(pushes[0].title, 'Spain trip');
  eq(pushes[0].body, 'Bo commented on Sagrada Familia: Have fun without me');
  eq(pushes[0].data.idea, w.sagrada, 'it still opens the idea');
});

await test('a reaction to your own idea in a list you muted stays quiet', async () => {
  const w = await world();
  await w.react(w.cy, w.sagrada, '👍');
  eq(w.to(await w.sent()), ['ann'], 'before muting');
  await w.mute(w.ann, w.barcelona);
  await w.react(w.bo, w.sagrada, '👍');
  eq(w.to(await w.sent()), [], 'after muting');
  await w.react(w.bo, w.alcazar, '👍');
  const pushes = await w.sent();
  eq(w.to(pushes), ['ann'], 'her other list');
  eq(pushes[0].body, 'Bo reacted 👍 to your idea: Royal Alcazar');
  eq(pushes[0].data.idea, undefined, 'and it opens the group, as it always has');
});

await test('a reminder of a plan leaves out whoever muted its list', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  await w.db.query(`update ideas set planned_for = now() + interval '1 hour' where id in ($1, $2)`, [w.sagrada, w.alcazar]);
  eq((await one(w.db, `select send_plan_reminders() as n`)).n, 2);
  const pushes = await w.sent();
  eq(w.to(pushes.filter((p) => p.body.startsWith('Sagrada Familia'))), ['ann', 'cy']);
  eq(w.to(pushes.filter((p) => p.body.startsWith('Royal Alcazar'))), ['ann', 'bo', 'cy']);
});

await test('a nudge leaves them out of the push, and still counts them as nudged', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  const nudged = await as(w.db, w.ann, async () => (await one(w.db, `select nudge_idea($1) as who`, [w.sagrada])).who);
  eq([...nudged].sort(), [w.bo, w.cy].sort(), 'who the answer names');
  const pushes = await w.sent();
  eq(w.to(pushes), ['cy']);
  eq(pushes[0].body, 'Ann watered Sagrada Familia. Are you in?');
});

await test('finding a day for an idea in a muted list does not ask whoever muted it', async () => {
  const w = await world();
  await w.mute(w.bo, w.barcelona);
  await as(w.db, w.ann, () => w.db.query(`select save_free_times($1, array[current_date + 3])`, [w.sagrada]));
  eq(w.to(await w.sent()), ['cy']);
});

await test('muting the whole group still silences everything', async () => {
  const w = await world();
  await as(w.db, w.cy, () => w.db.query(`select set_group_muted($1, true)`, [w.group]));
  await w.comment(w.bo, w.alcazar, 'Go in the morning');
  eq(w.to(await w.sent()), ['ann']);
});

console.log('\nA guest who signs in');

await test('keeps the lists they muted, and the account keeps its own', async () => {
  const w = await world();
  // Bo used the app as a guest on a new phone, joined the trip there and muted Barcelona, then
  // signed in to the account he already had, which had muted Seville.
  const guest = await newUser(w.db, 'Bo (new phone)');
  await as(w.db, guest, () => w.db.query(`select join_group($1)`, [w.code]), GUEST);
  await w.mute(guest, w.barcelona, true, GUEST);
  await w.mute(w.bo, w.seville);
  const pass = await as(w.db, guest, async () => (await one(w.db, `select start_transfer() as pass`)).pass, GUEST);
  await as(w.db, w.bo, () => w.db.query(`select claim_transfer($1)`, [pass]));
  eq(await w.mutedBy(w.bo), ['Barcelona', 'Seville']);
  eq((await rows(w.db, `select 1 from list_mutes where user_id = $1`, [guest])).length, 0, 'nothing is left of the guest');
});

await test('in a group the account was not in yet, too', async () => {
  const w = await world();
  const guest = await newUser(w.db, 'Dee (guest)');
  const dee = await newUser(w.db, 'Dee');
  await as(w.db, guest, () => w.db.query(`select join_group($1)`, [w.code]), GUEST);
  await w.mute(guest, w.seville, true, GUEST);
  const pass = await as(w.db, guest, async () => (await one(w.db, `select start_transfer() as pass`)).pass, GUEST);
  eq(await as(w.db, dee, async () => (await one(w.db, `select claim_transfer($1) as moved`, [pass])).moved), 1, 'groups moved');
  eq(await w.mutedBy(dee), ['Seville']);
});
