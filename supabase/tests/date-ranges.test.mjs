// Database tests for supabase/updates/034-date-ranges.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, REPO, test } from './harness.mjs';

const UPDATE = '034-date-ranges.sql';

// With the reminders of update 001 as well, which go by a plan's start.
for (const pushes of [false, true]) {
  const db = await freshDb([...(pushes ? ['001-push-notifications.sql'] : []), UPDATE]);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const zed = await newUser(db, 'Zed');
  const group = await as(db, ann, async () => (await one(db, `select create_group('Friends', 'sky', array['Games']) as id`)).id);
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
  await as(db, bo, () => db.query(`select join_group($1)`, [code]));
  const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);
  const { id: idea } = await as(db, ann, () => one(db, `insert into ideas (group_id, list_id, title, added_by) values ($1, $2, 'Krillion battle', $3) returning id`, [group, list, ann]));

  const plan = (user, start, until) => as(db, user, () => db.query(`update ideas set planned_for = $2, planned_until = $3 where id = $1`, [idea, start, until]));
  const dates = async () => {
    const row = await one(db, `select to_char(planned_for at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as start, to_char(planned_until at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as until from ideas where id = $1`, [idea]);
    return [row.start, row.until];
  };

  console.log(`\nPlans that last more than a day${pushes ? ' (with update 001)' : ''}`);

  await test('an idea starts with no last day', async () => {
    eq(await dates(), [null, null]);
  });

  await test('any member can give a plan a start and a last day', async () => {
    await plan(bo, '2027-03-05T19:00:00Z', '2027-03-11T19:00:00Z');
    eq(await dates(), ['2027-03-05 19:00', '2027-03-11 19:00']);
  });

  await test('someone outside the group cannot', async () => {
    await plan(zed, '2027-04-01T10:00:00Z', '2027-04-02T10:00:00Z');
    eq(await dates(), ['2027-03-05 19:00', '2027-03-11 19:00']);
  });

  await test('the start can move with the last day left where it is', async () => {
    await as(db, ann, () => db.query(`update ideas set planned_for = '2027-03-06T19:00:00Z' where id = $1`, [idea]));
    eq(await dates(), ['2027-03-06 19:00', '2027-03-11 19:00']);
  });

  await test('a last day that is not after the start is dropped, leaving a plan of one moment', async () => {
    await plan(ann, '2027-03-05T19:00:00Z', '2027-03-05T19:00:00Z');
    eq(await dates(), ['2027-03-05 19:00', null]);
    await plan(ann, '2027-03-05T19:00:00Z', '2027-03-01T19:00:00Z');
    eq(await dates(), ['2027-03-05 19:00', null]);
  });

  await test('a start moved past the last day drops it, as a copy of the app from before would do', async () => {
    await plan(ann, '2027-03-05T19:00:00Z', '2027-03-11T19:00:00Z');
    await as(db, bo, () => db.query(`update ideas set planned_for = '2027-03-20T19:00:00Z' where id = $1`, [idea]));
    eq(await dates(), ['2027-03-20 19:00', null]);
  });

  await test('taking the date off takes the last day off too', async () => {
    await plan(ann, '2027-03-05T19:00:00Z', '2027-03-11T19:00:00Z');
    await as(db, ann, () => db.query(`update ideas set planned_for = null where id = $1`, [idea]));
    eq(await dates(), [null, null]);
  });

  await test('a last day cannot be kept on an idea with no start', async () => {
    await as(db, ann, () => db.query(`update ideas set planned_until = '2027-03-11T19:00:00Z' where id = $1`, [idea]));
    eq(await dates(), [null, null]);
    const made = await as(db, bo, () => one(db, `insert into ideas (group_id, list_id, title, added_by, planned_until) values ($1, $2, 'No start', $3, '2027-03-11T19:00:00Z') returning planned_until`, [group, list, bo]));
    eq(made.planned_until, null);
  });

  await test('the longest a plan lasts is 366 days', async () => {
    await plan(ann, '2027-03-05T19:00:00Z', '2030-01-01T19:00:00Z');
    eq(await dates(), ['2027-03-05 19:00', '2028-03-05 19:00']);
  });

  await test('an idea can be added with both dates', async () => {
    const made = await as(db, ann, () =>
      one(db, `insert into ideas (group_id, list_id, title, added_by, planned_for, planned_until) values ($1, $2, 'Wedding', $3, '2027-06-04T16:00:00Z', '2027-06-06T16:00:00Z') returning (planned_until - planned_for)::text as lasts`, [group, list, ann]));
    eq(made.lasts, '2 days');
  });

  await test('changing anything else about a plan leaves both dates alone', async () => {
    await plan(ann, '2027-03-05T19:00:00Z', '2027-03-11T19:00:00Z');
    await as(db, bo, () => db.query(`update ideas set title = 'Krillion battle, week 1', note = 'Highest score wins' where id = $1`, [idea]));
    eq(await dates(), ['2027-03-05 19:00', '2027-03-11 19:00']);
  });

  await test('marking it as done keeps both dates', async () => {
    await as(db, ann, () => db.query(`update ideas set done_at = now() where id = $1`, [idea]));
    eq(await dates(), ['2027-03-05 19:00', '2027-03-11 19:00']);
    await as(db, ann, () => db.query(`update ideas set done_at = null where id = $1`, [idea]));
  });

  await test('running the update again keeps the dates', async () => {
    await db.exec(fs.readFileSync(path.join(REPO, 'supabase', 'updates', UPDATE), 'utf8'));
    eq(await dates(), ['2027-03-05 19:00', '2027-03-11 19:00']);
  });
}
