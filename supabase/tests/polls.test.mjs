// Database tests for supabase/updates/042-polls.sql. Run with: npm run test:db
//
// They load the real SQL into an in-memory Postgres, with a stand-in for pg_net that records
// each push instead of sending it. The scores are checked against poll-cases.json, the same
// cases the app's own rules are checked with (src/lib/__tests__/polls-test.ts).
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, rejects, REPO, rows, test } from './harness.mjs';

const UPDATE = '042-polls.sql';
// Everything before it: a poll's notifications, reports, muted lists and blocks all come from earlier updates.
const BEFORE = fs.readdirSync(path.join(REPO, 'supabase/updates')).filter((file) => file.endsWith('.sql') && file < UPDATE).sort();
const sql = () => fs.readFileSync(path.join(REPO, 'supabase/updates', UPDATE), 'utf8');
const CASES = JSON.parse(fs.readFileSync(path.join(REPO, 'supabase/tests/poll-cases.json'), 'utf8'));
const GUEST = { guest: true };

// A stand-in for Supabase's Realtime: records every signal instead of sending it.
const REALTIME = `
create schema realtime;
create table realtime.sent (id bigserial primary key, payload jsonb, event text, topic text, private boolean);
create function realtime.send(payload jsonb, event text, topic text, private boolean default true)
returns void language plpgsql security definer as $$
begin
  insert into realtime.sent (payload, event, topic, private) values (payload, event, topic, private);
end; $$;
`;

const NOT_YOURS = /That poll is not in one of your groups/;
const NOBODY = '00000000-0000-4000-8000-000000000000';

// Ann, Bo and Cy share "Spain trip", which has a list for each of two cities. Barcelona has
// "Sagrada Familia" and "Tapas tour", Seville has "Royal Alcazar". Zed is a stranger with a group
// of his own. Olga runs SomeDaisy and is in neither. Everyone has a phone registered.
//
// Loading every update takes a second, so it is done once, and each test works on a copy.
const base = await freshDb([...BEFORE, UPDATE]);
await base.exec(REALTIME);
const PEOPLE = await (async () => {
  const db = base;
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const cy = await newUser(db, 'Cy');
  const zed = await newUser(db, 'Zed');
  const olga = await newUser(db, 'Olga');
  await db.query(`insert into admins (user_id) values ($1)`, [olga]);
  const group = await as(db, ann, async () => (await one(db, `select create_group('Spain trip', 'sky', array['Barcelona', 'Seville']) as id`)).id);
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
  for (const user of [bo, cy]) await as(db, user, () => db.query(`select join_group($1)`, [code]));
  const listOf = async (name) => (await one(db, `select id from lists where group_id = $1 and name = $2`, [group, name])).id;
  const barcelona = await listOf('Barcelona');
  const seville = await listOf('Seville');
  const elsewhere = await as(db, zed, async () => (await one(db, `select create_group('Zed alone', 'sky', array['Things']) as id`)).id);
  const { id: things } = await one(db, `select id from lists where group_id = $1`, [elsewhere]);
  for (const [user, name] of [[ann, 'ann'], [bo, 'bo'], [cy, 'cy'], [zed, 'zed'], [olga, 'olga']]) {
    await as(db, user, () => db.query(`select register_push_token($1, 'android', 'UTC')`, [`ExponentPushToken[${name}-phone]`]));
  }
  const add = (user, g, list, title) => as(db, user, async () =>
    (await one(db, `insert into ideas (group_id, list_id, title, added_by) values ($1, $2, $3, $4) returning id`, [g, list, title, user])).id);
  const sagrada = await add(ann, group, barcelona, 'Sagrada Familia');
  const tapas = await add(bo, group, barcelona, 'Tapas tour');
  const alcazar = await add(ann, group, seville, 'Royal Alcazar');
  const walk = await add(zed, elsewhere, things, 'Quiet walk');
  await db.exec(`delete from net.calls; delete from realtime.sent;`);
  return { ann, bo, cy, zed, olga, group, code, barcelona, seville, elsewhere, things, sagrada, tapas, alcazar, walk };
})();

const STAYS = ['Loft', 'Garden flat', 'Old town room'];

// The copies a test has open. Each is closed when its test ends, or the run would never finish.
const open = [];
async function world() {
  const db = await base.clone();
  open.push(db);
  const w = { db, ...PEOPLE };

  w.addIdea = (user, list, title, more = {}) => as(db, user, async () =>
    (await one(db, `insert into ideas (group_id, list_id, title, added_by, planned_for) values ($1, $2, $3, $4, $5) returning id`, [w.group, list, title, user, more.day ?? null])).id);
  // Start a poll. `fresh` are the options made for it: names, or {title, link, note, image_url}.
  w.start = (user, { question = 'Where do we stay?', picks = 2, list = w.barcelona, fresh = STAYS, borrowed = [], group = w.group } = {}, opts) =>
    as(db, user, async () =>
      (await one(db, `select start_poll($1, $2, $3, $4, $5::jsonb, $6::uuid[]) as id`,
        [group, question, picks, list, JSON.stringify(fresh.map((o) => (typeof o === 'string' ? { title: o } : o))), borrowed])).id, opts);
  w.more = (user, poll, { fresh = [], borrowed = [] } = {}) => as(db, user, async () =>
    (await one(db, `select add_poll_options($1, $2::jsonb, $3::uuid[]) as added`, [poll, JSON.stringify(fresh.map((o) => (typeof o === 'string' ? { title: o } : o))), borrowed])).added);
  w.drop = (user, poll, idea) => as(db, user, async () => (await one(db, `select remove_poll_option($1, $2) as pickers`, [poll, idea])).pickers);
  // A poll's options, as their ids by name.
  w.options = async (poll) => Object.fromEntries((await rows(db, `select i.title, i.id from poll_options o join ideas i on i.id = o.idea_id where o.poll_id = $1`, [poll])).map((r) => [r.title, r.id]));
  w.vote = (user, poll, first, second = null, opts) => as(db, user, () => db.query(`select save_poll_picks($1, $2, $3)`, [poll, first, second]), opts);
  w.unvote = (user, poll) => as(db, user, () => db.query(`select clear_poll_picks($1)`, [poll]));
  w.close = (user, poll, winner = null) => as(db, user, async () => (await one(db, `select close_poll($1, $2) as won`, [poll, winner])).won);
  w.reopen = (user, poll) => as(db, user, async () => (await one(db, `select reopen_poll($1) as undone`, [poll])).undone);
  w.remove = (user, poll, keep = true) => as(db, user, () => db.query(`select delete_poll($1, $2)`, [poll, keep]));
  w.release = (user, idea, list) => as(db, user, () => db.query(`select release_poll_option($1, $2)`, [idea, list]));
  // Who was nudged, in the order of their ids: the order the database answers in says nothing.
  w.nudge = (user, poll) => as(db, user, async () => [...(await one(db, `select nudge_poll($1) as nudged`, [poll])).nudged].sort());
  // What is kept, read as the owner of the tables.
  w.poll = (id) => one(db, `select question, picks, list_id, started_by, closed_at is not null as closed, closed_by, winner_idea, winner_title from polls where id = $1`, [id]);
  w.idea = async (id) => (await one(db, `select l.name as list, i.poll_id, i.group_pick_at is not null as pick from ideas i join lists l on l.id = i.list_id where i.id = $1`, [id])) ?? null;
  w.picks = async (poll) => (await rows(db, `select p.name, k.place, i.title from poll_picks k join profiles p on p.id = k.user_id join ideas i on i.id = k.idea_id where k.poll_id = $1 order by p.name, k.place`, [poll]))
    .map((r) => `${r.name} ${r.place} ${r.title}`);
  w.voters = async (poll) => (await rows(db, `select p.name from poll_votes v join profiles p on p.id = v.user_id where v.poll_id = $1 order by p.name`, [poll])).map((r) => r.name);
  w.count = async (what, params = []) => (await one(db, `select count(*)::int as n from ${what}`, params)).n;
  // What one person can read through the app's rules: the picks of a poll, and who has voted.
  w.sees = (user, poll, opts) => as(db, user, async () => ({
    polls: (await rows(db, `select 1 from polls where id = $1`, [poll])).length,
    options: (await rows(db, `select 1 from poll_options where poll_id = $1`, [poll])).length,
    votes: (await rows(db, `select 1 from poll_votes where poll_id = $1`, [poll])).length,
    picks: (await rows(db, `select 1 from poll_picks where poll_id = $1`, [poll])).length,
  }), opts);
  // The pushes queued since the last look.
  w.sent = async () => {
    const calls = await rows(db, `select body from net.calls order by id`);
    await db.exec(`delete from net.calls`);
    return calls.flatMap((c) => c.body);
  };
  w.to = (pushes) => pushes.map((p) => p.to.replace(/ExponentPushToken\[(.*)-phone\]/, '$1')).sort();
  // The signals sent to whoever has the group open, since the last look.
  w.told = async () => {
    const signals = await rows(db, `select topic from realtime.sent order by id`);
    await db.exec(`delete from realtime.sent`);
    return signals.map((s) => s.topic);
  };
  // A poll with three places to stay made for it and "Tapas tour" borrowed from Barcelona.
  w.stay = async (more = {}) => {
    const poll = await w.start(w.ann, { borrowed: [w.tapas], ...more });
    await w.sent();
    await w.told();
    return { poll, ...(await w.options(poll)) };
  };
  return w;
}

