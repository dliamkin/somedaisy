// Database tests for supabase/updates/036-board-pushes.sql. Run with: npm run test:db
//
// They load the real SQL into an in-memory Postgres, with a stand-in for pg_net that records
// each push instead of sending it.
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, rejects, REPO, rows, test } from './harness.mjs';

const BEFORE = ['001-push-notifications.sql', '003-comments.sql', '010-notification-polish.sql', '024-nudges.sql', '032-find-a-day.sql', '034-date-ranges.sql', '035-daily-board.sql'];
const UPDATE = '036-board-pushes.sql';

const dayFrom = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const noonFrom = (offset) => `${dayFrom(offset)}T12:00:00Z`;
const TODAY = dayFrom(0);
// A day as a push writes it: "Sat 5 Dec".
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayWords = (key) => {
  const d = new Date(`${key}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

console.log('\nThe daily board tells people');

await test('says which updates to run first', async () => {
  await rejects(freshDb(['001-push-notifications.sql', '003-comments.sql', '010-notification-polish.sql', '024-nudges.sql', '034-date-ranges.sql', '035-daily-board.sql', UPDATE]), /Run update 032/);
  await rejects(freshDb(['001-push-notifications.sql', '003-comments.sql', '010-notification-polish.sql', '024-nudges.sql', '032-find-a-day.sql', UPDATE]), /Run update 035/);
});

const db = await freshDb([...BEFORE, UPDATE]);
// Ann, Bo, Cy and Di share "Friends". Zed is an outsider. Di's phone is five hours ahead of the others.
const ann = await newUser(db, 'Ann');
const bo = await newUser(db, 'Bo');
const cy = await newUser(db, 'Cy');
const di = await newUser(db, 'Di');
const zed = await newUser(db, 'Zed');
const group = await as(db, ann, async () => (await one(db, `select create_group('Friends', 'sky', array['Games']) as id`)).id);
const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
for (const user of [bo, cy, di]) await as(db, user, () => db.query(`select join_group($1)`, [code]));
const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);
for (const [user, token, zone] of [[ann, 'ann', 'UTC'], [bo, 'bo', 'UTC'], [cy, 'cy', 'UTC'], [di, 'di', 'Etc/GMT-5'], [zed, 'zed', 'UTC']]) {
  await as(db, user, () => db.query(`select register_push_token($1, 'ios', $2)`, [`ExponentPushToken[${token}-phone]`, zone]));
}
const sent = async () => {
  const calls = await rows(db, `select body from net.calls order by id`);
  await db.exec(`delete from net.calls`);
  return calls.flatMap((c) => c.body);
};
const phones = (pushes) => pushes.map((p) => p.to).sort();
const phone = (name) => `ExponentPushToken[${name}-phone]`;
const addPlan = (title, from, days, daily) =>
  as(db, ann, async () =>
    (await one(db, `insert into ideas (group_id, list_id, title, added_by, planned_for, planned_until, daily) values ($1, $2, $3, $4, $5, $6, $7) returning id`, [group, list, title, ann, noonFrom(from), noonFrom(from + days - 1), daily])).id);
const save = (user, idea, day, score = null, today = TODAY) => as(db, user, () => db.query(`select save_check_in($1, $2::date, $3::date, $4::numeric)`, [idea, day, today, score]));
// The hour it is now on a clock in UTC, and on Di's, which is five hours ahead.
const { hour: utcHour } = await one(db, `select extract(hour from now() at time zone 'UTC')::int as hour`);
const diHour = (utcHour + 5) % 24;
// Today on Di's clock, which is already tomorrow for the last five hours of the others' day.
const { day: diToday } = await one(db, `select (now() at time zone 'Etc/GMT-5')::date::text as day`);
const remind = async (hour) => (await one(db, `select send_board_reminders($1) as n`, [hour])).n;

// Started three days ago and runs for a week: today is one of its days on every clock.
const battle = await addPlan('Krillion battle', -3, 7, 'score');
const steps = await addPlan('10,000 steps', -3, 7, 'tick');
await sent();

console.log('\nWhen someone adds an entry');

await test('adding today\'s score tells everyone else in the group, with the score', async () => {
  await save(ann, battle, TODAY, 305);
  const pushes = await sent();
  eq(phones(pushes), [phone('bo'), phone('cy'), phone('di')]);
  eq(pushes[0].body, "Ann added today's score for Krillion battle: 305");
  eq(pushes[0].title, 'Friends');
  eq(pushes[0].data, { url: `/group/${group}`, idea: battle, page: 'today' });
});

await test('a score with a point in it is said as it was kept', async () => {
  await save(bo, battle, TODAY, 12.5);
  eq((await sent())[0].body, "Bo added today's score for Krillion battle: 12.5");
});

await test('changing an entry stays quiet', async () => {
  await save(ann, battle, TODAY, 310);
  eq(await sent(), []);
  eq((await one(db, `select score::text as score from check_ins where idea_id = $1 and user_id = $2 and day = $3`, [battle, ann, TODAY])).score, '310');
});

await test('a missed day filled in later says which day it was', async () => {
  await save(cy, battle, dayFrom(-2), 245);
  eq((await sent())[0].body, `Cy filled in ${dayWords(dayFrom(-2))} for Krillion battle: 245`);
});

await test('a tick is told too, for today and for a missed day', async () => {
  await save(ann, steps, TODAY);
  eq((await sent())[0].body, 'Ann ticked today for 10,000 steps');
  await save(ann, steps, dayFrom(-1));
  eq((await sent())[0].body, `Ann ticked ${dayWords(dayFrom(-1))} for 10,000 steps`);
});

await test('someone with nudges switched off, or the group muted, is not told', async () => {
  await as(db, bo, () => db.query(`select set_notification_settings(true, true, p_nudges => false)`));
  await as(db, cy, () => db.query(`select set_group_muted($1, true)`, [group]));
  await save(ann, battle, dayFrom(-1), 290);
  eq(phones(await sent()), [phone('di')]);
  await as(db, bo, () => db.query(`select set_notification_settings(true, true, p_nudges => true)`));
  await as(db, cy, () => db.query(`select set_group_muted($1, false)`, [group]));
});

await test('an entry that is refused tells nobody', async () => {
  await rejects(save(ann, battle, dayFrom(1), 999), /has not come yet/);
  await rejects(save(zed, battle, TODAY, 999), /not in one of your groups/);
  eq(await sent(), []);
});

await test('a push that cannot be sent does not stop the entry being saved', async () => {
  await db.query(`select set_config('test.net_broken', 'on', false)`);
  await save(di, battle, diToday, 280, diToday);
  await db.query(`select set_config('test.net_broken', 'off', false)`);
  eq((await one(db, `select score::text as score from check_ins where idea_id = $1 and user_id = $2 and day = $3`, [battle, di, diToday])).score, '280');
  await sent();
});

console.log('\nThe evening reminder');

// Where things stand today, on each person's own clock: on the battle Ann, Bo and Di have added today's and Cy has not.
// On the steps only Ann has.

await test('at the hour, whoever has not added today\'s entry on a running board is reminded', async () => {
  // Di's clock is five hours ahead, so this is not her hour.
  eq(await remind(utcHour), 3);
  const pushes = await sent();
  eq(pushes.map((p) => `${p.to} ${p.body}`).sort(), [
    `${phone('bo')} 10,000 steps, day 4 of 7: tick today if you did it`,
    `${phone('cy')} 10,000 steps, day 4 of 7: tick today if you did it`,
    `${phone('cy')} Krillion battle, day 4 of 7: add today's score`,
  ]);
  eq(pushes[0].title, 'Friends');
  eq(pushes.find((p) => p.body.startsWith('Krillion')).data, { url: `/group/${group}`, idea: battle, page: 'today' });
});

