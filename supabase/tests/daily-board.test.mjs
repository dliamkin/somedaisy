// Database tests for supabase/updates/035-daily-board.sql. Run with: npm run test:db
//
// They load the real SQL into an in-memory Postgres, with a stand-in for pg_net that records
// each push instead of sending it.
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, rejects, REPO, rows, test } from './harness.mjs';

const BEFORE = ['001-push-notifications.sql', '003-comments.sql', '010-notification-polish.sql', '024-nudges.sql', '034-date-ranges.sql'];
const UPDATE = '035-daily-board.sql';

// A day that many days from today, as the database writes a date: "2026-12-12".
const dayFrom = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
// Noon on that day, so the day is the same one wherever the database thinks it is.
const noonFrom = (offset) => `${dayFrom(offset)}T12:00:00Z`;
const TODAY = dayFrom(0);

console.log('\nA daily board');

await test('says which updates to run first', async () => {
  await rejects(freshDb(['034-date-ranges.sql', UPDATE]), /Run updates 001/);
  await rejects(freshDb(['001-push-notifications.sql', '003-comments.sql', '010-notification-polish.sql', '034-date-ranges.sql', UPDATE]), /Run update 024/);
  await rejects(freshDb(['001-push-notifications.sql', '003-comments.sql', '010-notification-polish.sql', '024-nudges.sql', UPDATE]), /Run update 034/);
});