const check = (name, fn) =>
  test(name, async () => {
    try {
      await fn();
    } finally {
      for (const db of open.splice(0)) await db.close();
    }
  });

console.log('\nPolls: before it can run');

await check('it says which update to run first', async () => {
  const db = await freshDb(BEFORE.filter((file) => file !== '041-blocks.sql'));
  await rejects(db.exec(sql()), /Run update 041/);
});

await check('running the update a second time changes nothing', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft, s['Garden flat']);
  await w.db.exec(sql());
  eq(await w.picks(s.poll), ['Bo 1 Loft', 'Bo 2 Garden flat']);
  eq((await w.idea(s.Loft)).poll_id, s.poll, 'the poll still holds its options');
  await w.vote(w.cy, s.poll, s.Loft);
  eq(await w.close(w.ann, s.poll), s.Loft);
  eq(w.to(await w.sent()), ['bo', 'cy']);
});

console.log('\nPolls: starting one');

await check('a poll starts with options made for it and ideas borrowed from lists, in one go', async () => {
  const w = await world();
  const poll = await w.start(w.ann, { question: '  Where   do we stay? ', borrowed: [w.tapas, w.alcazar] });
  eq(await w.poll(poll), { question: 'Where do we stay?', picks: 2, list_id: w.barcelona, started_by: w.ann, closed: false, closed_by: null, winner_idea: null, winner_title: null });
  const o = await w.options(poll);
  eq(Object.keys(o).sort(), ['Garden flat', 'Loft', 'Old town room', 'Royal Alcazar', 'Tapas tour']);
  eq(await rows(w.db, `select i.title, o.made, o.added_by from poll_options o join ideas i on i.id = o.idea_id where o.poll_id = $1 order by i.title`, [poll]), [
    { title: 'Garden flat', made: true, added_by: w.ann },
    { title: 'Loft', made: true, added_by: w.ann },
    { title: 'Old town room', made: true, added_by: w.ann },
    { title: 'Royal Alcazar', made: false, added_by: w.ann },
    { title: 'Tapas tour', made: false, added_by: w.ann },
  ]);
  eq(await w.idea(o.Loft), { list: 'Barcelona', poll_id: poll, pick: false }, 'made for the poll: on its list, and held');
  eq((await one(w.db, `select added_by from ideas where id = $1`, [o.Loft])).added_by, w.ann);
  eq(await w.idea(w.tapas), { list: 'Barcelona', poll_id: poll, pick: false }, 'borrowed: held, on its own list');
  eq(await w.idea(w.alcazar), { list: 'Seville', poll_id: poll, pick: false }, 'borrowed from another list');
  eq(await w.idea(w.sagrada), { list: 'Barcelona', poll_id: null, pick: false }, 'an idea that was not asked for is left alone');
});

await check('options keep the order they were added in', async () => {
  const w = await world();
  const poll = await w.start(w.ann, { fresh: ['Zebra', 'Apple', 'Mango'], borrowed: [w.tapas, w.alcazar, w.tapas] });
  await w.more(w.bo, poll, { fresh: ['Last'], borrowed: [w.sagrada] });
  const order = await rows(w.db, `select i.title from poll_options o join ideas i on i.id = o.idea_id where o.poll_id = $1 order by o.seq`, [poll]);
  eq(order.map((r) => r.title), ['Zebra', 'Apple', 'Mango', 'Tapas tour', 'Royal Alcazar', 'Last', 'Sagrada Familia']);
});

await check('what cannot start a poll, and nothing is left behind when it is refused', async () => {
  const w = await world();
  const ideas = await w.count('ideas');
  await rejects(w.start(null), /Not signed in|permission denied/, 'signed out');
  await rejects(w.start(w.zed), /That group is not one of yours/, 'a stranger');
  await rejects(w.start(w.ann, { group: NOBODY }), /That group is not one of yours/, 'no such group');
  await rejects(w.start(w.ann, { question: '   ' }), /A poll needs a question/, 'no question');
  await rejects(w.start(w.ann, { question: 'x'.repeat(81) }), /80 characters at most/, 'a long question');
  await rejects(w.start(w.ann, { picks: 3 }), /one option, or their top two/, 'three picks');
  await rejects(w.start(w.ann, { picks: 0 }), /one option, or their top two/, 'no picks');
  await rejects(w.start(w.ann, { list: w.things }), /That list is not in this group/, 'a list from another group');
  await rejects(w.start(w.ann, { list: null }), /That list is not in this group/, 'no list');
  await rejects(w.start(w.ann, { fresh: ['Loft'] }), /at least two options/, 'one option');
  await rejects(w.start(w.ann, { fresh: [] }), /at least two options/, 'no options');
  await rejects(w.start(w.ann, { fresh: [], borrowed: [w.tapas, w.tapas] }), /at least two options/, 'the same idea twice is one option');
  await rejects(w.start(w.ann, { fresh: ['Loft', ''] }), /Every option needs a name/, 'an option with no name');
  await rejects(w.start(w.ann, { fresh: ['Loft', 'x'.repeat(121)] }), /120 characters at most/, 'a long name');
  await rejects(w.start(w.ann, { fresh: ['Loft'], borrowed: [w.walk] }), /That idea is not in this group/, 'an idea from another group');
  await rejects(w.start(w.ann, { fresh: ['Loft'], borrowed: [NOBODY] }), /That idea is not in this group/, 'an idea that is not there');
  eq(await w.count('polls'), 0, 'no poll');
  eq(await w.count('ideas'), ideas, 'no ideas');
  eq((await w.idea(w.tapas)).poll_id, null, 'nothing is held');
  eq(await w.sent(), [], 'and nobody was told');
});

