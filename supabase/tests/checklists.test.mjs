// Database tests for supabase/updates/033-checklists.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, rejects, REPO, rows, test } from './harness.mjs';

const BEFORE = ['015-list-options.sql'];
const UPDATE = '033-checklists.sql';
// Points and stamps (update 008), which a mark on a checklist must never earn, and what they need.
const POINTS = ['001-push-notifications.sql', '002-account-transfer.sql', '003-comments.sql', '008-you-did-it.sql'];

console.log('\nChecklists');

await test('says which update to run first', async () => {
  await rejects(freshDb([UPDATE]), /Run update 015/);
});

// With and without update 016, which sends the "something changed" signal for every change to an idea.
for (const live of [false, true]) {
  const db = await freshDb([...POINTS, ...BEFORE, ...(live ? ['016-live-updates.sql'] : []), UPDATE]);
  // Ann, Bo and Cy share "Friends". Zed is an outsider.
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const cy = await newUser(db, 'Cy');
  const zed = await newUser(db, 'Zed');
  const group = await as(db, ann, async () => (await one(db, `select create_group('Friends', 'sky', array['Camping']) as id`)).id);
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
  for (const user of [bo, cy]) await as(db, user, () => db.query(`select join_group($1)`, [code]));
  const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);

  const addIdea = (user, title) =>
    as(db, user, async () => (await one(db, `insert into ideas (group_id, list_id, title, added_by) values ($1, $2, $3, $4) returning id`, [group, list, title, user])).id);
  // What the app sends: a time of its own to mark something, and nothing to take the mark off.
  const mark = (user, idea, at = new Date().toISOString()) => as(db, user, () => db.query(`update ideas set checked_at = $2 where id = $1`, [idea, at]));
  const unmark = (user, idea) => as(db, user, () => db.query(`update ideas set checked_at = null where id = $1`, [idea]));
  // An idea's mark: whether it has one, whether its time is the database's own, and who by.
  const markOf = async (idea) => {
    const row = await one(db, `select i.checked_at is not null as done, i.checked_at > now() - interval '1 minute' and i.checked_at <= now() as fresh, p.name as by from ideas i left join profiles p on p.id = i.checked_by where i.id = $1`, [idea]);
    return { done: row.done, fresh: row.fresh, by: row.by };
  };
  const NOT_DONE = { done: false, fresh: null, by: null };

  console.log(`\nChecklists${live ? ' (with update 016)' : ''}`);

  await test('a list starts as it was: not a checklist', async () => {
    eq(await one(db, `select dates, checks, links, notes from lists where id = $1`, [list]), { dates: true, checks: false, links: true, notes: true });
  });

  await test('any member can make it a checklist, and nobody outside the group can', async () => {
    await as(db, zed, () => db.query(`update lists set dates = false, checks = true where id = $1`, [list]));
    eq(await one(db, `select dates, checks from lists where id = $1`, [list]), { dates: true, checks: false });
    await as(db, bo, () => db.query(`update lists set dates = false, checks = true where id = $1`, [list]));
    eq(await one(db, `select dates, checks from lists where id = $1`, [list]), { dates: false, checks: true });
  });

  await test('a list is a checklist or it is not, never empty', async () => {
    await rejects(as(db, ann, () => db.query(`update lists set checks = null where id = $1`, [list])), /null value|not-null/);
  });

  await test('a new list can be made as a checklist', async () => {
    const made = await as(db, ann, () => one(db, `insert into lists (group_id, name, position, dates, checks, links, notes) values ($1, 'Shopping', 2, false, true, false, false) returning id`, [group]));
    eq(await one(db, `select dates, checks, links, notes from lists where id = $1`, [made.id]), { dates: false, checks: true, links: false, notes: false });
  });

  const tent = await addIdea(ann, 'Pack the tent');
  const stove = await addIdea(bo, 'Buy gas for the stove');

  await test('an idea starts not done', async () => {
    eq(await markOf(tent), NOT_DONE);
  });

  await test('a member marks it as done, and the database writes when and who', async () => {
    await mark(bo, tent);
    eq(await markOf(tent), { done: true, fresh: true, by: 'Bo' });
  });

  await test('the time is the database\'s own, whatever the phone sent', async () => {
    await mark(ann, stove, '2001-02-03T04:05:06Z');
    eq(await markOf(stove), { done: true, fresh: true, by: 'Ann' });
    await unmark(ann, stove);
    await mark(ann, stove, '2999-01-01T00:00:00Z');
    eq(await markOf(stove), { done: true, fresh: true, by: 'Ann' });
    await unmark(ann, stove);
  });

  await test('nobody can mark something in someone else\'s name', async () => {
    await as(db, cy, () => db.query(`update ideas set checked_at = now(), checked_by = $2 where id = $1`, [stove, ann]));
    eq(await markOf(stove), { done: true, fresh: true, by: 'Cy' });
    // Nor change the name on a mark that is already there.
    await as(db, bo, () => db.query(`update ideas set checked_by = $2 where id = $1`, [stove, bo]));
    eq((await markOf(stove)).by, 'Cy');
    await unmark(cy, stove);
  });

  await test('marking what is already done changes nothing: the first mark stands', async () => {
    const before = await one(db, `select checked_at::text as at from ideas where id = $1`, [tent]);
    await mark(cy, tent);
    eq(await one(db, `select checked_at::text as at from ideas where id = $1`, [tent]), before);
    eq((await markOf(tent)).by, 'Bo');
  });

  await test('any member can take the mark off again, and the name goes with it', async () => {
    await unmark(ann, tent);
    eq(await markOf(tent), NOT_DONE);
    // And it can be marked again, by whoever does it this time.
    await mark(cy, tent);
    eq(await markOf(tent), { done: true, fresh: true, by: 'Cy' });
  });

  await test('a name with no mark is not kept', async () => {
    await as(db, bo, () => db.query(`update ideas set checked_by = $2 where id = $1`, [stove, bo]));
    eq(await markOf(stove), NOT_DONE);
  });

  await test('someone outside the group can neither mark an idea nor take its mark off', async () => {
    await mark(zed, stove);
    eq(await markOf(stove), NOT_DONE);
    await unmark(zed, tent);
    eq((await markOf(tent)).done, true);
  });

  await test('changing anything else about an idea leaves its mark alone', async () => {
    const before = await one(db, `select checked_at::text as at, checked_by from ideas where id = $1`, [tent]);
    await as(db, ann, () => db.query(`update ideas set title = 'Pack the big tent', note = 'And the pegs' where id = $1`, [tent]));
    eq(await one(db, `select checked_at::text as at, checked_by from ideas where id = $1`, [tent]), before);
  });

  await test('an idea added already marked gets the database\'s time and the person adding it', async () => {
    const made = await as(db, bo, () =>
      one(db, `insert into ideas (group_id, list_id, title, added_by, checked_at, checked_by) values ($1, $2, 'Book the site', $3, '2001-02-03T04:05:06Z', $4) returning id`, [group, list, bo, ann]));
    eq(await markOf(made.id), { done: true, fresh: true, by: 'Bo' });
  });

  await test('a mark is only a mark: no points, no stamp, and the idea stays on its list', async () => {
    eq(await rows(db, `select id from completions where group_id = $1`, [group]), []);
    eq(await rows(db, `select id from ideas where group_id = $1 and done_at is not null`, [group]), []);
    eq(await rows(db, `select id from net.calls`), []);
  });

  await test('"We did it!" still works on a marked idea, and earns its points as before', async () => {
    await as(db, ann, () => db.query(`update ideas set done_at = now() where id = $1`, [tent]));
    eq((await one(db, `select count(*)::int as n from completions where idea_id = $1`, [tent])).n, 1);
    eq((await markOf(tent)).done, true);
    await as(db, ann, () => db.query(`update ideas set done_at = null where id = $1`, [tent]));
  });

  await test('turning the list back into another kind keeps every mark', async () => {
    await as(db, ann, () => db.query(`update lists set checks = false where id = $1`, [list]));
    eq((await markOf(tent)).done, true);
    // And the mark can still be taken off there.
    await unmark(bo, tent);
    eq(await markOf(tent), NOT_DONE);
    await mark(cy, tent);
    await as(db, ann, () => db.query(`update lists set checks = true where id = $1`, [list]));
  });

  await test('running the update again keeps the kinds and the marks', async () => {
    await db.exec(fs.readFileSync(path.join(REPO, 'supabase', 'updates', UPDATE), 'utf8'));
    eq(await one(db, `select dates, checks from lists where id = $1`, [list]), { dates: false, checks: true });
    eq(await markOf(tent), { done: true, fresh: true, by: 'Cy' });
    eq(await markOf(stove), NOT_DONE);
  });

  await test('when the person who marked it deletes their account, the mark stays with no name', async () => {
    await db.query(`delete from profiles where id = $1`, [cy]);
    eq(await markOf(tent), { done: true, fresh: true, by: null });
    // It can still be taken off, and put back by someone else.
    await unmark(ann, tent);
    eq(await markOf(tent), NOT_DONE);
    await mark(ann, tent);
    eq((await markOf(tent)).by, 'Ann');
  });
}
