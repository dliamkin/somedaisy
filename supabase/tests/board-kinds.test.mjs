// Database tests for supabase/updates/037-board-kinds.sql. Run with: npm run test:db
//
// They load the real SQL into an in-memory Postgres, with a stand-in for pg_net that records
// each push instead of sending it.
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, rejects, REPO, rows, test } from './harness.mjs';

const BEFORE = ['001-push-notifications.sql', '003-comments.sql', '010-notification-polish.sql', '024-nudges.sql', '032-find-a-day.sql', '034-date-ranges.sql', '035-daily-board.sql', '036-board-pushes.sql'];
const UPDATE = '037-board-kinds.sql';

const dayFrom = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const noonFrom = (offset) => `${dayFrom(offset)}T12:00:00Z`;
const TODAY = dayFrom(0);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayWords = (key) => {
  const d = new Date(`${key}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

console.log('\nMore kinds of daily board');

await test('says which update to run first', async () => {
  await rejects(freshDb([...BEFORE.slice(0, -1), UPDATE]), /Run update 036/);
});

// A database that already has boards and entries from before this update.
const db = await freshDb(BEFORE);
const ann = await newUser(db, 'Ann');
const bo = await newUser(db, 'Bo');
const zed = await newUser(db, 'Zed');
const group = await as(db, ann, async () => (await one(db, `select create_group('Friends', 'sky', array['Games']) as id`)).id);
const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
await as(db, bo, () => db.query(`select join_group($1)`, [code]));
const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);
for (const [user, token] of [[ann, 'ann'], [bo, 'bo'], [zed, 'zed']]) {
  await as(db, user, () => db.query(`select register_push_token($1, 'ios', 'UTC')`, [`ExponentPushToken[${token}-phone]`]));
}
const sent = async () => {
  const calls = await rows(db, `select body from net.calls order by id`);
  await db.exec(`delete from net.calls`);
  return calls.flatMap((c) => c.body);
};
const addPlan = (title, daily, most = null) =>
  as(db, ann, async () =>
    (await one(db, `insert into ideas (group_id, list_id, title, added_by, planned_for, planned_until, daily${most === null ? '' : ', daily_max'}) values ($1, $2, $3, $4, $5, $6, $7${most === null ? '' : `, ${Number(most)}`}) returning id`, [group, list, title, ann, noonFrom(-3), noonFrom(3), daily])).id);

const battle = await addPlan('Krillion battle', 'score');
const steps = await addPlan('10,000 steps', 'tick');
// Saved the way a copy of the app from before this update saves: five things, by name.
await as(db, ann, () => db.query(`select save_check_in(p_idea => $1, p_day => $2::date, p_today => $2::date, p_score => 300, p_note => 'Before')`, [battle, TODAY]));
await as(db, ann, () => db.query(`select save_check_in(p_idea => $1, p_day => $2::date, p_today => $2::date)`, [steps, TODAY]));
await sent();

await db.exec(fs.readFileSync(path.join(REPO, 'supabase', 'updates', UPDATE), 'utf8'));
await db.exec(`grant all on all tables in schema public to anon, authenticated`);

// An entry as the app now saves it: a number, a miss, or neither.
const save = (user, idea, day, { score = null, missed = false, today = TODAY } = {}) =>
  as(db, user, () => db.query(`select save_check_in(p_idea => $1, p_day => $2::date, p_today => $3::date, p_score => $4::numeric, p_note => null, p_missed => $5)`, [idea, day, today, score, missed]));
const entry = (idea, user, day) => one(db, `select score::text as score, missed, edited_at is not null as edited from check_ins where idea_id = $1 and user_id = $2 and day = $3`, [idea, user, day]);

await test('what was there before is untouched: the boards, their entries, and none of them a miss', async () => {
  eq(await entry(battle, ann, TODAY), { score: '300', missed: false, edited: false });
  eq(await entry(steps, ann, TODAY), { score: null, missed: false, edited: false });
  eq((await one(db, `select daily, daily_max from ideas where id = $1`, [battle])), { daily: 'score', daily_max: null });
});

await test('a copy of the app from before still saves an entry, with the five things it sends', async () => {
  await as(db, bo, () => db.query(`select save_check_in(p_idea => $1, p_day => $2::date, p_today => $2::date, p_score => 305, p_note => null)`, [battle, TODAY]));
  eq(await entry(battle, bo, TODAY), { score: '305', missed: false, edited: false });
  await as(db, bo, () => db.query(`select save_check_in(p_idea => $1, p_day => $2::date, p_today => $2::date)`, [steps, TODAY]));
  eq((await sent()).map((p) => p.body), ["Bo added today's score for Krillion battle: 305", 'Bo checked in today for 10,000 steps']);
});

await test('a board is one of four kinds, and nothing else', async () => {
  for (const kind of ['tick', 'score', 'low', 'tries']) {
    await as(db, ann, () => db.query(`update ideas set daily = $2 where id = $1`, [steps, kind]));
    eq((await one(db, `select daily from ideas where id = $1`, [steps])).daily, kind);
  }
  await rejects(as(db, ann, () => db.query(`update ideas set daily = 'photo' where id = $1`, [steps])), /ideas_daily_kind/);
  await as(db, ann, () => db.query(`update ideas set daily = 'tick' where id = $1`, [steps]));
});

console.log('\nLowest score wins');

const golf = await addPlan('Golf week', 'low');

await test('takes a number each day, like a board where the highest wins', async () => {
  await save(ann, golf, TODAY, { score: 72 });
  await save(bo, golf, dayFrom(-1), { score: 80.5 });
  eq(await entry(golf, ann, TODAY), { score: '72', missed: false, edited: false });
  eq((await sent()).map((p) => p.body), ["Ann added today's score for Golf week: 72", `Bo filled in ${dayWords(dayFrom(-1))} for Golf week: 80.5`]);
});

await test('needs a number, and has no such thing as a miss', async () => {
  await rejects(save(bo, golf, TODAY), /Enter a number/);
  await save(bo, golf, TODAY, { score: 90, missed: true });
  eq(await entry(golf, bo, TODAY), { score: '90', missed: false, edited: false });
  await sent();
});

console.log('\nFewest tries');

const wordle = await addPlan('Wordle week', 'tries');

await test('takes how many tries it took, from 1 to 6 unless the plan says otherwise', async () => {
  await save(ann, wordle, TODAY, { score: 3 });
  eq(await entry(wordle, ann, TODAY), { score: '3', missed: false, edited: false });
  await save(bo, wordle, TODAY, { score: 1 });
  eq((await sent()).map((p) => p.body), ['Ann got Wordle week in 3 tries today', 'Bo got Wordle week in 1 try today']);
  await save(ann, wordle, dayFrom(-1), { score: 6 });
  eq((await sent())[0].body, `Ann filled in ${dayWords(dayFrom(-1))} for Wordle week: 6 tries`);
});

await test('refuses a number of tries that could not be', async () => {
  for (const score of [0, 7, -1, 2.5, null, 'NaN']) await rejects(save(bo, wordle, dayFrom(-1), { score }), /from 1 to 6/, String(score));
  eq(await sent(), []);
});

await test('takes a miss, which has no number', async () => {
  await save(bo, wordle, dayFrom(-1), { missed: true });
  eq(await entry(wordle, bo, dayFrom(-1)), { score: null, missed: true, edited: false });
  eq((await sent())[0].body, `Bo filled in ${dayWords(dayFrom(-1))} for Wordle week: a miss`);
  // A number sent along with a miss is not kept.
  await save(bo, wordle, dayFrom(-2), { score: 4, missed: true });
  eq(await entry(wordle, bo, dayFrom(-2)), { score: null, missed: true, edited: false });
  await sent();
});

await test('a miss today is told as that', async () => {
  const other = await addPlan('Connections', 'tries');
  await save(ann, other, TODAY, { missed: true });
  eq((await sent())[0].body, 'Ann did not get Connections today');
});

await test('changing a miss into a number, or back, marks the entry as changed and tells nobody', async () => {
  await save(bo, wordle, dayFrom(-1), { score: 5 });
  eq(await entry(wordle, bo, dayFrom(-1)), { score: '5', missed: false, edited: true });
  await db.query(`update check_ins set edited_at = null where idea_id = $1`, [wordle]);
  await save(bo, wordle, dayFrom(-1), { missed: true });
  eq(await entry(wordle, bo, dayFrom(-1)), { score: null, missed: true, edited: true });
  await db.query(`update check_ins set edited_at = null where idea_id = $1`, [wordle]);
  await save(bo, wordle, dayFrom(-1), { missed: true });
  eq(await entry(wordle, bo, dayFrom(-1)), { score: null, missed: true, edited: false });
  eq(await sent(), []);
});

await test('a plan can allow more tries, or fewer, from 2 to 20', async () => {
  const eight = await addPlan('Octordle', 'tries', 8);
  await save(ann, eight, TODAY, { score: 8 });
  await rejects(save(bo, eight, TODAY, { score: 9 }), /from 1 to 8/);
  await rejects(as(db, ann, () => db.query(`update ideas set daily_max = 1 where id = $1`, [eight])), /ideas_daily_max/);
  await rejects(as(db, ann, () => db.query(`update ideas set daily_max = 21 where id = $1`, [eight])), /ideas_daily_max/);
  await sent();
});

await test('a miss is only ever kept with no number', async () => {
  await rejects(db.query(`update check_ins set missed = true where idea_id = $1 and user_id = $2 and day = $3`, [wordle, ann, TODAY]), /check_ins_missed_has_no_score/);
});

await test('every rule about when an entry can be saved still holds', async () => {
  await rejects(save(ann, wordle, dayFrom(1), { score: 2 }), /has not come yet/);
  await rejects(save(zed, wordle, TODAY, { score: 2 }), /not in one of your groups/);
  await as(db, ann, () => db.query(`update ideas set done_at = now() where id = $1`, [golf]));
  await rejects(save(bo, golf, dayFrom(-2), { score: 70 }), /board is closed/);
  eq(await sent(), []);
});

console.log('\nThe evening reminder');

await test('says what each kind of board is waiting for', async () => {
  await db.exec(`delete from check_ins`);
  await db.exec(`delete from check_in_reminders`);
  await db.query(`delete from ideas where id <> all($1)`, [[battle, steps, wordle]]);
  const { hour } = await one(db, `select extract(hour from now() at time zone 'UTC')::int as hour`);
  await db.query(`select send_board_reminders($1)`, [hour]);
  const said = [...new Set((await sent()).map((p) => p.body))].sort();
  eq(said, [
    '10,000 steps, day 4 of 7: check in if you did it today',
    "Krillion battle, day 4 of 7: add today's score",
    'Wordle week, day 4 of 7: add how many tries it took today',
  ]);
});

await test('running the update again keeps the kinds and the entries, and leaves one way to save', async () => {
  await save(ann, wordle, TODAY, { missed: true });
  await db.exec(fs.readFileSync(path.join(REPO, 'supabase', 'updates', UPDATE), 'utf8'));
  eq(await entry(wordle, ann, TODAY), { score: null, missed: true, edited: false });
  eq((await one(db, `select daily from ideas where id = $1`, [wordle])).daily, 'tries');
  eq((await one(db, `select count(*)::int as n from pg_proc where proname = 'save_check_in'`)).n, 1);
});

await test('running update 036 again and then this one leaves one way to save, the new one', async () => {
  await db.exec(fs.readFileSync(path.join(REPO, 'supabase', 'updates', '036-board-pushes.sql'), 'utf8'));
  eq((await one(db, `select count(*)::int as n from pg_proc where proname = 'save_check_in'`)).n, 2);
  await db.exec(fs.readFileSync(path.join(REPO, 'supabase', 'updates', UPDATE), 'utf8'));
  eq((await one(db, `select count(*)::int as n from pg_proc where proname = 'save_check_in'`)).n, 1);
  await save(bo, wordle, TODAY, { score: 2 });
  eq(await entry(wordle, bo, TODAY), { score: '2', missed: false, edited: false });
});