await test('each person is reminded once for a board and a day', async () => {
  eq(await remind(utcHour), 0);
  eq(await sent(), []);
});

await test('a person is reminded when it is the hour on their own clock', async () => {
  // Di has added today's score on the battle already, so only the steps are left.
  eq(await remind(diHour), 1);
  const pushes = await sent();
  eq(phones(pushes), [phone('di')]);
  // Which day of the seven it is on her clock: the fourth, or the fifth once her day has turned.
  eq(/^10,000 steps, day [45] of 7: tick today if you did it$/.test(pushes[0].body), true, pushes[0].body);
});

await test('at any other hour nobody is reminded', async () => {
  await db.exec(`delete from check_in_reminders`);
  eq(await remind((utcHour + 11) % 24), 0);
  eq(await sent(), []);
});

await test('someone with nudges switched off is not reminded, and a muted group stays silent', async () => {
  await db.exec(`delete from check_in_reminders`);
  await as(db, bo, () => db.query(`select set_notification_settings(true, true, p_nudges => false)`));
  await as(db, cy, () => db.query(`select set_group_muted($1, true)`, [group]));
  await remind(utcHour);
  eq(await sent(), []);
  await as(db, bo, () => db.query(`select set_notification_settings(true, true, p_nudges => true)`));
  await as(db, cy, () => db.query(`select set_group_muted($1, false)`, [group]));
});