await check('a question of 80 characters and a poll of 30 options are allowed, and 31 are not', async () => {
  const w = await world();
  const thirty = Array.from({ length: 30 }, (_, n) => `Place ${n + 1}`);
  const poll = await w.start(w.ann, { question: 'x'.repeat(80), fresh: thirty });
  eq(await w.count('poll_options where poll_id = $1', [poll]), 30);
  await rejects(w.more(w.bo, poll, { fresh: ['One more'] }), /30 options at most/, 'a 31st, added later');
  await rejects(w.more(w.bo, poll, { borrowed: [w.tapas] }), /30 options at most/, 'a 31st, borrowed');
  eq((await w.idea(w.tapas)).poll_id, null, 'the borrowed idea was let go again');
  await rejects(w.start(w.ann, { fresh: [...thirty, 'Place 31'] }), /30 options at most/, '31 from the start');
});

await check('an option keeps its link, note and picture, and a picture only with a web link', async () => {
  const w = await world();
  const poll = await w.start(w.ann, {
    fresh: [
      { title: '  Loft   by the sea ', link: 'https://example.com/loft', note: ' Two rooms ', image_url: 'https://example.com/loft.jpg' },
      { title: 'No link', image_url: 'https://example.com/a.jpg' },
      { title: 'Plain picture address', link: 'https://example.com/b', image_url: 'http://example.com/b.jpg' },
    ],
  });
  const kept = await rows(w.db, `select title, link, note, image_url from ideas where poll_id = $1 order by title`, [poll]);
  eq(kept, [
    { title: 'Loft by the sea', link: 'https://example.com/loft', note: 'Two rooms', image_url: 'https://example.com/loft.jpg' },
    { title: 'No link', link: null, note: null, image_url: null },
    { title: 'Plain picture address', link: 'https://example.com/b', note: null, image_url: null },
  ]);
});

await check('what cannot be borrowed: an idea in another poll, one that is done, one with a date, one the group is finding a day for', async () => {
  const w = await world();
  const first = await w.start(w.ann, { borrowed: [w.tapas] });
  await rejects(w.start(w.bo, { borrowed: [w.tapas] }), /Tapas tour is in another poll/, 'in another poll');
  const dated = await w.addIdea(w.ann, w.barcelona, 'Beach day', { day: '2030-06-01' });
  await rejects(w.start(w.bo, { borrowed: [dated] }), /Beach day has a date already/, 'has a date');
  const done = await w.addIdea(w.ann, w.barcelona, 'Old museum');
  await as(w.db, w.ann, () => w.db.query(`update ideas set done_at = now() where id = $1`, [done]));
  await rejects(w.start(w.bo, { borrowed: [done] }), /Old museum is already done/, 'done');
  const ticked = await w.addIdea(w.ann, w.barcelona, 'Pack bags');
  await as(w.db, w.ann, () => w.db.query(`update ideas set checked_at = now() where id = $1`, [ticked]));
  await rejects(w.start(w.bo, { borrowed: [ticked] }), /Pack bags is already done/, 'ticked off');
  await w.db.query(`insert into date_asks (idea_id, group_id, asked_by) values ($1, $2, $3)`, [w.sagrada, w.group, w.ann]);
  await rejects(w.start(w.bo, { borrowed: [w.sagrada] }), /Your group is finding a day for Sagrada Familia/, 'finding a day');
  await rejects(w.more(w.bo, first, { borrowed: [w.sagrada] }), /finding a day/, 'the same when adding to a poll');
  eq(await w.more(w.bo, first, { borrowed: [w.tapas] }), 0, 'an idea that is already an option here is not added twice');
  eq(await w.count('polls'), 1);
});

await check('the app cannot write a poll, an option or a vote directly, nor hold an idea or mark it as a pick', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft);
  const q = (user, text, params) => as(w.db, user, () => w.db.query(text, params));
  await rejects(q(w.bo, `insert into polls (group_id, question) values ($1, 'Mine')`, [w.group]), /row-level security/, 'a poll');
  await rejects(q(w.bo, `insert into poll_options (poll_id, idea_id, group_id, made) values ($1, $2, $3, false)`, [s.poll, w.sagrada, w.group]), /row-level security/, 'an option');
  await rejects(q(w.cy, `insert into poll_votes (poll_id, user_id, group_id) values ($1, $2, $3)`, [s.poll, w.cy, w.group]), /row-level security/, 'a vote');
  await rejects(q(w.bo, `insert into poll_picks (poll_id, user_id, idea_id, place, group_id) values ($1, $2, $3, 2, $4)`, [s.poll, w.bo, s['Garden flat'], w.group]), /row-level security/, 'a pick');
  await q(w.bo, `update polls set question = 'Changed', closed_at = now() where id = $1`, [s.poll]);
  await q(w.bo, `update poll_picks set idea_id = $2 where poll_id = $1`, [s.poll, s['Garden flat']]);
  await q(w.bo, `delete from poll_picks where poll_id = $1`, [s.poll]);
  await q(w.bo, `delete from poll_votes where poll_id = $1`, [s.poll]);
  await q(w.bo, `delete from poll_options where poll_id = $1`, [s.poll]);
  await q(w.bo, `delete from polls where id = $1`, [s.poll]);
  eq((await w.poll(s.poll)).question, 'Where do we stay?', 'nothing changed');
  eq((await w.poll(s.poll)).closed, false);
  eq(await w.picks(s.poll), ['Bo 1 Loft']);
  eq(await w.count('poll_options where poll_id = $1', [s.poll]), 4);
  await w.nudge(w.ann, s.poll);
  eq(await w.count('poll_nudges'), 1);
  eq(await as(w.db, w.cy, () => rows(w.db, `select * from poll_nudges`)), [], 'who was nudged, and when, is not for the app to read');

  await rejects(q(w.bo, `update ideas set poll_id = null where id = $1`, [s.Loft]), /cannot be changed directly/, 'letting a held idea go');
  await rejects(q(w.bo, `update ideas set poll_id = $2 where id = $1`, [w.sagrada, s.poll]), /cannot be changed directly/, 'holding an idea');
  await rejects(q(w.bo, `update ideas set group_pick_at = now() where id = $1`, [w.sagrada]), /cannot be changed directly/, 'marking a pick');
  await rejects(q(w.bo, `insert into ideas (group_id, list_id, title, added_by, poll_id) values ($1, $2, 'Sneaky', $3, $4)`, [w.group, w.barcelona, w.bo, s.poll]), /cannot be changed directly/, 'a new held idea');
  await rejects(q(w.bo, `insert into ideas (group_id, list_id, title, added_by, group_pick_at) values ($1, $2, 'Sneaky', $3, now())`, [w.group, w.barcelona, w.bo]), /cannot be changed directly/, 'a new pick');
  // Everything else about a held idea can still be changed, as on any idea.
  await q(w.bo, `update ideas set title = 'Loft with a view', note = 'Top floor' where id = $1`, [s.Loft]);
  eq((await one(w.db, `select title from ideas where id = $1`, [s.Loft])).title, 'Loft with a view');
  for (const fn of ['poll_standing(uuid)', 'poll_for_member(uuid)', 'poll_tell(uuid, uuid[], text)', 'poll_take_options(uuid, jsonb, uuid[])']) {
    const { allowed } = await one(w.db, `select has_function_privilege('authenticated', 'public.' || $1, 'execute') as allowed`, [fn]);
    eq(allowed, false, `${fn} is not for the app`);
  }
});

