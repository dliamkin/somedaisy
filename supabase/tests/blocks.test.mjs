// Database tests for supabase/updates/041-blocks.sql. Run with: npm run test:db
//
// They load the real SQL into an in-memory Postgres, with a stand-in for pg_net that records
// each push instead of sending it.
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, rejects, REPO, rows, test } from './harness.mjs';

const UPDATE = '041-blocks.sql';
const BEFORE = [
  '001-push-notifications.sql',
  '002-account-transfer.sql',
  '003-comments.sql',
  '005-delete-account.sql',
  '008-you-did-it.sql',
  '010-notification-polish.sql',
  '024-nudges.sql',
  '026-comment-reactions.sql',
  '031-comment-pushes.sql',
  '032-find-a-day.sql',
  '034-date-ranges.sql',
  '035-daily-board.sql',
  '036-board-pushes.sql',
  '038-list-mutes.sql',
];
const sql = () => fs.readFileSync(path.join(REPO, 'supabase/updates', UPDATE), 'utf8');
const GUEST = { guest: true };

const dayFrom = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const TODAY = dayFrom(0);

// Ann, Bo and Cy share "Friends". Ann added "Picnic" to its one list. Zed is a stranger with a
// group of his own. Everyone has a phone registered.
async function world() {
  const db = await freshDb([...BEFORE, UPDATE]);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const cy = await newUser(db, 'Cy');
  const zed = await newUser(db, 'Zed');
  const group = await as(db, ann, async () => (await one(db, `select create_group('Friends', 'sky', array['Outings']) as id`)).id);
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
  for (const user of [bo, cy]) await as(db, user, () => db.query(`select join_group($1)`, [code]));
  const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);
  await as(db, zed, () => db.query(`select create_group('Zed alone', 'sky', array['Things'])`));
  const register = (user, name, opts) => as(db, user, () => db.query(`select register_push_token($1, 'android', 'UTC')`, [`ExponentPushToken[${name}-phone]`]), opts);
  for (const [user, name] of [[ann, 'ann'], [bo, 'bo'], [cy, 'cy'], [zed, 'zed']]) await register(user, name);
  const addIdea = (user, title, more = {}) => as(db, user, async () =>
    (await one(db, `insert into ideas (group_id, list_id, title, added_by, planned_for, planned_until, daily) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [group, list, title, user, more.from ?? null, more.until ?? null, more.daily ?? null])).id);
  const comment = (user, idea, body) => as(db, user, async () =>
    (await one(db, `insert into comments (idea_id, group_id, user_id, body) values ($1, $2, $3, $4) returning id`, [idea, group, user, body])).id);
  const react = (user, idea, emoji) => as(db, user, () =>
    db.query(`insert into reactions (idea_id, group_id, user_id, emoji) values ($1, $2, $3, $4)`, [idea, group, user, emoji]));
  const block = (user, other, blocked = true, opts) => as(db, user, () => db.query(`select set_blocked($1, $2)`, [other, blocked]), opts);
  // What the app reads: the people this person has blocked, by the names kept with each block.
  const blockedBy = (user, opts) => as(db, user, async () => (await rows(db, `select name from blocks order by name`)).map((r) => r.name), opts);
  // The pushes queued since the last look, as who they went to.
  const sent = async () => {
    const calls = await rows(db, `select body from net.calls order by id`);
    await db.exec(`delete from net.calls`);
    return calls.flatMap((c) => c.body);
  };
  const to = (pushes) => pushes.map((p) => p.to.replace(/ExponentPushToken\[(.*)-phone\]/, '$1')).sort();

  const picnic = await addIdea(ann, 'Picnic');
  await sent();
  return { db, ann, bo, cy, zed, group, code, list, picnic, register, addIdea, comment, react, block, blockedBy, sent, to };
}

console.log('\nBefore it can run');

await test('it says which update to run first', async () => {
  const db = await freshDb(BEFORE.filter((file) => file !== '038-list-mutes.sql'));
  await rejects(db.exec(sql()), /Run update 038/);
});

await test('running the update a second time changes nothing', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await w.db.exec(sql());
  eq(await w.blockedBy(w.ann), ['Bo']);
  await w.comment(w.bo, w.picnic, 'Still here');
  eq(w.to(await w.sent()), ['cy']);
});

console.log('\nBlocking a person');

await test('a member blocks someone in their group, and unblocks them', async () => {
  const w = await world();
  eq(await w.blockedBy(w.ann), []);
  await w.block(w.ann, w.bo);
  eq(await w.blockedBy(w.ann), ['Bo']);
  await w.block(w.ann, w.cy);
  eq(await w.blockedBy(w.ann), ['Bo', 'Cy']);
  await w.block(w.ann, w.bo, false);
  eq(await w.blockedBy(w.ann), ['Cy']);
});

await test('blocking twice, or unblocking someone who is not blocked, is no mistake', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await w.block(w.ann, w.bo);
  eq(await w.blockedBy(w.ann), ['Bo']);
  await w.block(w.ann, w.cy, false);
  await w.block(w.ann, w.zed, false);
  eq(await w.blockedBy(w.ann), ['Bo']);
});

await test('it keeps the name they had when they were blocked', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await as(w.db, w.bo, () => w.db.query(`update profiles set name = 'Robert' where id = $1`, [w.bo]));
  eq(await w.blockedBy(w.ann), ['Bo']);
});

await test('it is for that person only: nobody else can read it, least of all whoever is blocked', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  eq(await w.blockedBy(w.bo), [], 'what Bo can read');
  eq(await w.blockedBy(w.cy), [], 'what Cy can read');
  eq(await w.blockedBy(w.zed), [], 'what a stranger can read');
  // Nothing is taken from Bo: the group, its ideas and its people are all still his to see.
  eq(await as(w.db, w.bo, async () => (await rows(w.db, `select id from ideas where group_id = $1`, [w.group])).length), 1, 'the ideas');
  eq(await as(w.db, w.bo, async () => (await rows(w.db, `select id from profiles where id = $1`, [w.ann])).length), 1, "Ann's name");
  await w.comment(w.bo, w.picnic, 'I will bring cake');
  eq(await as(w.db, w.ann, async () => (await rows(w.db, `select body from comments where idea_id = $1`, [w.picnic])).map((r) => r.body)), ['I will bring cake'], 'Ann can still read what Bo wrote');
});

await test('a guest can block, and can be blocked', async () => {
  const w = await world();
  const guest = await newUser(w.db, 'Guest');
  await as(w.db, guest, () => w.db.query(`select join_group($1)`, [w.code]), GUEST);
  await w.block(guest, w.bo, true, GUEST);
  eq(await w.blockedBy(guest, GUEST), ['Bo']);
  await w.block(w.cy, guest);
  eq(await w.blockedBy(w.cy), ['Guest']);
});

await test('only someone in one of your groups, never yourself, and only when signed in', async () => {
  const w = await world();
  await rejects(w.block(w.ann, w.zed), /not in one of your groups/, 'a stranger');
  await rejects(w.block(w.zed, w.ann), /not in one of your groups/, 'a stranger, the other way');
  await rejects(w.block(w.ann, '00000000-0000-4000-8000-000000000000'), /not in one of your groups/, 'someone who is not there');
  await rejects(w.block(w.ann, null), /not in one of your groups/, 'nobody');
  await rejects(w.block(w.ann, w.ann), /cannot block yourself/, 'yourself');
  await rejects(as(w.db, null, () => w.db.query(`select set_blocked($1, true)`, [w.bo])), /Not signed in|permission denied/, 'signed out');
  eq((await rows(w.db, `select 1 from blocks`)).length, 0);
});

await test('the table cannot be written to directly', async () => {
  const w = await world();
  await rejects(as(w.db, w.ann, () => w.db.query(`insert into blocks (user_id, blocked_id, name) values ($1, $2, 'Zed')`, [w.ann, w.zed])), /row-level security/, 'insert');
  await rejects(as(w.db, w.bo, () => w.db.query(`insert into blocks (user_id, blocked_id, name) values ($1, $2, 'Bo')`, [w.ann, w.bo])), /row-level security/, 'insert for someone else');
  await w.block(w.ann, w.bo);
  await as(w.db, w.ann, () => w.db.query(`update blocks set blocked_id = $1`, [w.cy]));
  await as(w.db, w.ann, () => w.db.query(`delete from blocks`));
  await as(w.db, w.bo, () => w.db.query(`delete from blocks`));
  eq(await w.blockedBy(w.ann), ['Bo'], 'a direct change or delete does nothing');
});

console.log('\nWhat a block outlasts');

await test('leaving and coming back does not shake a block off', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await as(w.db, w.bo, () => w.db.query(`delete from group_members where group_id = $1 and user_id = $2`, [w.group, w.bo]));
  eq(await w.blockedBy(w.ann), ['Bo'], 'while he is away');
  await as(w.db, w.bo, () => w.db.query(`select join_group($1)`, [w.code]));
  await w.comment(w.bo, w.picnic, 'I am back');
  eq(w.to(await w.sent()), ['cy']);
});

await test('someone who has left can still be unblocked, and cannot be blocked again until they are back', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await as(w.db, w.bo, () => w.db.query(`delete from group_members where group_id = $1 and user_id = $2`, [w.group, w.bo]));
  await w.block(w.ann, w.bo, false);
  eq(await w.blockedBy(w.ann), []);
  await rejects(w.block(w.ann, w.bo), /not in one of your groups/);
});

await test('deleting an account removes the blocks it made, and the blocks against it', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await w.block(w.bo, w.cy);
  await w.block(w.cy, w.ann);
  await as(w.db, w.bo, () => w.db.query(`select delete_account()`));
  eq(await rows(w.db, `select name from blocks order by name`), [{ name: 'Ann' }]);
});

console.log('\nNotifications');

await test('a comment from someone you blocked does not reach you, and still reaches everyone else', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await w.comment(w.bo, w.picnic, 'I will bring cake');
  const pushes = await w.sent();
  eq(w.to(pushes), ['cy']);
  eq(pushes[0].body, 'Bo commented on Picnic: I will bring cake');
  eq(pushes[0].data.idea, w.picnic, 'it still opens the idea');
});

await test('it goes one way: whoever is blocked still hears from the person who blocked them', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await w.comment(w.ann, w.picnic, 'Saturday?');
  eq(w.to(await w.sent()), ['bo', 'cy']);
});

await test('nothing changes between people who have not blocked each other', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await w.comment(w.cy, w.picnic, 'Count me in');
  eq(w.to(await w.sent()), ['ann', 'bo']);
});

await test('a reaction to your idea from someone you blocked stays quiet', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await w.react(w.bo, w.picnic, '👍');
  eq(w.to(await w.sent()), [], 'from Bo');
  await w.react(w.cy, w.picnic, '👍');
  eq(w.to(await w.sent()), ['ann'], 'from Cy');
});

await test('and so does a reaction to your comment', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  const words = await w.comment(w.ann, w.picnic, 'Saturday?');
  await w.sent();
  const reactTo = (user) => as(w.db, user, () =>
    w.db.query(`insert into comment_reactions (comment_id, idea_id, group_id, user_id, emoji) values ($1, $2, $3, $4, '❤️')`, [words, w.picnic, w.group, user]));
  await reactTo(w.bo);
  eq(w.to(await w.sent()), [], 'from Bo');
  await reactTo(w.cy);
  eq(w.to(await w.sent()), ['ann'], 'from Cy');
});

await test('a nudge from someone you blocked leaves you out of the push, and still counts you as nudged', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  const nudged = await as(w.db, w.bo, async () => (await one(w.db, `select nudge_idea($1) as who`, [w.picnic])).who);
  eq([...nudged].sort(), [w.ann, w.cy].sort(), 'who the answer names');
  const pushes = await w.sent();
  eq(w.to(pushes), ['cy']);
  eq(pushes[0].body, 'Bo watered Picnic. Are you in?');
});

await test('finding a day: their asking, their answer and their pick all stay quiet for you', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  const free = (user, idea) => as(w.db, user, () => w.db.query(`select save_free_times($1, array[current_date + 3])`, [idea]));
  // Bo asks: Cy is told, Ann is not.
  await free(w.bo, w.picnic);
  eq(w.to(await w.sent()), ['cy'], 'Bo asks');
  // Ann answers: Bo, who asked, is told, since he has blocked nobody.
  await free(w.ann, w.picnic);
  eq(w.to(await w.sent()), ['bo'], 'Ann answers');
  // Bo picks the day: of the two who took part, only Cy hears.
  await free(w.cy, w.picnic);
  await w.sent();
  await as(w.db, w.bo, () => w.db.query(`update ideas set planned_for = now() + interval '3 days' where id = $1`, [w.picnic]));
  eq(w.to(await w.sent()), ['cy'], 'Bo picks');
  // And the other way round: Ann asks about another idea, and Bo's answer does not reach her.
  const walk = await w.addIdea(w.ann, 'Walk');
  await free(w.ann, walk);
  eq(w.to(await w.sent()), ['bo', 'cy'], 'Ann asks');
  await free(w.bo, walk);
  eq(w.to(await w.sent()), [], 'Bo answers');
  await free(w.cy, walk);
  eq(w.to(await w.sent()), ['ann'], 'Cy answers');
});

await test('a daily challenge: their entry and their naming a winner stay quiet for you', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  const game = await w.addIdea(w.ann, 'Word game', { from: `${dayFrom(-1)}T12:00:00Z`, until: `${dayFrom(5)}T12:00:00Z`, daily: 'score' });
  await w.sent();
  const save = (user, score) => as(w.db, user, () => w.db.query(`select save_check_in($1, $2::date, $2::date, $3::numeric)`, [game, TODAY, score]));
  await save(w.bo, 305);
  eq(w.to(await w.sent()), ['cy'], "Bo's entry");
  await save(w.cy, 280);
  eq(w.to(await w.sent()), ['ann', 'bo'], "Cy's entry");
  await as(w.db, w.bo, () => w.db.query(`update ideas set winner = $2 where id = $1`, [game, w.cy]));
  eq(w.to(await w.sent()), ['cy'], 'Bo names the winner');
});

await test('reminders are from nobody, so they still arrive', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await w.block(w.bo, w.cy);
  await w.db.query(`update ideas set planned_for = now() + interval '1 hour' where id = $1`, [w.picnic]);
  eq((await one(w.db, `select send_plan_reminders() as n`)).n, 1);
  eq(w.to(await w.sent()), ['ann', 'bo', 'cy']);
});

await test('unblocking lets them through again', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await w.block(w.ann, w.bo, false);
  await w.comment(w.bo, w.picnic, 'I will bring cake');
  eq(w.to(await w.sent()), ['ann', 'cy']);
});

await test('a muted group and a muted list stay quiet beside it', async () => {
  const w = await world();
  await w.block(w.ann, w.bo);
  await as(w.db, w.cy, () => w.db.query(`select set_list_muted($1, true)`, [w.list]));
  await w.comment(w.bo, w.picnic, 'Anyone?');
  eq(w.to(await w.sent()), [], 'Cy muted the list');
  await as(w.db, w.cy, () => w.db.query(`select set_list_muted($1, false)`, [w.list]));
  await as(w.db, w.cy, () => w.db.query(`select set_group_muted($1, true)`, [w.group]));
  await w.comment(w.ann, w.picnic, 'Me');
  eq(w.to(await w.sent()), ['bo'], 'Cy muted the group');
});

console.log('\nA guest who signs in');

const signIn = async (w, guest, account) => {
  const pass = await as(w.db, guest, async () => (await one(w.db, `select start_transfer() as pass`)).pass, GUEST);
  return as(w.db, account, async () => (await one(w.db, `select claim_transfer($1) as moved`, [pass])).moved);
};

await test('keeps the people they blocked, and the account keeps its own', async () => {
  const w = await world();
  // Ann used the app as a guest on a new phone, joined the group there and blocked Bo, then
  // signed in to the account she already had, which had blocked Cy.
  const guest = await newUser(w.db, 'Ann (new phone)');
  await as(w.db, guest, () => w.db.query(`select join_group($1)`, [w.code]), GUEST);
  await w.block(guest, w.bo, true, GUEST);
  await w.block(w.ann, w.cy);
  await signIn(w, guest, w.ann);
  eq(await w.blockedBy(w.ann), ['Bo', 'Cy']);
  eq((await rows(w.db, `select 1 from blocks where user_id = $1 or blocked_id = $1`, [guest])).length, 0, 'nothing is left of the guest');
  await w.comment(w.bo, w.picnic, 'Hello');
  eq(w.to(await w.sent()), ['cy'], 'and Bo still does not reach her');
});

await test('whoever blocked the guest has blocked the account, so signing in does not shake a block off', async () => {
  const w = await world();
  const guest = await newUser(w.db, 'Dee (guest)');
  const dee = await newUser(w.db, 'Dee');
  await w.register(dee, 'dee');
  await as(w.db, guest, () => w.db.query(`select join_group($1)`, [w.code]), GUEST);
  await w.block(w.bo, guest);
  eq(await signIn(w, guest, dee), 1, 'groups moved');
  eq(await rows(w.db, `select blocked_id, name from blocks where user_id = $1`, [w.bo]), [{ blocked_id: dee, name: 'Dee (guest)' }]);
  await w.sent();
  await w.comment(dee, w.picnic, 'Hello from my account');
  eq(w.to(await w.sent()), ['ann', 'cy']);
});

await test('a block that is already there is kept once', async () => {
  const w = await world();
  const guest = await newUser(w.db, 'Ann (new phone)');
  await as(w.db, guest, () => w.db.query(`select join_group($1)`, [w.code]), GUEST);
  await w.block(guest, w.bo, true, GUEST);
  await w.block(w.ann, w.bo);
  await w.block(w.cy, guest);
  await w.block(w.cy, w.ann);
  await signIn(w, guest, w.ann);
  eq(await w.blockedBy(w.ann), ['Bo']);
  eq(await w.blockedBy(w.cy), ['Ann']);
});

await test('an account and its own guest that had blocked each other do not end up blocking themselves', async () => {
  const w = await world();
  const guest = await newUser(w.db, 'Ann (new phone)');
  await as(w.db, guest, () => w.db.query(`select join_group($1)`, [w.code]), GUEST);
  await w.block(guest, w.ann, true, GUEST);
  await w.block(w.ann, guest);
  await signIn(w, guest, w.ann);
  eq((await rows(w.db, `select 1 from blocks`)).length, 0);
});