await test('a board that has not started, has passed its last day, or is done reminds nobody', async () => {
  await db.exec(`delete from check_in_reminders`);
  await db.exec(`delete from check_ins`);
  await as(db, ann, () => db.query(`update ideas set done_at = now() where id = $1`, [steps]));
  await as(db, ann, () => db.query(`update ideas set planned_for = $2, planned_until = $3 where id = $1`, [battle, noonFrom(2), noonFrom(8)]));
  const over = await addPlan('Last week', -10, 7, 'score');
  const plain = await addPlan('Wedding', -1, 3, null);
  eq(await remind(utcHour), 0);
  eq(await sent(), []);
  await as(db, ann, () => db.query(`delete from ideas where id = any($1)`, [[over, plain]]));
  await as(db, ann, () => db.query(`update ideas set planned_for = $2, planned_until = $3 where id = $1`, [battle, noonFrom(-3), noonFrom(3)]));
  await sent();
});

await test('someone with no phone registered is passed over, and the rest are still reminded', async () => {
  const eve = await newUser(db, 'Eve');
  await as(db, eve, () => db.query(`select join_group($1)`, [code]));
  await db.exec(`delete from check_in_reminders`);
  eq(await remind(utcHour), 3);
  eq(phones(await sent()), [phone('ann'), phone('bo'), phone('cy')]);
});

await test('a phone with a time zone the database does not know is read as UTC', async () => {
  await db.query(`update push_tokens set timezone = 'Mars/Olympus_Mons' where user_id = $1`, [cy]);
  await db.exec(`delete from check_in_reminders`);
  eq(await remind(utcHour), 3);
  eq(phones(await sent()), [phone('ann'), phone('bo'), phone('cy')]);
  await db.query(`update push_tokens set timezone = 'UTC' where user_id = $1`, [cy]);
});

await test('the app can neither send the reminders nor read which have gone', async () => {
  await rejects(as(db, ann, () => db.query(`select send_board_reminders()`)), /permission denied/);
  eq(await as(db, ann, () => rows(db, `select day from check_in_reminders`)), []);
  eq((await rows(db, `select day from check_in_reminders`)).length, 3);
});

console.log('\nThe winner');

await test('naming the winner now opens the board when tapped', async () => {
  await as(db, bo, () => db.query(`update ideas set winner = $2 where id = $1`, [battle, ann]));
  const pushes = await sent();
  eq(pushes[0].body, 'Bo named Ann the winner of Krillion battle');
  eq(pushes[0].data, { url: `/group/${group}`, idea: battle, page: 'board' });
});

await test('changing a plan\'s dates keeps its winner', async () => {
  await as(db, ann, () => db.query(`update ideas set planned_for = $2 where id = $1`, [battle, noonFrom(-2)]));
  eq((await one(db, `select winner from ideas where id = $1`, [battle])).winner, ann);
});

await test('taking the date off takes the winner off too, with who named them', async () => {
  await as(db, cy, () => db.query(`update ideas set planned_for = null where id = $1`, [battle]));
  eq(await one(db, `select winner, winner_by, winner_at from ideas where id = $1`, [battle]), { winner: null, winner_by: null, winner_at: null });
  eq(await sent(), []);
});

await test('something put back on its list to be done again starts without last time\'s winner', async () => {
  await as(db, ann, () => db.query(`update ideas set planned_for = $2, planned_until = $3, winner = $4 where id = $1`, [battle, noonFrom(-3), noonFrom(3), bo]));
  await as(db, ann, () => db.query(`update ideas set done_at = now() where id = $1`, [battle]));
  // What "Do it again" sends.
  await as(db, bo, () => db.query(`update ideas set done_at = null, planned_for = null where id = $1`, [battle]));
  eq((await one(db, `select winner from ideas where id = $1`, [battle])).winner, null);
  await sent();
});

await test('running the update again changes nothing that was saved', async () => {
  const before = await rows(db, `select idea_id, user_id, day::text from check_in_reminders order by 1, 2, 3`);
  await db.exec(fs.readFileSync(path.join(REPO, 'supabase', 'updates', UPDATE), 'utf8'));
  eq(await rows(db, `select idea_id, user_id, day::text from check_in_reminders order by 1, 2, 3`), before);
});