// With and without update 016, which sends the "something changed" signal.
for (const live of [false, true]) {
  const db = await freshDb([...BEFORE, ...(live ? ['016-live-updates.sql'] : []), UPDATE]);
  // Ann, Bo and Cy share "Friends". Zed is an outsider.
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const cy = await newUser(db, 'Cy');
  const zed = await newUser(db, 'Zed');
  const group = await as(db, ann, async () => (await one(db, `select create_group('Friends', 'sky', array['Games']) as id`)).id);
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
  for (const user of [bo, cy]) await as(db, user, () => db.query(`select join_group($1)`, [code]));
  const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);
  for (const [user, token] of [[ann, 'ann'], [bo, 'bo'], [cy, 'cy'], [zed, 'zed']]) {
    await as(db, user, () => db.query(`select register_push_token($1, 'ios', 'UTC')`, [`ExponentPushToken[${token}-phone]`]));
  }
  const sent = async () => {
    const calls = await rows(db, `select body from net.calls order by id`);
    await db.exec(`delete from net.calls`);
    return calls.flatMap((c) => c.body);
  };
  const phones = (pushes) => pushes.map((p) => p.to).sort();
  const phone = (name) => `ExponentPushToken[${name}-phone]`;

  // A plan that started `from` days from today and lasts `days` days, asking for `daily` each day.
  const addPlan = (title, from, days, daily) =>
    as(db, ann, async () =>
      (await one(db, `insert into ideas (group_id, list_id, title, added_by, planned_for, planned_until, daily) values ($1, $2, $3, $4, $5, $6, $7) returning id`, [group, list, title, ann, noonFrom(from), noonFrom(from + days - 1), daily])).id);
  const save = (user, idea, day, score = null, { today = TODAY, note = null } = {}) =>
    as(db, user, () => db.query(`select save_check_in($1, $2::date, $3::date, $4::numeric, $5)`, [idea, day, today, score, note]));
  const remove = (user, idea, day) => as(db, user, async () => (await one(db, `select remove_check_in($1, $2::date) as gone`, [idea, day])).gone);
  // What is kept for an idea: each entry as "Name day score", in order.
  const kept = async (idea) =>
    (await rows(db, `select p.name, c.day::text as day, c.score::text as score from check_ins c join profiles p on p.id = c.user_id where c.idea_id = $1 order by c.day, p.name`, [idea])).map((r) => `${r.name} ${r.day} ${r.score ?? 'tick'}`);
  const entry = (idea, user, day) =>
    one(db, `select score::text as score, note, logged_on::text as logged_on, logged_on > day as late, edited_at is not null as edited from check_ins where idea_id = $1 and user_id = $2 and day = $3`, [idea, user, day]);

  console.log(`\nA daily board${live ? ' (with update 016)' : ''}`);

  // Started two days ago and runs for a week.
  const battle = await addPlan('Krillion battle', -2, 7, 'score');
  await sent();

  await test('a plan says what it asks for each day, and only a tick or a score', async () => {
    eq((await one(db, `select daily from ideas where id = $1`, [battle])).daily, 'score');
    await rejects(as(db, ann, () => db.query(`update ideas set daily = 'photo' where id = $1`, [battle])), /ideas_daily_kind/);
  });

  await test('a member saves today\'s score', async () => {
    await save(ann, battle, TODAY, 300);
    eq(await kept(battle), [`Ann ${TODAY} 300`]);
    eq(await entry(battle, ann, TODAY), { score: '300', note: null, logged_on: TODAY, late: false, edited: false });
  });

  await test('each person has their own entry for a day', async () => {
    await save(bo, battle, TODAY, 305, { note: '  New record!  ' });
    eq(await kept(battle), [`Ann ${TODAY} 300`, `Bo ${TODAY} 305`]);
    eq((await entry(battle, bo, TODAY)).note, 'New record!');
  });

  await test('a day that was missed can be filled in later, and is marked as late', async () => {
    await save(bo, battle, dayFrom(-1), 245);
    eq(await entry(battle, bo, dayFrom(-1)), { score: '245', note: null, logged_on: TODAY, late: true, edited: false });
    await save(ann, battle, dayFrom(-2), 280);
    eq((await entry(battle, ann, dayFrom(-2))).late, true);
  });

  await test('saving a day again changes its entry, and a changed score says so', async () => {
    await save(ann, battle, TODAY, 310);
    eq(await entry(battle, ann, TODAY), { score: '310', note: null, logged_on: TODAY, late: false, edited: true });
    eq((await kept(battle)).filter((line) => line.startsWith('Ann')), [`Ann ${dayFrom(-2)} 280`, `Ann ${TODAY} 310`]);
  });

  await test('changing only the note does not mark the score as changed', async () => {
    await save(bo, battle, TODAY, 305, { note: 'Still my best' });
    eq(await entry(battle, bo, TODAY), { score: '305', note: 'Still my best', logged_on: TODAY, late: false, edited: false });
  });

  await test('the day an entry was first saved on stands when it is changed later', async () => {
    await db.query(`update check_ins set logged_on = $3 where idea_id = $1 and user_id = $2 and day = $3`, [battle, ann, dayFrom(-2)]);
    await save(ann, battle, dayFrom(-2), 285);
    eq(await entry(battle, ann, dayFrom(-2)), { score: '285', note: null, logged_on: dayFrom(-2), late: false, edited: true });
  });

  await test('a day that has not come yet is refused', async () => {
    await rejects(save(ann, battle, dayFrom(1), 999), /has not come yet/);
    // Nor by claiming it is already tomorrow by more than a phone's clock could be out.
    await rejects(save(ann, battle, dayFrom(3), 999, { today: dayFrom(3) }), /date on your phone/);
    await rejects(save(ann, battle, dayFrom(-1), 999, { today: dayFrom(-3) }), /date on your phone/);
  });

  await test('a phone a day ahead of the database, or a day behind, is believed', async () => {
    await save(cy, battle, dayFrom(1), 200, { today: dayFrom(1) });
    eq(await entry(battle, cy, dayFrom(1)), { score: '200', note: null, logged_on: dayFrom(1), late: false, edited: false });
    await remove(cy, battle, dayFrom(1));
    await save(cy, battle, dayFrom(-1), 210, { today: dayFrom(-1) });
    eq((await entry(battle, cy, dayFrom(-1))).late, false);
  });

  await test('a day outside the days it lasts is refused', async () => {
    await rejects(save(ann, battle, dayFrom(-9), 100), /not one of the days/);
  });

  await test('a score has to be a number of a sensible size', async () => {
    await rejects(save(cy, battle, TODAY, null), /Enter a number/);
    await rejects(save(cy, battle, TODAY, 'NaN'), /Enter a number/);
    await rejects(save(cy, battle, TODAY, 5000000000), /Enter a number/);
    await save(cy, battle, TODAY, 12.345);
    eq((await entry(battle, cy, TODAY)).score, '12.35');
    await save(cy, battle, TODAY, -4);
    eq((await entry(battle, cy, TODAY)).score, '-4');
  });

  await test('a long note is cut short', async () => {
    await save(cy, battle, TODAY, 250, { note: 'x'.repeat(500) });
    eq((await entry(battle, cy, TODAY)).note.length, 200);
  });

  await test('members see the entries, and someone outside the group sees none', async () => {
    eq((await as(db, bo, () => rows(db, `select day from check_ins where idea_id = $1`, [battle]))).length, 6);
    eq(await as(db, zed, () => rows(db, `select day from check_ins where idea_id = $1`, [battle])), []);
  });

  await test('nobody writes an entry except through the two functions', async () => {
    await rejects(as(db, ann, () => db.query(`insert into check_ins (idea_id, group_id, user_id, day, logged_on, score) values ($1, $2, $3, $4, $4, 9999)`, [battle, group, bo, dayFrom(-2)])), /row-level security/);
    await as(db, ann, () => db.query(`update check_ins set score = 9999 where idea_id = $1`, [battle]));
    await as(db, ann, () => db.query(`delete from check_ins where idea_id = $1`, [battle]));
    eq((await kept(battle)).some((line) => line.includes('9999')), false);
    eq((await kept(battle)).length, 6);
  });

  await test('someone outside the group cannot save an entry or take one back', async () => {
    await rejects(save(zed, battle, TODAY, 1), /not in one of your groups/);
    await rejects(remove(zed, battle, TODAY), /not in one of your groups/);
    await rejects(as(db, null, () => db.query(`select save_check_in($1, $2::date, $2::date, 1)`, [battle, TODAY])), /Not signed in|permission denied/);
  });

  await test('a person takes back their own entry, and only their own', async () => {
    eq(await remove(cy, battle, dayFrom(-1)), true);
    eq(await remove(cy, battle, dayFrom(-1)), false);
    eq(await remove(cy, battle, dayFrom(-2)), false);
    eq((await kept(battle)).filter((line) => line.startsWith('Ann')).length, 2);
  });

  await test('an entry earns nothing, and sends nothing', async () => {
    eq(await sent(), []);
    eq((await one(db, `select done_at from ideas where id = $1`, [battle])).done_at, null);
  });

  // ---------- A tick each day ----------

  const steps = await addPlan('10,000 steps', -1, 3, 'tick');

  await test('a tick is an entry with no score, whatever was sent', async () => {
    await save(ann, steps, TODAY, 7);
    await save(bo, steps, dayFrom(-1));
    eq(await kept(steps), [`Bo ${dayFrom(-1)} tick`, `Ann ${TODAY} tick`]);
    eq((await entry(steps, bo, dayFrom(-1))).late, true);
  });

  await test('ticking a day twice leaves one tick', async () => {
    await save(ann, steps, TODAY);
    eq((await kept(steps)).length, 2);
    eq((await entry(steps, ann, TODAY)).edited, false);
  });

  // ---------- Boards that are not there, or are closed ----------

  await test('an idea with no daily board takes no entries', async () => {
    const plain = await addPlan('Wedding', 0, 3, null);
    await rejects(save(ann, plain, TODAY, 1), /no daily board/);
    const oneDay = await as(db, ann, async () => (await one(db, `insert into ideas (group_id, list_id, title, added_by, planned_for, daily) values ($1, $2, 'One night', $3, $4, 'score') returning id`, [group, list, ann, noonFrom(0)])).id);
    await rejects(save(ann, oneDay, TODAY, 1), /no daily board/);
  });

  await test('the board stays open for two days after the last day, and then closes', async () => {
    const justOver = await addPlan('Ended two days ago', -8, 7, 'score');
    await save(bo, justOver, dayFrom(-2), 50);
    eq((await entry(justOver, bo, dayFrom(-2))).late, true);
    const longOver = await addPlan('Ended a week ago', -13, 7, 'score');
    await rejects(save(bo, longOver, dayFrom(-7), 50), /board is closed/);
    await rejects(remove(bo, longOver, dayFrom(-7)), /board is closed/);
  });

  await test('marking the plan as done closes its board, and keeps what is on it', async () => {
    await as(db, ann, () => db.query(`update ideas set done_at = now() where id = $1`, [steps]));
    await rejects(save(cy, steps, TODAY), /board is closed/);
    await rejects(remove(ann, steps, TODAY), /board is closed/);
    eq((await kept(steps)).length, 2);
    // Put back on its list, it is open again.
    await as(db, ann, () => db.query(`update ideas set done_at = null where id = $1`, [steps]));
    await save(cy, steps, TODAY);
    eq((await kept(steps)).length, 3);
    await sent();
  });

  // ---------- The winner ----------

  const winnerOf = async (idea) => {
    const row = await one(db, `select w.name as winner, b.name as by, i.winner_at > now() - interval '1 minute' as fresh from ideas i left join profiles w on w.id = i.winner left join profiles b on b.id = i.winner_by where i.id = $1`, [idea]);
    return { winner: row.winner, by: row.by, fresh: row.fresh };
  };
  const name = (user, idea, winner) => as(db, user, () => db.query(`update ideas set winner = $2 where id = $1`, [idea, winner]));

  await test('any member names the winner, and the database writes who named them and when', async () => {
    await name(bo, battle, ann);
    eq(await winnerOf(battle), { winner: 'Ann', by: 'Bo', fresh: true });
  });

  await test('the rest of the group is told, and not the one who named them', async () => {
    const pushes = await sent();
    eq(phones(pushes), [phone('ann'), phone('cy')]);
    eq(pushes[0].body, 'Bo named Ann the winner of Krillion battle');
    eq(pushes[0].title, 'Friends');
    eq(pushes[0].data.idea, battle);
  });

  await test('someone else can name a different winner, and the group hears again', async () => {
    await name(cy, battle, cy);
    eq(await winnerOf(battle), { winner: 'Cy', by: 'Cy', fresh: true });
    const pushes = await sent();
    eq(phones(pushes), [phone('ann'), phone('bo')]);
    eq(pushes[0].body, 'Cy claimed the win for Krillion battle');
  });

  await test('naming the same winner again changes nothing and tells nobody', async () => {
    const before = await one(db, `select winner_at::text as at from ideas where id = $1`, [battle]);
    await name(ann, battle, cy);
    eq(await winnerOf(battle), { winner: 'Cy', by: 'Cy', fresh: true });
    eq(await one(db, `select winner_at::text as at from ideas where id = $1`, [battle]), before);
    eq(await sent(), []);
  });

  await test('nobody can name a winner in someone else\'s name', async () => {
    await as(db, bo, () => db.query(`update ideas set winner = $2, winner_by = $3 where id = $1`, [battle, bo, ann]));
    eq(await winnerOf(battle), { winner: 'Bo', by: 'Bo', fresh: true });
    await as(db, cy, () => db.query(`update ideas set winner_by = $2 where id = $1`, [battle, cy]));
    eq((await winnerOf(battle)).by, 'Bo');
    await sent();
  });

  await test('the winner has to be someone in the group', async () => {
    await rejects(name(ann, battle, zed), /someone in the group/);
    eq((await winnerOf(battle)).winner, 'Bo');
  });

  await test('someone outside the group cannot name a winner', async () => {
    await name(zed, battle, ann);
    eq((await winnerOf(battle)).winner, 'Bo');
  });

  await test('any member can take the winner off, quietly', async () => {
    await name(ann, battle, null);
    eq(await winnerOf(battle), { winner: null, by: null, fresh: null });
    eq(await sent(), []);
  });

  await test('someone with nudges switched off, or the group muted, is not told', async () => {
    await as(db, ann, () => db.query(`select set_notification_settings(true, true, p_nudges => false)`));
    await as(db, cy, () => db.query(`select set_group_muted($1, true)`, [group]));
    await name(bo, battle, bo);
    eq(await sent(), []);
    await as(db, ann, () => db.query(`select set_notification_settings(true, true, p_nudges => true)`));
    await as(db, cy, () => db.query(`select set_group_muted($1, false)`, [group]));
  });

  await test('a push that cannot be sent does not stop the winner being saved', async () => {
    await db.query(`select set_config('test.net_broken', 'on', false)`);
    await name(ann, battle, cy);
    await db.query(`select set_config('test.net_broken', 'off', false)`);
    eq((await winnerOf(battle)).winner, 'Cy');
    await sent();
  });

  await test('changing anything else about the idea leaves the winner alone', async () => {
    await as(db, ann, () => db.query(`update ideas set title = 'Krillion battle, week 1' where id = $1`, [battle]));
    eq(await winnerOf(battle), { winner: 'Cy', by: 'Ann', fresh: true });
    eq(await sent(), []);
  });

  await test('running the update again keeps the entries, the kinds and the winner', async () => {
    const before = await kept(battle);
    await db.exec(fs.readFileSync(path.join(REPO, 'supabase', 'updates', UPDATE), 'utf8'));
    eq(await kept(battle), before);
    eq((await one(db, `select daily from ideas where id = $1`, [battle])).daily, 'score');
    eq((await winnerOf(battle)).winner, 'Cy');
  });

  await test('when the person who named the winner deletes their account, the winner stays', async () => {
    const dee = await newUser(db, 'Dee');
    await as(db, dee, () => db.query(`select join_group($1)`, [code]));
    await name(dee, battle, bo);
    await db.query(`delete from profiles where id = $1`, [dee]);
    eq(await winnerOf(battle), { winner: 'Bo', by: null, fresh: true });
    await sent();
  });

  await test('someone who leaves the group takes their entries with them, and is no longer the winner', async () => {
    eq((await kept(battle)).some((line) => line.startsWith('Bo')), true);
    await db.query(`delete from group_members where group_id = $1 and user_id = $2`, [group, bo]);
    eq((await kept(battle)).some((line) => line.startsWith('Bo')), false);
    eq((await kept(steps)).some((line) => line.startsWith('Bo')), false);
    eq(await winnerOf(battle), { winner: null, by: null, fresh: null });
    // Everyone else's stay.
    eq((await kept(battle)).some((line) => line.startsWith('Ann')), true);
  });

  await test('removing the idea removes its entries', async () => {
    await as(db, ann, () => db.query(`delete from ideas where id = $1`, [steps]));
    eq(await rows(db, `select day from check_ins where idea_id = $1`, [steps]), []);
  });
}