await check('an idea a poll holds cannot be given a date or marked as done', async () => {
  const w = await world();
  const s = await w.stay();
  const q = (text, params) => as(w.db, w.bo, () => w.db.query(text, params));
  await rejects(q(`update ideas set planned_for = '2030-06-01' where id = $1`, [s.Loft]), /option in a poll. It can have a date once it is on a list/, 'a date on a made option');
  await rejects(q(`update ideas set planned_for = '2030-06-01' where id = $1`, [w.tapas]), /option in a poll. It can have a date once it is on a list/, 'a date on a borrowed idea');
  await rejects(q(`update ideas set done_at = now() where id = $1`, [w.tapas]), /option in a poll. It can be marked as done once it is on a list/, 'done');
  await rejects(q(`update ideas set checked_at = now() where id = $1`, [w.tapas]), /option in a poll. It can be marked as done once it is on a list/, 'ticked off');
  eq(await one(w.db, `select planned_for, done_at, checked_at from ideas where id = $1`, [w.tapas]), { planned_for: null, done_at: null, checked_at: null });
  // Once the poll lets it go, it is an ordinary idea again.
  await w.drop(w.ann, s.poll, w.tapas);
  await q(`update ideas set planned_for = '2030-06-01' where id = $1`, [w.tapas]);
});

await check('people outside the group see nothing of a poll and can do nothing to it', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft);
  eq(await w.sees(w.zed, s.poll), { polls: 0, options: 0, votes: 0, picks: 0 });
  eq(await as(w.db, w.zed, async () => (await one(w.db, `select sees_poll_picks($1) as sees`, [s.poll])).sees), false);
  await rejects(w.vote(w.zed, s.poll, s.Loft), NOT_YOURS, 'voting');
  await rejects(w.unvote(w.zed, s.poll), NOT_YOURS, 'taking a vote back');
  await rejects(w.more(w.zed, s.poll, { fresh: ['Mine'] }), NOT_YOURS, 'adding an option');
  await rejects(w.drop(w.zed, s.poll, s.Loft), NOT_YOURS, 'removing an option');
  await rejects(as(w.db, w.zed, () => w.db.query(`select rename_poll($1, 'Mine')`, [s.poll])), NOT_YOURS, 'changing the question');
  await rejects(w.close(w.zed, s.poll), NOT_YOURS, 'closing');
  await rejects(w.reopen(w.zed, s.poll), NOT_YOURS, 'opening again');
  await rejects(w.remove(w.zed, s.poll), NOT_YOURS, 'deleting');
  await rejects(w.nudge(w.zed, s.poll), NOT_YOURS, 'nudging');
  await rejects(w.release(w.zed, s.Loft, w.things), /That idea is not in one of your groups/, 'putting an option on a list');
  await rejects(w.close(w.ann, NOBODY), NOT_YOURS, 'a poll that is not there reads the same');
  await rejects(w.close(null, s.poll), /Not signed in|permission denied/, 'signed out');
  eq(await w.picks(s.poll), ['Bo 1 Loft']);
});

console.log('\nPolls: changing an open one');

await check('anyone in the group adds options to an open poll, and it stays quiet', async () => {
  const w = await world();
  const s = await w.stay();
  eq(await w.more(w.cy, s.poll, { fresh: ['Hostel'], borrowed: [w.alcazar] }), 2);
  const o = await w.options(s.poll);
  eq(Object.keys(o).sort(), ['Garden flat', 'Hostel', 'Loft', 'Old town room', 'Royal Alcazar', 'Tapas tour']);
  eq(await w.idea(o.Hostel), { list: 'Barcelona', poll_id: s.poll, pick: false });
  eq((await one(w.db, `select added_by from poll_options where idea_id = $1`, [o.Hostel])).added_by, w.cy);
  eq(await w.sent(), [], 'nobody is told');
});

await check('removing an option: one made for the poll is deleted, a borrowed one goes back to its list', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft, w.tapas);
  await w.vote(w.cy, s.poll, w.tapas);
  eq(await w.drop(w.ann, s.poll, w.tapas), 2, 'two people had picked it');
  eq(await w.idea(w.tapas), { list: 'Barcelona', poll_id: null, pick: false }, 'the borrowed idea is on its list again');
  eq(await w.picks(s.poll), ['Bo 1 Loft'], 'the picks of it went');
  eq(await w.voters(s.poll), ['Bo'], 'and Cy, who had picked nothing else, has not voted any more');
  eq(await w.drop(w.cy, s.poll, s.Loft), 1);
  eq(await w.idea(s.Loft), null, 'an option made for the poll is deleted');
  eq(await w.voters(s.poll), []);
  eq(await w.drop(w.cy, s.poll, s['Garden flat']), 0, 'nobody had picked that one');
  await rejects(w.drop(w.ann, s.poll, w.sagrada), /That is not an option in this poll/, 'not an option');
  eq(await w.count('poll_options where poll_id = $1', [s.poll]), 1, 'a poll can be left with one option');
  eq(await w.sent(), [], 'nobody is told');
});

await check('when a first choice is removed, the second choice becomes the first', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft, s['Garden flat']);
  await w.vote(w.cy, s.poll, s['Garden flat'], s.Loft);
  await w.drop(w.ann, s.poll, s.Loft);
  eq(await w.picks(s.poll), ['Bo 1 Garden flat', 'Cy 1 Garden flat']);
  eq(await w.voters(s.poll), ['Bo', 'Cy']);
});

await check('deleting an idea that is an option takes it out of the poll, with the picks of it', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, w.tapas, s.Loft);
  await w.vote(w.cy, s.poll, w.tapas);
  await as(w.db, w.bo, () => w.db.query(`delete from ideas where id = $1`, [w.tapas]));
  eq(Object.keys(await w.options(s.poll)).sort(), ['Garden flat', 'Loft', 'Old town room']);
  eq(await w.picks(s.poll), ['Bo 1 Loft']);
  eq(await w.voters(s.poll), ['Bo']);
});

await check('anyone in the group changes the question of an open poll', async () => {
  const w = await world();
  const s = await w.stay();
  const rename = (user, words) => as(w.db, user, () => w.db.query(`select rename_poll($1, $2)`, [s.poll, words]));
  await rename(w.cy, '  Which   place? ');
  eq((await w.poll(s.poll)).question, 'Which place?');
  await rejects(rename(w.cy, ' '), /A poll needs a question/, 'empty');
  await rejects(rename(w.cy, 'x'.repeat(81)), /80 characters at most/, 'long');
  await w.close(w.ann, s.poll);
  await rejects(rename(w.cy, 'Too late'), /That poll is closed/, 'closed');
  eq((await w.poll(s.poll)).question, 'Which place?');
});

console.log('\nPolls: voting');

await check('a person saves a first choice, and a second where the poll asks for two', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft);
  eq(await w.picks(s.poll), ['Bo 1 Loft'], 'a second choice is not required');
  await w.db.query(`update poll_votes set voted_at = '2026-01-01T00:00:00Z' where poll_id = $1`, [s.poll]);
  await w.vote(w.bo, s.poll, s['Garden flat'], s.Loft);
  eq(await w.picks(s.poll), ['Bo 1 Garden flat', 'Bo 2 Loft'], 'a new vote takes the place of the old one');
  eq((await one(w.db, `select voted_at::date::text as day from poll_votes where poll_id = $1`, [s.poll])).day, '2026-01-01', 'when they first voted stands');
  await w.vote(w.bo, s.poll, w.tapas);
  eq(await w.picks(s.poll), ['Bo 1 Tapas tour'], 'a borrowed idea is an option like any other');
  await w.vote(w.cy, s.poll, s.Loft, w.tapas);
  eq(await w.voters(s.poll), ['Bo', 'Cy']);
  eq(await w.sent(), [], 'voting is quiet');
});

