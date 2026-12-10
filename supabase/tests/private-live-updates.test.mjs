// Database tests for supabase/updates/045-private-live-updates.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, rejects, REPO, rows, test } from './harness.mjs';

const UPDATE = '045-private-live-updates.sql';
// Every update before this one: the signals come from tables that many of them add.
const BEFORE = fs.readdirSync(path.join(REPO, 'supabase/updates')).filter((file) => file.endsWith('.sql') && file < UPDATE).sort();
const sql = fs.readFileSync(path.join(REPO, 'supabase/updates', UPDATE), 'utf8');

const WORKED = 'Live updates now go to members only.';
const RULE = 'somedaisy_members_hear';

// A stand-in for Supabase's Realtime. Its table has row level security turned on and no rules,
// as on Supabase, and "send" writes the signal into it, as on Supabase.
const REALTIME_TABLE = `
create schema realtime;
create table realtime.messages (
  id uuid primary key default gen_random_uuid(),
  seq bigserial,
  topic text not null,
  extension text not null,
  payload jsonb,
  event text,
  private boolean default false
);
alter table realtime.messages enable row level security;
grant usage on schema realtime to anon, authenticated;
grant select, insert on realtime.messages to anon, authenticated;
grant usage on all sequences in schema realtime to anon, authenticated;
`;
const REALTIME = `${REALTIME_TABLE}
create function realtime.topic() returns text language sql stable as $$
  select nullif(current_setting('realtime.topic', true), '')::text;
$$;
grant execute on function realtime.topic() to anon, authenticated;
create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
returns void language plpgsql security definer as $$
begin
  if current_setting('test.realtime_broken', true) = 'on' then raise exception 'realtime is down'; end if;
  insert into realtime.messages (payload, event, topic, private, extension) values (payload, event, topic, private, 'broadcast');
end; $$;
`;

// Runs the update and gives back the row it ends with.
const run = async (database) => (await database.exec(sql)).at(-1).rows[0].result;

const db = await freshDb(BEFORE);
await db.exec(REALTIME);
const firstRun = await run(db);

// Ann and Bo share "Friends". Gus is in it too, as a guest. Zed is a stranger with a group of his own.
const ann = await newUser(db, 'Ann');
const bo = await newUser(db, 'Bo');
const gus = await newUser(db, 'Gus');
const zed = await newUser(db, 'Zed');
const makeGroup = (user, name) => as(db, user, async () => (await one(db, `select create_group($1, 'sky', array['Food']) as id`, [name])).id);
const group = await makeGroup(ann, 'Friends');
const other = await makeGroup(zed, 'Zed only');
const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
await as(db, bo, () => db.query(`select join_group($1)`, [code]));
await as(db, gus, () => db.query(`select join_group($1)`, [code]), { guest: true });
const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);
const { id: otherList } = await one(db, `select id from lists where group_id = $1`, [other]);
const addIdea = (user, title, g = group, l = list) =>
  as(db, user, async () => (await one(db, `insert into ideas (group_id, list_id, title, added_by) values ($1, $2, $3, $4) returning id`, [g, l, title, user])).id);
const idea = await addIdea(ann, 'Denya visit');
const otherIdea = await addIdea(zed, 'Solo trip', other, otherList);

// The signals sent since the last look, oldest first.
const sent = async () => {
  const out = await rows(db, `select topic, private, event, payload, extension from realtime.messages order by seq`);
  await db.exec(`delete from realtime.messages`);
  return out;
};
const told = async () => (await sent()).map((s) => `${s.private ? 'members' : 'open'} ${s.topic}`);

// Asks may_hear as that person.
const may = (user, topic, opts) => as(db, user, async () => (await one(db, `select may_hear($1) as ok`, [topic])).ok, opts);

// Realtime's own check, done the way Realtime does it: a row for that channel is put in its
// table, and the person is let in to listen only if they can read that row.
const readsRow = async (topic, extension, reading) => {
  const { id } = await one(db, `insert into realtime.messages (topic, extension) values ($1, $2) returning id`, [topic, extension]);
  await db.query(`select set_config('realtime.topic', $1, false)`, [topic]);
  try {
    return await reading(async () => (await rows(db, `select 1 from realtime.messages where id = $1`, [id])).length === 1);
  } finally {
    await db.query(`select set_config('realtime.topic', '', false)`);
    await db.query(`delete from realtime.messages where id = $1`, [id]);
  }
};
const hears = (user, topic, { extension = 'broadcast', ...opts } = {}) => readsRow(topic, extension, (look) => as(db, user, look, opts));
// The same check for someone who has not signed in.
const signedOut = async (fn) => {
  await db.exec('set role anon');
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
};
const callable = async (role, fn) => (await one(db, `select has_function_privilege($1, $2, 'execute') as ok`, [role, fn])).ok;

await sent();

console.log('\nLive updates for members only: the signals');

await test('the update says that it worked', () => {
  eq(firstRun, WORKED);
});

await test('adding an idea tells the group on its members-only channel, with a signal that carries nothing', async () => {
  await addIdea(ann, 'Sunrise walk');
  eq(await sent(), [{ topic: `group:${group}`, private: true, event: 'changed', payload: {}, extension: 'broadcast' }]);
});

await test('a comment tells the group and the people reading that idea, members only', async () => {
  await as(db, bo, () => db.query(`insert into comments (idea_id, group_id, user_id, body) values ($1, $2, $3, 'Yes please')`, [idea, group, bo]));
  eq(await told(), [`members group:${group}`, `members idea:${idea}`]);
});

await test('a reaction to a comment tells the people reading that idea, members only', async () => {
  const { id: comment } = await one(db, `select id from comments where idea_id = $1`, [idea]);
  await as(db, ann, () => db.query(`insert into comment_reactions (comment_id, idea_id, group_id, user_id, emoji) values ($1, $2, $3, $4, '👍')`, [comment, idea, group, ann]));
  eq(await told(), [`members idea:${idea}`]);
});

await test('a table from a later update tells the group on the members-only channel too', async () => {
  await as(db, ann, () => db.query(`select start_poll($1, 'Where do we eat?', 1, $2, $3::jsonb, '{}'::uuid[])`, [group, list, JSON.stringify([{ title: 'Noodles' }, { title: 'Pizza' }])]));
  eq(await told(), [`members group:${group}`]);
});

await test('joining, reacting, renaming and removing all go to members only', async () => {
  const cy = await newUser(db, 'Cy');
  await as(db, cy, () => db.query(`select join_group($1)`, [code]));
  await as(db, bo, () => db.query(`insert into reactions (idea_id, group_id, user_id, emoji) values ($1, $2, $3, '👍')`, [idea, group, bo]));
  await as(db, ann, () => db.query(`update lists set name = 'Dinner' where id = $1`, [list]));
  await as(db, ann, () => db.query(`update groups set name = 'Best friends' where id = $1`, [group]));
  const gone = await addIdea(ann, 'Never mind');
  await as(db, ann, () => db.query(`delete from ideas where id = $1`, [gone]));
  await as(db, cy, () => db.query(`select leave_group($1)`, [group]));
  const all = await told();
  eq(all.length >= 7, true, 'a signal for each save');
  eq([...new Set(all)], [`members group:${group}`]);
});

await test('one save that touches many rows still sends one signal', async () => {
  await db.transaction(async (tx) => {
    for (const title of ['One', 'Two', 'Three']) {
      await tx.query(`insert into ideas (group_id, list_id, title, added_by) values ($1, $2, $3, $4)`, [group, list, title, ann]);
    }
  });
  eq(await told(), [`members group:${group}`]);
});

await test('a change in one group tells only that group', async () => {
  await addIdea(zed, 'Another', other, otherList);
  eq(await told(), [`members group:${other}`]);
});

await test('a save that is refused sends nothing', async () => {
  await rejects(addIdea(zed, 'Sneaking in'), /row-level security|policy|not in this group/i, 'a stranger adding an idea');
  eq(await told(), []);
});