await check('what cannot be saved as a vote', async () => {
  const w = await world();
  const s = await w.stay();
  const one_ = await w.start(w.bo, { question: 'Which day?', picks: 1, fresh: ['Friday', 'Saturday'] });
  const days = await w.options(one_);
  await rejects(w.vote(w.bo, s.poll, null), /Choose an option first/, 'nothing');
  await rejects(w.vote(w.bo, s.poll, null, s.Loft), /Choose an option first/, 'a second with no first');
  await rejects(w.vote(w.bo, s.poll, s.Loft, s.Loft), /second choice has to be a different option/, 'the same twice');
  await rejects(w.vote(w.bo, s.poll, w.sagrada), /That is not an option in this poll/, 'not an option');
  await rejects(w.vote(w.bo, s.poll, s.Loft, days.Friday), /That is not an option in this poll/, 'an option of another poll');
  await rejects(w.vote(w.bo, one_, days.Friday, days.Saturday), /This poll asks for one choice/, 'two where one is asked');
  eq(await w.voters(s.poll), []);
  eq(await w.voters(one_), []);
  await w.vote(w.bo, one_, days.Friday);
  await w.close(w.ann, one_);
  await rejects(w.vote(w.cy, one_, days.Saturday), /That poll is closed/, 'a closed poll');
  await rejects(w.unvote(w.bo, one_), /That poll is closed/, 'taking a vote back from a closed poll');
  eq(await w.picks(one_), ['Bo 1 Friday']);
});

await check('before voting, a person sees who has voted but not what anyone chose', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft, s['Garden flat']);
  eq(await w.sees(w.cy, s.poll), { polls: 1, options: 4, votes: 1, picks: 0 }, 'Cy has not voted');
  eq(await w.sees(w.ann, s.poll), { polls: 1, options: 4, votes: 1, picks: 0 }, 'nor has Ann, who started it');
  eq(await w.sees(w.bo, s.poll), { polls: 1, options: 4, votes: 1, picks: 2 }, 'Bo has');
  await w.vote(w.cy, s.poll, w.tapas);
  eq(await w.sees(w.cy, s.poll), { polls: 1, options: 4, votes: 2, picks: 3 }, 'Cy has now, and sees everyone\'s');
  await w.unvote(w.cy, s.poll);
  eq(await w.sees(w.cy, s.poll), { polls: 1, options: 4, votes: 1, picks: 0 }, 'and not after taking the vote back');
  eq(await w.picks(s.poll), ['Bo 1 Loft', 'Bo 2 Garden flat'], 'which took Cy\'s picks with it');
  await w.close(w.ann, s.poll);
  eq(await w.sees(w.cy, s.poll), { polls: 1, options: 4, votes: 1, picks: 2 }, 'once it is closed, everyone in the group sees');
  eq(await w.sees(w.zed, s.poll), { polls: 0, options: 0, votes: 0, picks: 0 }, 'and a stranger still sees nothing');
});

console.log('\nPolls: the scores, against the cases the app is checked with too');

for (const c of CASES) {
  await check(c.name, async () => {
    const w = await world();
    const voters = [w.ann, w.bo, w.cy];
    for (const name of ['Di', 'Ed']) {
      const user = await newUser(w.db, name);
      await as(w.db, user, () => w.db.query(`select join_group($1)`, [w.code]));
      voters.push(user);
    }
    const poll = await w.start(w.ann, { picks: c.picks, fresh: c.options });
    const o = await w.options(poll);
    for (const [at, chosen] of c.votes.entries()) await w.vote(voters[at], poll, o[chosen[0]], chosen[1] ? o[chosen[1]] : null);

    const got = await rows(w.db, `select i.title, s.score, s.firsts, s.place from poll_standing($1) s join ideas i on i.id = s.idea_id`, [poll]);
    got.sort((a, b) => a.place - b.place || c.options.indexOf(a.title) - c.options.indexOf(b.title));
    eq(got.map((r) => [r.title, r.score, r.firsts, r.place]), c.standing, 'how it stands');

    const behind = c.options.find((name) => !c.leaders.includes(name));
    if (c.leaders.length === 0) {
      await rejects(w.close(w.bo, poll, o[c.options[0]]), /Nobody has voted, so there is no winner to choose/, 'choosing a winner with no votes');
      eq(await w.close(w.bo, poll), null, 'closes with no winner');
    } else if (c.leaders.length === 1) {
      if (behind) await rejects(w.close(w.bo, poll, o[behind]), /not ahead any more/, 'closing for an option that is behind');
      eq(await w.close(w.bo, poll), o[c.leaders[0]], 'the one ahead wins');
    } else {
      await rejects(w.close(w.bo, poll), /It is a tie. Choose which one wins/, 'a tie needs a choice');
      if (behind) await rejects(w.close(w.bo, poll, o[behind]), /not ahead any more/, 'choosing one that is not tied at the top');
      const chosen = c.leaders[c.leaders.length - 1];
      eq(await w.close(w.bo, poll, o[chosen]), o[chosen], 'the chosen one of the tied wins');
    }
  });
}

console.log('\nPolls: closing one');

await check('the winner goes on the list as the group\'s pick, borrowed ideas go back, and the rest stay with the poll', async () => {
  const w = await world();
  const s = await w.stay({ list: w.seville });
  eq((await w.idea(s.Loft)).list, 'Seville', 'while it is held, a made option is kept on the poll\'s list');
  await w.vote(w.ann, s.poll, s.Loft, w.tapas);
  await w.vote(w.bo, s.poll, s.Loft);
  await w.vote(w.cy, s.poll, w.tapas, s.Loft);
  eq(await w.close(w.cy, s.poll), s.Loft);
  eq(await w.poll(s.poll), { question: 'Where do we stay?', picks: 2, list_id: w.seville, started_by: w.ann, closed: true, closed_by: w.cy, winner_idea: s.Loft, winner_title: 'Loft' });
  eq(await w.idea(s.Loft), { list: 'Seville', poll_id: null, pick: true }, 'the winner');
  eq(await w.idea(w.tapas), { list: 'Barcelona', poll_id: null, pick: false }, 'a borrowed idea that lost');
  eq(await w.idea(s['Garden flat']), { list: 'Seville', poll_id: s.poll, pick: false }, 'a made option that lost stays with the poll');
  eq(await w.idea(s['Old town room']), { list: 'Seville', poll_id: s.poll, pick: false });
  eq(await w.picks(s.poll), ['Ann 1 Loft', 'Ann 2 Tapas tour', 'Bo 1 Loft', 'Cy 1 Tapas tour', 'Cy 2 Loft'], 'the votes are kept as they stood');
  await rejects(w.close(w.ann, s.poll), /That poll is already closed/, 'closing twice');
  await rejects(w.more(w.ann, s.poll, { fresh: ['Late'] }), /That poll is closed/, 'adding an option afterwards');
  await rejects(w.drop(w.ann, s.poll, s['Garden flat']), /That poll is closed/, 'removing an option afterwards');
  // The winner is an ordinary idea from here on.
  await as(w.db, w.bo, () => w.db.query(`update ideas set planned_for = '2030-06-01' where id = $1`, [s.Loft]));
});

await check('a borrowed idea that wins stays on its own list, with the mark', async () => {
  const w = await world();
  const s = await w.stay({ list: w.seville });
  await w.vote(w.bo, s.poll, w.tapas);
  eq(await w.close(w.ann, s.poll), w.tapas);
  eq(await w.idea(w.tapas), { list: 'Barcelona', poll_id: null, pick: true });
  eq((await w.poll(s.poll)).winner_title, 'Tapas tour');
  eq(await w.idea(s.Loft), { list: 'Seville', poll_id: s.poll, pick: false });
});

await check('a poll nobody voted in closes with no winner', async () => {
  const w = await world();
  const s = await w.stay();
  eq(await w.close(w.bo, s.poll), null);
  eq(await w.poll(s.poll), { question: 'Where do we stay?', picks: 2, list_id: w.barcelona, started_by: w.ann, closed: true, closed_by: w.bo, winner_idea: null, winner_title: null });
  eq(await w.idea(w.tapas), { list: 'Barcelona', poll_id: null, pick: false }, 'the borrowed idea goes back');
  eq(await w.idea(s.Loft), { list: 'Barcelona', poll_id: s.poll, pick: false }, 'the made ones stay with the poll');
  eq(await w.sent(), [], 'and nobody is told');
});

await check('a vote that changes while someone is closing: the database decides from the votes as they stand', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft);
  // Ann's screen shows Loft ahead. Before she confirms, Cy and Bo move to the garden flat.
  await w.vote(w.cy, s.poll, s['Garden flat']);
  await w.vote(w.bo, s.poll, s['Garden flat']);
  await rejects(w.close(w.ann, s.poll, s.Loft), /That option is not ahead any more/, 'the option her screen showed');
  eq((await w.poll(s.poll)).closed, false, 'it stays open');
  eq(await w.close(w.ann, s.poll, s['Garden flat']), s['Garden flat']);
});

await check('a poll whose list was removed still closes, but takes no new options', async () => {
  const w = await world();
  // A poll of borrowed ideas only, whose winner would go on an empty list that is then removed.
  const empty = (await one(w.db, `insert into lists (group_id, name) values ($1, 'Maybe') returning id`, [w.group])).id;
  const poll = await w.start(w.ann, { list: empty, fresh: [], borrowed: [w.tapas, w.sagrada] });
  await w.db.query(`delete from lists where id = $1`, [empty]);
  eq((await w.poll(poll)).list_id, null);
  await rejects(w.more(w.bo, poll, { fresh: ['Loft'] }), /The list this poll's winner goes on has been removed/, 'a new option');
  eq(await w.more(w.bo, poll, { borrowed: [w.alcazar] }), 1, 'an idea from a list can still be added');
  await w.vote(w.bo, poll, w.alcazar);
  eq(await w.close(w.bo, poll), w.alcazar);
  eq(await w.idea(w.alcazar), { list: 'Seville', poll_id: null, pick: true });
});

console.log('\nPolls: undoing a close');

await check('for ten minutes, closing can be undone and everything goes back as it was', async () => {
  const w = await world();
  const s = await w.stay({ list: w.seville });
  await w.vote(w.ann, s.poll, s.Loft, w.tapas);
  await w.vote(w.bo, s.poll, s.Loft);
  await rejects(w.reopen(w.bo, s.poll), /That poll is still open/, 'an open poll');
  await w.close(w.cy, s.poll);
  await w.db.query(`update polls set closed_at = now() - interval '9 minutes' where id = $1`, [s.poll]);
  eq(await w.reopen(w.bo, s.poll), true);
  eq(await w.poll(s.poll), { question: 'Where do we stay?', picks: 2, list_id: w.seville, started_by: w.ann, closed: false, closed_by: null, winner_idea: null, winner_title: null });
  eq(await w.idea(s.Loft), { list: 'Seville', poll_id: s.poll, pick: false }, 'the winner is held again, with no mark');
  eq(await w.idea(w.tapas), { list: 'Barcelona', poll_id: s.poll, pick: false }, 'the borrowed idea is held again');
  eq(await w.idea(s['Garden flat']), { list: 'Seville', poll_id: s.poll, pick: false });
  eq(await w.picks(s.poll), ['Ann 1 Loft', 'Ann 2 Tapas tour', 'Bo 1 Loft'], 'every vote is as it stood');
  await w.vote(w.cy, s.poll, w.tapas);
  eq(await w.voters(s.poll), ['Ann', 'Bo', 'Cy'], 'and voting goes on');
});

await check('after ten minutes it stays closed', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft);
  await w.close(w.cy, s.poll);
  await w.db.query(`update polls set closed_at = now() - interval '10 minutes 1 second' where id = $1`, [s.poll]);
  eq(await w.reopen(w.bo, s.poll), false);
  eq((await w.poll(s.poll)).closed, true);
  eq(await w.idea(s.Loft), { list: 'Barcelona', poll_id: null, pick: true });
});

await check('it cannot be undone once an option has moved on', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft);
  await w.close(w.cy, s.poll);
  await as(w.db, w.bo, () => w.db.query(`update ideas set planned_for = '2030-06-01' where id = $1`, [s.Loft]));
  await rejects(w.reopen(w.bo, s.poll), /Loft has moved on since the poll was closed, so closing it cannot be undone/, 'the winner has a date');
  await as(w.db, w.bo, () => w.db.query(`update ideas set planned_for = null where id = $1`, [s.Loft]));
  const next = await w.start(w.bo, { question: 'Dinner?', fresh: ['Paella'], borrowed: [w.tapas] });
  await rejects(w.reopen(w.bo, s.poll), /Tapas tour has moved on/, 'a borrowed idea is in another poll');
  await w.remove(w.bo, next);
  await as(w.db, w.bo, () => w.db.query(`update ideas set done_at = now() where id = $1`, [w.tapas]));
  await rejects(w.reopen(w.bo, s.poll), /Tapas tour has moved on/, 'a borrowed idea is done');
  eq((await w.poll(s.poll)).closed, true);
  eq(await w.idea(s.Loft), { list: 'Barcelona', poll_id: null, pick: true });
});

await check('an idea that won an earlier poll keeps that mark when a later win is undone', async () => {
  const w = await world();
  const first = await w.start(w.ann, { question: 'Dinner?', fresh: ['Paella'], borrowed: [w.tapas] });
  await w.vote(w.bo, first, w.tapas);
  await w.close(w.ann, first);
  const second = await w.start(w.ann, { question: 'Dinner again?', fresh: ['Pizza'], borrowed: [w.tapas] });
  await w.vote(w.bo, second, w.tapas);
  await w.close(w.ann, second);
  eq(await w.reopen(w.cy, second), true);
  eq(await w.idea(w.tapas), { list: 'Barcelona', poll_id: second, pick: true });
});

console.log('\nPolls: deleting one, and putting what is left on a list');

await check('deleting an open poll and keeping its options: they become ordinary ideas on its list', async () => {
  const w = await world();
  const s = await w.stay({ list: w.seville });
  await w.vote(w.bo, s.poll, s.Loft, w.tapas);
  await w.remove(w.cy, s.poll, true);
  eq(await w.count('polls'), 0);
  eq(await w.count('poll_options') + (await w.count('poll_votes')) + (await w.count('poll_picks')), 0, 'its options and votes go with it');
  eq(await w.idea(s.Loft), { list: 'Seville', poll_id: null, pick: false });
  eq(await w.idea(s['Garden flat']), { list: 'Seville', poll_id: null, pick: false });
  eq(await w.idea(w.tapas), { list: 'Barcelona', poll_id: null, pick: false });
  eq(await w.sent(), [], 'nobody is told');
});