await test('when the signal cannot be sent, the change is saved all the same', async () => {
  await db.exec(`set test.realtime_broken = 'on'`);
  try {
    const kept = await addIdea(ann, 'Still saved');
    eq((await one(db, `select title from ideas where id = $1`, [kept])).title, 'Still saved');
    await as(db, bo, () => db.query(`insert into comments (idea_id, group_id, user_id, body) values ($1, $2, $3, 'Still said')`, [idea, group, bo]));
    eq(await told(), []);
  } finally {
    await db.exec(`set test.realtime_broken = 'off'`);
  }
  await addIdea(ann, 'Back to normal');
  eq(await told(), [`members group:${group}`]);
});

await test('people cannot call the signal functions themselves', async () => {
  for (const fn of ['public.tell_group()', 'public.tell_idea_of_reaction()']) {
    for (const role of ['anon', 'authenticated']) eq(await callable(role, fn), false, `${role} calling ${fn}`);
  }
});

console.log('\nLive updates for members only: who may listen');

await test('a member may listen to their group, and a stranger may not', async () => {
  eq(await may(ann, `group:${group}`), true);
  eq(await may(bo, `group:${group}`), true);
  eq(await may(zed, `group:${group}`), false);
  eq(await may(zed, `group:${other}`), true);
  eq(await may(ann, `group:${other}`), false);
});

await test('a member who has not added an email may listen like anyone else in the group', async () => {
  eq(await may(gus, `group:${group}`, { guest: true }), true);
  eq(await may(gus, `group:${other}`, { guest: true }), false);
});

await test('a member may listen to an idea of their group, and a stranger may not', async () => {
  eq(await may(bo, `idea:${idea}`), true);
  eq(await may(zed, `idea:${idea}`), false);
  eq(await may(zed, `idea:${otherIdea}`), true);
  eq(await may(bo, `idea:${otherIdea}`), false);
});

await test('an id that is nothing, or the wrong kind of thing, is a no', async () => {
  const nothing = '00000000-0000-4000-8000-000000000000';
  eq(await may(ann, `group:${nothing}`), false);
  eq(await may(ann, `idea:${nothing}`), false);
  // A group's id is not an idea, and an idea's id is not a group.
  eq(await may(ann, `idea:${group}`), false);
  eq(await may(ann, `group:${idea}`), false);
});

await test('any other name is a no, and never an error', async () => {
  const odd = [
    '',
    'group:',
    'idea:',
    group,
    `group:${group} `,
    ` group:${group}`,
    `group:${group}\n`,
    `group:${group}\nidea:${idea}`,
    `group:${group}:extra`,
    `GROUP:${group}`,
    `group:${group.toUpperCase()}`,
    `group:${group.replaceAll('-', '')}`,
    `groups:${group}`,
    `list:${list}`,
    `realtime:group:${group}`,
    'group:not-an-id',
    'group:%',
    `group:' or 1=1 --`,
    'x'.repeat(5000),
  ];
  for (const topic of odd) eq(await may(ann, topic), false, JSON.stringify(topic.slice(0, 60)));
  eq((await as(db, ann, () => one(db, `select may_hear(null) as ok`))).ok, false, 'no name at all');
});

await test('someone who has not signed in cannot ask', async () => {
  eq(await callable('anon', 'public.may_hear(text)'), false);
  eq(await callable('authenticated', 'public.may_hear(text)'), true);
  await rejects(signedOut(() => db.query(`select may_hear($1)`, [`group:${group}`])), /permission denied/i, 'asking while signed out');
});

await test('someone who leaves a group may no longer listen to it, or to its ideas', async () => {
  const dee = await newUser(db, 'Dee');
  await as(db, dee, () => db.query(`select join_group($1)`, [code]));
  eq(await may(dee, `group:${group}`), true);
  eq(await may(dee, `idea:${idea}`), true);
  await as(db, dee, () => db.query(`select leave_group($1)`, [group]));
  eq(await may(dee, `group:${group}`), false);
  eq(await may(dee, `idea:${idea}`), false);
  await sent();
});

console.log('\nLive updates for members only: the rule Realtime asks');

await test('Realtime lets a member in to their group and to its ideas', async () => {
  eq(await hears(ann, `group:${group}`), true);
  eq(await hears(bo, `idea:${idea}`), true);
  eq(await hears(gus, `group:${group}`, { guest: true }), true);
});