await check('deleting an open poll with its options: the ones made for it go, borrowed ideas stay', async () => {
  const w = await world();
  const s = await w.stay();
  await as(w.db, w.bo, () => w.db.query(`insert into comments (idea_id, group_id, user_id, body) values ($1, $2, $3, 'Looks good')`, [s.Loft, w.group, w.bo]));
  await w.remove(w.cy, s.poll, false);
  eq(await w.count('polls'), 0);
  eq(await w.idea(s.Loft), null);
  eq(await w.idea(s['Garden flat']), null);
  eq(await w.count('comments'), 0, 'their comments go with them');
  eq(await w.idea(w.tapas), { list: 'Barcelona', poll_id: null, pick: false });
  eq(await w.idea(w.sagrada), { list: 'Barcelona', poll_id: null, pick: false });
});

await check('deleting a closed poll never touches its winner', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft);
  await w.close(w.ann, s.poll);
  await w.remove(w.cy, s.poll, false);
  eq(await w.idea(s.Loft), { list: 'Barcelona', poll_id: null, pick: true }, 'the winner stays, with its mark');
  eq(await w.idea(s['Garden flat']), null, 'the ones the poll still held are deleted');
  eq(await w.idea(w.tapas), { list: 'Barcelona', poll_id: null, pick: false });
});

await check('an option a closed poll still holds can be put on a list', async () => {
  const w = await world();
  const s = await w.stay();
  await rejects(w.release(w.bo, s['Garden flat'], w.seville), /That poll is still open/, 'while the poll is open');
  await w.vote(w.bo, s.poll, s.Loft);
  await w.close(w.ann, s.poll);
  await rejects(w.release(w.bo, s['Garden flat'], w.things), /That list is not in this group/, 'a list from another group');
  await rejects(w.release(w.bo, s['Garden flat'], null), /That list is not in this group/, 'no list');
  await rejects(w.release(w.bo, s.Loft, w.seville), /That idea is already on a list/, 'the winner');
  await rejects(w.release(w.bo, NOBODY, w.seville), /That idea is not in one of your groups/, 'no such idea');
  await rejects(w.release(null, s['Garden flat'], w.seville), /Not signed in|permission denied/, 'signed out');
  await w.release(w.bo, s['Garden flat'], w.seville);
  eq(await w.idea(s['Garden flat']), { list: 'Seville', poll_id: null, pick: false });
  eq(Object.keys(await w.options(s.poll)).sort(), ['Garden flat', 'Loft', 'Old town room', 'Tapas tour'], 'the closed poll still shows what was in it');
  eq(await w.idea(s['Old town room']), { list: 'Barcelona', poll_id: s.poll, pick: false });
});

console.log('\nPolls: notifications');

await check('starting a poll tells everyone else, and tapping it opens the poll', async () => {
  const w = await world();
  const poll = await w.start(w.ann, { question: 'Where do we stay?' });
  const pushes = await w.sent();
  eq(w.to(pushes), ['bo', 'cy']);
  eq(pushes[0].title, 'Spain trip');
  eq(pushes[0].body, 'Ann started a poll: Where do we stay?');
  eq(pushes[0].data.url, `/group/${w.group}`);
  eq(pushes[0].data.page, `poll:${poll}`);
  eq(Object.keys(pushes[0].data).sort(), ['page', 'url'], 'it carries no idea, so an older copy of the app opens the group');
});

await check('closing a poll with a winner tells everyone else what won', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.ann, s.poll, s.Loft);
  await w.close(w.bo, s.poll);
  const pushes = await w.sent();
  eq(w.to(pushes), ['ann', 'cy']);
  eq(pushes[0].title, 'Spain trip');
  eq(pushes[0].body, 'The group picked Loft.');
  eq(pushes[0].data.page, `poll:${s.poll}`);
  await w.reopen(w.bo, s.poll);
  eq(await w.sent(), [], 'undoing is quiet');
});

await check('a nudge goes to whoever has not voted, once in 24 hours whoever taps', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.ann, s.poll, s.Loft);
  eq(await w.nudge(w.ann, s.poll), [w.bo, w.cy].sort());
  const pushes = await w.sent();
  eq(w.to(pushes), ['bo', 'cy']);
  eq(pushes[0].body, 'Your group is waiting on your vote: Where do we stay?');
  eq(pushes[0].data.page, `poll:${s.poll}`);
  eq(await w.nudge(w.ann, s.poll), [], 'again straight away');
  eq(await w.nudge(w.bo, s.poll), [], 'by someone else: Cy was nudged already, and Ann has voted');
  eq(await w.sent(), []);
  await w.db.query(`update poll_nudges set sent_at = now() - interval '25 hours' where user_id = $1`, [w.cy]);
  eq(await w.nudge(w.ann, s.poll), [w.cy], 'a day later');
  eq(w.to(await w.sent()), ['cy']);
  await w.vote(w.cy, s.poll, s.Loft);
  await w.db.query(`update poll_nudges set sent_at = now() - interval '25 hours'`);
  eq(await w.nudge(w.ann, s.poll), [w.bo], 'someone who has voted is not nudged');
  await w.sent();
  await w.db.query(`update poll_nudges set sent_at = now() - interval '25 hours'`);
  eq(await w.nudge(w.bo, s.poll), [], 'nobody nudges themselves');
  await w.close(w.ann, s.poll);
  await w.sent();
  eq(await w.nudge(w.ann, s.poll), [], 'a closed poll');
  eq(await w.sent(), []);
});

await check('with nudges switched off, a person hears nothing about polls', async () => {
  const w = await world();
  await as(w.db, w.cy, () => w.db.query(`select set_notification_settings(true, true, p_nudges => false)`));
  const poll = await w.start(w.ann);
  eq(w.to(await w.sent()), ['bo'], 'starting');
  const o = await w.options(poll);
  eq(await w.nudge(w.ann, poll), [w.bo, w.cy].sort(), 'the answer does not give away who has them off');
  eq(w.to(await w.sent()), ['bo'], 'nudging');
  await w.vote(w.bo, poll, o.Loft);
  await w.close(w.ann, poll);
  eq(w.to(await w.sent()), ['bo'], 'closing');
});

await check('someone who muted the list the winner goes on, or the group, hears nothing, and still counts as a voter', async () => {
  const w = await world();
  await as(w.db, w.cy, () => w.db.query(`select set_list_muted($1, true)`, [w.barcelona]));
  await as(w.db, w.bo, () => w.db.query(`select set_group_muted($1, true)`, [w.group]));
  const s = await w.stay();
  const onSeville = await w.start(w.ann, { question: 'Which tour?', list: w.seville, fresh: ['Boat', 'Bike'] });
  eq(w.to(await w.sent()), ['cy'], 'a poll for a list Cy has not muted reaches Cy, and never Bo');
  eq(await w.nudge(w.ann, s.poll), [w.bo, w.cy].sort());
  eq(await w.sent(), [], 'nudging about the muted list');
  await w.vote(w.cy, s.poll, s.Loft);
  eq(await w.voters(s.poll), ['Cy'], 'Cy can vote all the same');
  await w.close(w.ann, s.poll);
  eq(await w.sent(), [], 'closing');
  eq((await w.poll(onSeville)).closed, false);
});

await check('someone who blocked the person hears nothing from them about a poll', async () => {
  const w = await world();
  await as(w.db, w.cy, () => w.db.query(`select set_blocked($1, true)`, [w.ann]));
  const poll = await w.start(w.ann);
  eq(w.to(await w.sent()), ['bo'], 'Ann starting');
  eq(await w.nudge(w.ann, poll), [w.bo, w.cy].sort());
  eq(w.to(await w.sent()), ['bo'], 'Ann nudging');
  const o = await w.options(poll);
  await w.vote(w.ann, poll, o.Loft);
  await w.close(w.bo, poll);
  eq(w.to(await w.sent()), ['ann', 'cy'], 'Bo closing reaches Cy');
});

await check('a notification that cannot be sent does not undo the poll', async () => {
  const w = await world();
  await w.db.query(`select set_config('test.net_broken', 'on', false)`);
  const poll = await w.start(w.ann);
  eq((await w.poll(poll)).closed, false);
  eq(await w.nudge(w.ann, poll), [w.bo, w.cy].sort());
  const o = await w.options(poll);
  await w.vote(w.bo, poll, o.Loft);
  eq(await w.close(w.bo, poll), o.Loft);
});

await check('a vote reaches the screens of whoever has the group open', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft);
  eq(await w.told(), [`group:${w.group}`], 'a vote');
  await w.close(w.ann, s.poll);
  eq(await w.told(), [`group:${w.group}`], 'closing');
  const watched = await rows(w.db, `select tgrelid::regclass::text as on_table from pg_trigger where tgname = 'tell_group' and tgrelid::regclass::text like 'poll%' order by 1`);
  eq(watched.map((t) => t.on_table), ['poll_options', 'poll_picks', 'poll_votes', 'polls']);
});

console.log('\nPolls: people who go');

await check('someone who leaves the group takes their vote with them, and the polls they started stay', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.ann, s.poll, s.Loft, w.tapas);
  await w.vote(w.bo, s.poll, w.tapas);
  await w.nudge(w.bo, s.poll);
  await as(w.db, w.ann, () => w.db.query(`select leave_group($1)`, [w.group]));
  eq(await w.picks(s.poll), ['Bo 1 Tapas tour']);
  eq(await w.voters(s.poll), ['Bo']);
  eq((await w.poll(s.poll)).started_by, w.ann, 'the poll she started is still there');
  eq(await w.count('poll_nudges where user_id = $1', [w.ann]), 0);
  eq(await w.close(w.cy, s.poll), w.tapas, 'and the standings are without her');
});

await check('someone taken out of the group loses their vote too', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft);
  await as(w.db, w.ann, () => w.db.query(`select remove_member($1, $2)`, [w.group, w.bo]));
  eq(await w.voters(s.poll), []);
  eq(await w.picks(s.poll), []);
});

await check('deleting an account removes its votes, and leaves its polls with no name on them', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.ann, s.poll, s.Loft);
  await w.vote(w.bo, s.poll, s['Garden flat'], s.Loft);
  await as(w.db, w.ann, () => w.db.query(`select delete_account()`));
  eq(await w.picks(s.poll), ['Bo 1 Garden flat', 'Bo 2 Loft']);
  eq(await w.voters(s.poll), ['Bo']);
  eq((await w.poll(s.poll)).started_by, null);
  eq(await w.count('poll_options where poll_id = $1 and added_by is null', [s.poll]), 4);
  eq(await w.close(w.cy, s.poll), s['Garden flat']);
});

await check('deleting a group removes its polls', async () => {
  const w = await world();
  const s = await w.stay();
  await w.vote(w.bo, s.poll, s.Loft);
  await w.db.query(`delete from groups where id = $1`, [w.group]);
  eq(await w.count('polls') + (await w.count('poll_options')) + (await w.count('poll_votes')) + (await w.count('poll_picks')), 0);
});

const signIn = async (w, guest, account) => {
  const pass = await as(w.db, guest, async () => (await one(w.db, `select start_transfer() as pass`)).pass, GUEST);
  return as(w.db, account, async () => (await one(w.db, `select claim_transfer($1) as moved`, [pass])).moved);
};

await check('a guest who signs in to an account keeps their polls and their vote', async () => {
  const w = await world();
  const guest = await newUser(w.db, 'Dee (guest)');
  const dee = await newUser(w.db, 'Dee');
  await as(w.db, guest, () => w.db.query(`select join_group($1)`, [w.code]), GUEST);
  const poll = await w.start(guest, { borrowed: [w.tapas] }, GUEST);
  const o = await w.options(poll);
  await w.vote(guest, poll, o.Loft, w.tapas, GUEST);
  await w.vote(w.bo, poll, w.tapas);
  eq(await signIn(w, guest, dee), 1, 'groups moved');
  eq(await w.picks(poll), ['Bo 1 Tapas tour', 'Dee 1 Loft', 'Dee 2 Tapas tour']);
  eq((await w.poll(poll)).started_by, dee);
  eq(await w.count('poll_options where poll_id = $1 and added_by = $2', [poll, dee]), 4);
  eq(await w.count('poll_votes where user_id = $1', [guest]), 0, 'nothing is left of the guest');
  eq(await w.sees(dee, poll), { polls: 1, options: 4, votes: 2, picks: 3 }, 'and the account sees the picks, having voted');
});

await check('where the account has already voted in a poll, its own vote stands', async () => {
  const w = await world();
  const s = await w.stay();
  const guest = await newUser(w.db, 'Ann (new phone)');
  await as(w.db, guest, () => w.db.query(`select join_group($1)`, [w.code]), GUEST);
  await w.vote(guest, s.poll, s['Garden flat'], null, GUEST);
  await w.vote(w.ann, s.poll, s.Loft, w.tapas);
  const other = await w.start(w.bo, { question: 'Dinner?', picks: 1, fresh: ['Paella', 'Pizza'] });
  const dinner = await w.options(other);
  await w.vote(guest, other, dinner.Pizza, null, GUEST);
  await signIn(w, guest, w.ann);
  eq(await w.picks(s.poll), ['Ann 1 Loft', 'Ann 2 Tapas tour'], 'her own vote');
  eq(await w.picks(other), ['Ann 1 Pizza'], 'and the guest\'s, where she had none');
});

console.log('\nPolls: reporting one');

await check('a poll\'s question can be reported by anyone in the group but whoever started it', async () => {
  const w = await world();
  const s = await w.stay();
  const report = (user, target, group = w.group) => as(w.db, user, async () => (await one(w.db, `select report('poll', $1, $2, 'hateful', 'Not kind') as taken`, [group, target])).taken);
  await rejects(report(w.ann, s.poll), /You cannot report your own poll/, 'her own');
  await rejects(report(w.zed, s.poll), /not in one of your groups/, 'a stranger');
  await rejects(report(w.zed, s.poll, w.elsewhere), /not in one of your groups/, 'a stranger, naming their own group');
  await rejects(report(w.bo, NOBODY), /not in one of your groups/, 'no such poll');
  eq(await report(w.bo, s.poll), true);
  eq(await report(w.bo, s.poll), false, 'twice');
  const kept = await one(w.db, `select kind, target, about, about_name, copy, idea_id, group_name from reports`);
  eq(kept, { kind: 'poll', target: s.poll, about: w.ann, about_name: 'Ann', copy: { question: 'Where do we stay?' }, idea_id: null, group_name: 'Spain trip' });
  const pushes = await w.sent();
  eq(w.to(pushes), ['olga']);
  eq(pushes[0].body, 'A poll was reported. Open the admin page to read it.');
  const list = () => as(w.db, w.olga, async () => (await rows(w.db, `select kind, there from admin_reports(true, 50, 0)`)));
  eq(await list(), [{ kind: 'poll', there: true }]);
  await w.remove(w.ann, s.poll);
  eq(await list(), [{ kind: 'poll', there: false }], 'the admin page says when the poll has gone');
  // The older kinds still work.
  eq(await as(w.db, w.cy, async () => (await one(w.db, `select report('idea', $1, $2, 'spam', null) as taken`, [w.group, w.sagrada])).taken), true);
});