await test('Realtime turns a stranger away', async () => {
  eq(await hears(zed, `group:${group}`), false);
  eq(await hears(zed, `idea:${idea}`), false);
  eq(await hears(ann, `group:${other}`), false);
  eq(await hears(ann, 'anything-else'), false);
});

await test('Realtime turns away someone who has not signed in', async () => {
  eq(await readsRow(`group:${group}`, 'broadcast', signedOut), false);
});

await test('the rule is for signals only, not for seeing who is on a channel', async () => {
  eq(await hears(ann, `group:${group}`, { extension: 'presence' }), false);
});

await test('nobody but the database can send: a member cannot add a signal of their own', async () => {
  const add = `insert into realtime.messages (topic, extension, event, payload, private) values ($1, 'broadcast', 'changed', '{}', true)`;
  await rejects(as(db, ann, () => db.query(add, [`group:${group}`])), /row-level security/i, 'a member sending');
  await rejects(as(db, zed, () => db.query(add, [`group:${group}`])), /row-level security/i, 'a stranger sending');
  await rejects(signedOut(() => db.query(add, [`group:${group}`])), /row-level security/i, 'sending while signed out');
  eq(await told(), []);
});

await test('there is one rule on the table, and it is for reading', async () => {
  eq(await rows(db, `select policyname, cmd, roles::text as roles from pg_policies where schemaname = 'realtime' and tablename = 'messages'`), [
    { policyname: RULE, cmd: 'SELECT', roles: '{authenticated}' },
  ]);
});

console.log('\nLive updates for members only: running the update');

await test('the update is safe to run twice', async () => {
  eq(await run(db), WORKED);
  eq((await one(db, `select count(*)::int as n from pg_policies where schemaname = 'realtime' and tablename = 'messages'`)).n, 1);
  await addIdea(ann, 'After the second run');
  eq(await told(), [`members group:${group}`]);
  eq(await hears(ann, `group:${group}`), true);
  eq(await hears(zed, `group:${group}`), false);
});

await test('it points out a rule on the table that it did not add', async () => {
  await db.exec(`create policy "wide_open" on realtime.messages for select to authenticated using (true)`);
  try {
    const result = await run(db);
    eq(result.startsWith(WORKED), true, result);
    eq(result.endsWith('did not add: wide_open'), true, result);
  } finally {
    await db.exec(`drop policy "wide_open" on realtime.messages`);
  }
  eq(await run(db), WORKED);
});

await test('it says so when row level security is off on the table', async () => {
  await db.exec(`alter table realtime.messages disable row level security`);
  try {
    eq(/row level security is off/.test(await run(db)), true);
  } finally {
    await db.exec(`alter table realtime.messages enable row level security`);
  }
  eq(await run(db), WORKED);
});

await test('running update 016 or 026 again puts the open signal back, and this update takes it away again', async () => {
  await db.exec(fs.readFileSync(path.join(REPO, 'supabase/updates/016-live-updates.sql'), 'utf8'));
  await addIdea(ann, 'Open again');
  eq(await told(), [`open group:${group}`]);
  eq(await run(db), WORKED);
  await addIdea(ann, 'Members only again');
  eq(await told(), [`members group:${group}`]);
});

await test('where Realtime is not installed, the update runs, says so, and saving still works', async () => {
  const plain = await freshDb(BEFORE);
  eq(/Realtime is not installed here/.test(await run(plain)), true);
  const pat = await newUser(plain, 'Pat');
  const g = await as(plain, pat, async () => (await one(plain, `select create_group('Quiet', 'sky', array['Food']) as id`)).id);
  eq((await one(plain, `select name from groups where id = $1`, [g])).name, 'Quiet');
  eq((await as(plain, pat, () => one(plain, `select may_hear($1) as ok`, [`group:${g}`]))).ok, true);

  // Half of Realtime (its table without the rest) is not enough for a rule, and the update says so.
  await plain.exec(REALTIME_TABLE);
  eq(/the rule on realtime.messages is missing/.test(await run(plain)), true);
});
