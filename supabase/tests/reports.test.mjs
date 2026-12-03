// Database tests for supabase/updates/030-reports.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, REPO, rejects, rows, test } from './harness.mjs';

const UPDATE = '030-reports.sql';
// Everything before it: a report copies an idea whichever updates have been run, and tells the
// admins through the notifications of update 001.
const BEFORE = fs.readdirSync(path.join(REPO, 'supabase/updates')).filter((file) => file.endsWith('.sql') && file < UPDATE).sort();
const SQL = fs.readFileSync(path.join(REPO, 'supabase/updates', UPDATE), 'utf8');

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

const NOT_YOURS = /not in one of your groups/;
const NOBODY = '00000000-0000-4000-8000-000000000000';

// Ann, Bo and Cy share "Friends", where Ann added "Picnic" and Bo commented on it. Zed has a
// group of his own. Olga runs SomeDaisy and is in neither.
async function world(updates = [...BEFORE, UPDATE]) {
  const db = await freshDb(updates);
  await db.exec(REALTIME);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const cy = await newUser(db, 'Cy');
  const zed = await newUser(db, 'Zed');
  const olga = await newUser(db, 'Olga');
  await db.query(`insert into admins (user_id) values ($1)`, [olga]);

  const makeGroup = (user, name) => as(db, user, async () => (await one(db, `select create_group($1, 'sky', array['Food']) as id`, [name])).id);
  const friends = await makeGroup(ann, 'Friends');
  const zeds = await makeGroup(zed, 'Zed only');
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [friends]);
  for (const user of [bo, cy]) await as(db, user, () => db.query(`select join_group($1)`, [code]));
  const listOf = async (group) => (await one(db, `select id from lists where group_id = $1`, [group])).id;
  const food = await listOf(friends);
  const zedsList = await listOf(zeds);

  const addIdea = (user, group, list, title, more = {}) =>
    as(db, user, async () =>
      (await one(db, `insert into ideas (group_id, list_id, title, note, link, added_by) values ($1, $2, $3, $4, $5, $6) returning id`, [group, list, title, more.note ?? null, more.link ?? null, user])).id);
  const addComment = (user, group, idea, body) =>
    as(db, user, async () => (await one(db, `insert into comments (idea_id, group_id, user_id, body) values ($1, $2, $3, $4) returning id`, [idea, group, user, body])).id);

  const picnic = await addIdea(ann, friends, food, 'Picnic', { note: 'Bring a blanket', link: 'https://example.com/park' });
  const bos = await addComment(bo, friends, picnic, 'A rude thing to say');
  const walk = await addIdea(zed, zeds, zedsList, 'Quiet walk');
  const zedsComment = await addComment(zed, zeds, walk, 'Just me');

  const report = (user, kind, target, { group = friends, reason = 'hateful', note = null, guest = false } = {}) =>
    as(db, user, async () => (await one(db, `select report($1, $2, $3, $4, $5) as taken`, [kind, group, target, reason, note])).taken, { guest });
  const kept = () => rows(db, `select * from reports order by created_at, id`);
  const list = (user, open = true, limit = 50, offset = 0, options = {}) => as(db, user, () => rows(db, `select * from admin_reports($1, $2, $3)`, [open, limit, offset]), options);
  // The notifications queued since the last look, and the signals sent to whoever has a page open.
  const pushed = async () => {
    const calls = await rows(db, `select body from net.calls order by id`);
    await db.exec(`delete from net.calls`);
    return calls.flatMap((c) => c.body);
  };
  const told = async () => {
    const sent = await rows(db, `select topic from realtime.sent order by id`);
    await db.exec(`delete from realtime.sent`);
    return sent.map((s) => s.topic);
  };
  await pushed();
  await told();
  return { db, ann, bo, cy, zed, olga, friends, zeds, food, picnic, bos, walk, zedsComment, addIdea, addComment, report, kept, list, pushed, told };
}

console.log('\nReporting: what a report keeps');

await test('an idea can be reported, and the report keeps who, where, why and a copy of it', async () => {
  const w = await world();
  eq(await w.report(w.bo, 'idea', w.picnic, { reason: 'spam', note: '  Not a real plan \n' }), true);
  const [r] = await w.kept();
  eq([r.kind, r.reason, r.note], ['idea', 'spam', 'Not a real plan']);
  eq([r.reporter, r.reporter_name], [w.bo, 'Bo']);
  eq([r.group_id, r.group_name], [w.friends, 'Friends']);
  eq([r.target, r.idea_id], [w.picnic, w.picnic]);
  eq([r.about, r.about_name], [w.ann, 'Ann'], 'about whoever added it');
  eq(r.copy, { link: 'https://example.com/park', note: 'Bring a blanket', title: 'Picnic' });
  eq([r.handled_at, r.handled_note], [null, null]);
  eq(r.created_at instanceof Date, true);
});

await test('an idea\'s picture and found photo are kept as their addresses', async () => {
  const w = await world();
  const picture = `${w.friends}/0f0e0d0c-0b0a-4908-8706-050403020100.jpg`;
  await w.db.query(`update ideas set picture = $2, photo = $3 where id = $1`, [
    w.picnic,
    picture,
    JSON.stringify({ url: 'https://images.unsplash.com/photo-1', credit: 'Photo by Pat on Unsplash', creditUrl: 'https://unsplash.com/@pat' }),
  ]);
  await w.report(w.bo, 'idea', w.picnic);
  const [{ copy }] = await w.kept();
  eq([copy.picture, copy.photo, copy.title], [picture, 'https://images.unsplash.com/photo-1', 'Picnic']);
});

await test('a comment can be reported, and the report keeps its words and the idea it is on', async () => {
  const w = await world();
  eq(await w.report(w.ann, 'comment', w.bos, { reason: 'hateful' }), true);
  const [r] = await w.kept();
  eq([r.kind, r.reason, r.note], ['comment', 'hateful', null]);
  eq([r.target, r.idea_id], [w.bos, w.picnic]);
  eq([r.reporter_name, r.about, r.about_name], ['Ann', w.bo, 'Bo']);
  eq(r.copy, { body: 'A rude thing to say', idea: 'Picnic' });
});

await test('a person can be reported, and the report keeps the name they had', async () => {
  const w = await world();
  eq(await w.report(w.ann, 'person', w.bo, { reason: 'other', note: 'His name is an insult' }), true);
  const [r] = await w.kept();
  eq([r.kind, r.target, r.idea_id, r.about, r.about_name], ['person', w.bo, null, w.bo, 'Bo']);
  eq(r.copy, { name: 'Bo' });
});

await test('someone who has not added an email can report too', async () => {
  const w = await world();
  eq(await w.report(w.cy, 'comment', w.bos, { guest: true }), true);
  eq((await w.kept()).map((r) => r.reporter_name), ['Cy']);
});

await test('whoever added an idea can report it, since anyone in the group can change an idea', async () => {
  const w = await world();
  eq(await w.report(w.ann, 'idea', w.picnic), true);
});

await test('the copy stays as it was when the thing is changed or deleted afterwards', async () => {
  const w = await world();
  await w.report(w.ann, 'comment', w.bos);
  await w.report(w.bo, 'idea', w.picnic);
  await w.db.query(`update comments set body = 'Something polite' where id = $1`, [w.bos]);
  await w.db.query(`update ideas set title = 'Tea', note = null where id = $1`, [w.picnic]);
  eq((await w.kept()).map((r) => r.copy), [{ body: 'A rude thing to say', idea: 'Picnic' }, { link: 'https://example.com/park', note: 'Bring a blanket', title: 'Picnic' }]);
  await w.db.query(`delete from ideas where id = $1`, [w.picnic]);
  eq((await w.kept()).map((r) => r.copy.body ?? r.copy.title), ['A rude thing to say', 'Picnic'], 'after the idea and its comments are gone');
});

await test('a report outlives the group, and the accounts of whoever sent it and whoever it is about', async () => {
  const w = await world();
  await w.report(w.ann, 'comment', w.bos);
  await w.db.query(`delete from groups where id = $1`, [w.friends]);
  await w.db.query(`delete from auth.users where id = any($1)`, [[w.ann, w.bo]]);
  const [r] = await w.kept();
  eq([r.reporter, r.reporter_name, r.about, r.about_name], [null, 'Ann', null, 'Bo'], 'the names stay, the accounts are no longer pointed at');
  eq([r.group_id, r.group_name, r.copy.body], [w.friends, 'Friends', 'A rude thing to say']);
});

await test('an idea whose adder has gone is reported about nobody', async () => {
  const w = await world();
  await w.db.query(`delete from auth.users where id = $1`, [w.ann]);
  eq(await w.report(w.bo, 'idea', w.picnic), true);
  const [r] = await w.kept();
  eq([r.about, r.about_name, r.copy.title], [null, null, 'Picnic']);
});

console.log('\nReporting: who can report what');

await test('only what is in a group of your own can be reported, with one answer for everything else', async () => {
  const w = await world();
  // Zed is not in Friends.
  await rejects(w.report(w.zed, 'idea', w.picnic), NOT_YOURS, 'an idea in a group he is not in');
  await rejects(w.report(w.zed, 'comment', w.bos), NOT_YOURS, 'a comment there');
  await rejects(w.report(w.zed, 'person', w.bo), NOT_YOURS, 'a person there');
  // Saying it is in his own group does not help.
  await rejects(w.report(w.zed, 'idea', w.picnic, { group: w.zeds }), NOT_YOURS, 'an idea from elsewhere, said to be in his group');
  await rejects(w.report(w.zed, 'comment', w.bos, { group: w.zeds }), NOT_YOURS, 'a comment from elsewhere');
  await rejects(w.report(w.zed, 'person', w.bo, { group: w.zeds }), NOT_YOURS, 'someone who is not in his group');
  // And a member of Friends cannot reach into Zed's.
  await rejects(w.report(w.ann, 'idea', w.walk), NOT_YOURS, 'an idea in another group');
  await rejects(w.report(w.ann, 'comment', w.zedsComment), NOT_YOURS, 'a comment in another group');
  await rejects(w.report(w.ann, 'person', w.zed), NOT_YOURS, 'a stranger');
  // Things that are not there at all.
  for (const kind of ['idea', 'comment', 'person']) await rejects(w.report(w.ann, kind, NOBODY), NOT_YOURS, `no such ${kind}`);
  await rejects(w.report(w.ann, 'idea', w.picnic, { group: NOBODY }), NOT_YOURS, 'no such group');
  await rejects(w.report(w.ann, 'idea', null), NOT_YOURS, 'nothing at all');
  eq(await w.kept(), []);
});

await test('nobody can report themselves or their own comment', async () => {
  const w = await world();
  await rejects(w.report(w.bo, 'person', w.bo), /cannot report yourself/);
  await rejects(w.report(w.bo, 'comment', w.bos), /cannot report your own comment/);
  eq(await w.kept(), []);
});

await test('someone who has left the group can no longer report what is in it', async () => {
  const w = await world();
  await w.db.query(`delete from group_members where group_id = $1 and user_id = $2`, [w.friends, w.cy]);
  await rejects(w.report(w.cy, 'comment', w.bos), NOT_YOURS);
  // And someone who has left cannot be reported as a person there.
  await rejects(w.report(w.ann, 'person', w.cy), NOT_YOURS);
});

await test('a report needs a kind and a reason that exist', async () => {
  const w = await world();
  await rejects(w.report(w.ann, 'group', w.friends), /cannot be reported/);
  await rejects(w.report(w.ann, null, w.bos), /cannot be reported/);
  await rejects(w.report(w.ann, 'comment', w.bos, { reason: 'boring' }), /Choose what is wrong/);
  await rejects(w.report(w.ann, 'comment', w.bos, { reason: null }), /Choose what is wrong/);
  eq(await w.kept(), []);
});

await test('the words added are trimmed, can be left out, and cannot be too long', async () => {
  const w = await world();
  await rejects(w.report(w.ann, 'comment', w.bos, { note: 'x'.repeat(501) }), /500 characters/);
  eq(await w.report(w.ann, 'comment', w.bos, { note: ' \n\t ' }), true);
  eq(await w.report(w.cy, 'comment', w.bos, { note: 'x'.repeat(500) }), true);
  eq((await w.kept()).map((r) => r.note?.length ?? null), [null, 500]);
});

await test('someone who is not signed in cannot report', async () => {
  const w = await world();
  await rejects(one(w.db, `select report('comment', $1, $2, 'spam')`, [w.friends, w.bos]), /Not signed in/);
  await rejects((async () => {
    await w.db.exec('set role anon');
    try {
      await w.db.query(`select report('comment', $1, $2, 'spam')`, [w.friends, w.bos]);
    } finally {
      await w.db.exec('reset role');
    }
  })(), /permission denied/);
  eq(await w.kept(), []);
});

console.log('\nReporting: limits');

await test('reporting the same thing again changes nothing, and says so', async () => {
  const w = await world();
  eq(await w.report(w.ann, 'comment', w.bos, { reason: 'spam' }), true);
  eq(await w.report(w.ann, 'comment', w.bos, { reason: 'hateful', note: 'Again' }), false);
  eq((await w.kept()).map((r) => [r.reason, r.note]), [['spam', null]]);
  // Someone else can report the same thing, and it is a report of its own.
  eq(await w.report(w.cy, 'comment', w.bos), true);
  eq((await w.kept()).length, 2);
});

await test('once a report is dealt with, the same thing can be reported again', async () => {
  const w = await world();
  await w.report(w.ann, 'comment', w.bos);
  await w.db.query(`update reports set handled_at = now(), handled_note = 'Asked Bo to change it'`);
  eq(await w.report(w.ann, 'comment', w.bos), true);
  eq((await w.kept()).map((r) => r.handled_at !== null), [true, false]);
});

await test('a person can send 20 reports in a day and no more', async () => {
  const w = await world();
  const ideas = [];
  for (let n = 0; n < 21; n++) ideas.push(await w.addIdea(w.ann, w.friends, w.food, `Idea ${n}`));
  for (const idea of ideas.slice(0, 20)) eq(await w.report(w.bo, 'idea', idea), true);
  await rejects(w.report(w.bo, 'idea', ideas[20]), /a lot of reports for one day/);
  // One already sent is still answered as that, not as too many.
  eq(await w.report(w.bo, 'idea', ideas[0]), false);
  // Someone else is not held back by it.
  eq(await w.report(w.cy, 'idea', ideas[20]), true);
  // A day later there is room again.
  await w.db.query(`update reports set created_at = created_at - interval '25 hours' where reporter = $1`, [w.bo]);
  eq(await w.report(w.bo, 'idea', ideas[20]), true);
});

console.log('\nReporting: who gets to know');

await test('the app can neither read reports nor write them, whoever asks', async () => {
  const w = await world();
  await w.report(w.ann, 'comment', w.bos);
  for (const user of [w.ann, w.bo, w.olga]) {
    eq(await as(w.db, user, () => rows(w.db, `select * from reports`)), [], 'reading');
    await rejects(
      as(w.db, user, () => w.db.query(`insert into reports (kind, reason, group_id, group_name, target) values ('idea', 'spam', $1, 'Friends', $2)`, [w.friends, w.picnic])),
      /row-level security/,
      'adding',
    );
    await as(w.db, user, () => w.db.query(`update reports set handled_at = now(), note = 'Changed'`));
    await as(w.db, user, () => w.db.query(`delete from reports`));
  }
  eq((await w.kept()).map((r) => [r.note, r.handled_at]), [[null, null]]);
});

await test('nobody in the group is told: no signal to open pages, and no notification to its people', async () => {
  const w = await world();
  for (const [user, name] of [[w.ann, 'ann'], [w.bo, 'bo'], [w.cy, 'cy']]) {
    await as(w.db, user, () => w.db.query(`select register_push_token($1, 'ios', 'UTC')`, [`ExponentPushToken[${name}-phone]`]));
  }
  await w.report(w.ann, 'comment', w.bos, { note: 'Unkind' });
  await w.report(w.ann, 'person', w.bo);
  eq(await w.told(), []);
  eq(await w.pushed(), []);
});

await test('an admin with notifications on is told a report came in, and not what it says', async () => {
  const w = await world();
  await as(w.db, w.olga, () => w.db.query(`select register_push_token('ExponentPushToken[olga-phone]', 'android', 'UTC')`));
  await as(w.db, w.bo, () => w.db.query(`select register_push_token('ExponentPushToken[bo-phone]', 'ios', 'UTC')`));
  await w.report(w.ann, 'comment', w.bos, { note: 'Unkind words here' });
  await w.report(w.ann, 'idea', w.picnic);
  await w.report(w.ann, 'person', w.bo);
  const sent = await w.pushed();
  eq(sent.map((m) => [m.to, m.title, m.body, m.data]), [
    ['ExponentPushToken[olga-phone]', 'SomeDaisy: a new report', 'A comment was reported. Open the admin page to read it.', { url: '/admin' }],
    ['ExponentPushToken[olga-phone]', 'SomeDaisy: a new report', 'An idea was reported. Open the admin page to read it.', { url: '/admin' }],
    ['ExponentPushToken[olga-phone]', 'SomeDaisy: a new report', 'A person was reported. Open the admin page to read it.', { url: '/admin' }],
  ]);
  const said = JSON.stringify(sent);
  for (const words of ['rude', 'Unkind', 'Picnic', 'Friends', 'Ann', 'Bo']) eq(said.includes(words), false, words);
  // A report that was already there tells nobody again.
  await w.report(w.ann, 'comment', w.bos);
  eq(await w.pushed(), []);
});

await test('a report is still taken when the notification cannot be sent', async () => {
  const w = await world();
  await as(w.db, w.olga, () => w.db.query(`select register_push_token('ExponentPushToken[olga-phone]', 'android', 'UTC')`));
  await w.db.query(`select set_config('test.net_broken', 'on', false)`);
  try {
    eq(await w.report(w.ann, 'comment', w.bos), true);
  } finally {
    await w.db.query(`select set_config('test.net_broken', 'off', false)`);
  }
  eq((await w.kept()).length, 1);
});

console.log('\nReporting: the admin page');

await test('reports are refused to a member, a guest and someone not signed in', async () => {
  const w = await world();
  await w.report(w.ann, 'comment', w.bos);
  await rejects(w.list(w.ann), /Not allowed/, 'whoever sent it');
  await rejects(w.list(w.bo), /Not allowed/, 'whoever it is about');
  await rejects(w.list(w.cy, true, 50, 0, { guest: true }), /Not allowed/, 'a guest');
  await rejects(w.list(null), /Not allowed/, 'nobody');
  // A guest is never an admin, even when the list names them.
  await w.db.query(`insert into admins (user_id) values ($1)`, [w.cy]);
  await rejects(w.list(w.cy, true, 50, 0, { guest: true }), /Not allowed/, 'a guest on the list');
  await w.db.exec('set role anon');
  try {
    await rejects(w.db.query(`select * from admin_reports()`), /permission denied/, 'a visitor');
  } finally {
    await w.db.exec('reset role');
  }
});

await test('an admin sees the reports waiting, newest first, with what was reported', async () => {
  const w = await world();
  await w.report(w.ann, 'comment', w.bos, { reason: 'hateful', note: 'Unkind' });
  await w.report(w.bo, 'idea', w.picnic, { reason: 'spam' });
  await w.report(w.cy, 'person', w.bo, { reason: 'other' });
  // Sent a minute apart, so the order is certain.
  for (const [i, kind] of ['comment', 'idea', 'person'].entries()) await w.db.query(`update reports set created_at = now() - make_interval(mins => $2) where kind = $1`, [kind, 3 - i]);
  const list = await w.list(w.olga);
  eq(list.map((r) => r.kind), ['person', 'idea', 'comment']);
  eq(list.map((r) => Number(r.total)), [3, 3, 3]);
  const comment = list[2];
  eq([comment.reason, comment.note, comment.copy], ['hateful', 'Unkind', { body: 'A rude thing to say', idea: 'Picnic' }]);
  eq([comment.reporter, comment.reporter_name, comment.about, comment.about_name], [w.ann, 'Ann', w.bo, 'Bo']);
  eq([comment.group_id, comment.group_name, comment.group_there, comment.there], [w.friends, 'Friends', true, true]);
  eq([comment.handled_at, comment.handled_note], [null, null]);
  eq(list.every((r) => /^[0-9a-f-]{36}$/.test(r.id)), true, 'each has the id it is marked as dealt with by');
});

await test('it says when what was reported is no longer there', async () => {
  const w = await world();
  await w.report(w.ann, 'comment', w.bos);
  await w.report(w.ann, 'person', w.bo);
  await w.report(w.cy, 'idea', w.picnic);
  // For a comment, a person and an idea, in that order: whether it is still there, then whether its group is.
  const there = async () => {
    const by = Object.fromEntries((await w.list(w.olga)).map((r) => [r.kind, [r.there, r.group_there]]));
    return [by.comment, by.person, by.idea];
  };
  eq(await there(), [[true, true], [true, true], [true, true]]);
  await w.db.query(`delete from comments where id = $1`, [w.bos]);
  await w.db.query(`delete from group_members where group_id = $1 and user_id = $2`, [w.friends, w.bo]);
  eq(await there(), [[false, true], [false, true], [true, true]]);
  await w.db.query(`delete from groups where id = $1`, [w.friends]);
  eq(await there(), [[false, false], [false, false], [false, false]]);
});

await test('a report marked as dealt with moves from the ones waiting to the ones done', async () => {
  const w = await world();
  await w.report(w.ann, 'comment', w.bos);
  await w.report(w.bo, 'idea', w.picnic);
  const [{ id }] = await rows(w.db, `select id from reports where kind = 'comment'`);
  // The line the update's own instructions give.
  await w.db.query(`update public.reports set handled_at = now(), handled_note = 'Removed the comment' where id = $1`, [id]);
  eq((await w.list(w.olga, true)).map((r) => [r.kind, Number(r.total)]), [['idea', 1]]);
  const done = await w.list(w.olga, false);
  eq(done.map((r) => [r.kind, r.handled_note, r.handled_at instanceof Date, Number(r.total)]), [['comment', 'Removed the comment', true, 1]]);
  // Asked with nothing, it shows the ones waiting.
  eq((await w.list(w.olga, null)).map((r) => r.kind), ['idea']);
});

await test('reports are shown a few at a time, and odd numbers are put right', async () => {
  const w = await world();
  for (const [i, user] of [w.ann, w.cy].entries()) {
    await w.report(user, 'comment', w.bos);
    await w.db.query(`update reports set created_at = now() - make_interval(mins => $2) where reporter = $1`, [user, 5 - i]);
  }
  eq((await w.list(w.olga, true, 1, 0)).map((r) => [r.reporter_name, Number(r.total)]), [['Cy', 2]]);
  eq((await w.list(w.olga, true, 1, 1)).map((r) => r.reporter_name), ['Ann']);
  eq((await w.list(w.olga, true, -5, -5)).length, 1);
  eq((await w.list(w.olga, true, 100000, 0)).length, 2);
});

console.log('\nReporting: clearing out, and running the update');

await test('reports dealt with over a year ago are removed, and ones still waiting never are', async () => {
  const w = await world();
  await w.report(w.ann, 'comment', w.bos);
  await w.report(w.cy, 'comment', w.bos);
  await w.report(w.bo, 'idea', w.picnic);
  await w.db.query(`update reports set created_at = now() - interval '3 years'`);
  await w.db.query(`update reports set handled_at = now() - interval '366 days' where reporter = $1`, [w.ann]);
  await w.db.query(`update reports set handled_at = now() - interval '300 days' where reporter = $1`, [w.cy]);
  eq((await one(w.db, `select remove_old_reports() as n`)).n, 1);
  eq((await w.kept()).map((r) => r.reporter_name).sort(), ['Bo', 'Cy']);
  // However few days it is asked for, a month is the least.
  eq((await one(w.db, `select remove_old_reports(1) as n`)).n, 1);
  eq((await w.kept()).map((r) => r.reporter_name), ['Bo']);
});

await test('the app cannot clear reports out, or send the admins a notification', async () => {
  const w = await world();
  for (const user of [w.ann, w.olga]) {
    await rejects(as(w.db, user, () => w.db.query(`select remove_old_reports()`)), /permission denied/, 'clearing out');
    await rejects(as(w.db, user, () => w.db.query(`select report_tell_admins('idea')`)), /permission denied/, 'telling the admins');
  }
});

await test('the update can be run twice, and keeps the reports', async () => {
  const w = await world();
  await w.report(w.ann, 'comment', w.bos);
  await w.db.exec(SQL);
  eq((await w.kept()).map((r) => r.copy.body), ['A rude thing to say']);
  eq(await w.report(w.ann, 'comment', w.bos), false, 'still one open report each');
  eq(await w.report(w.cy, 'comment', w.bos), true);
  // On Supabase the app is not even allowed to look at the table. (The first time round, this
  // test's stand-in for Supabase hands that right back afterwards, and the rules alone keep it shut.)
  await rejects(as(w.db, w.ann, () => w.db.query(`select * from reports`)), /permission denied/);
});

await test('it works with nothing newer than the admin page run before it', async () => {
  const w = await world([...BEFORE.filter((file) => file <= '020-admin.sql'), UPDATE]);
  eq(await w.report(w.bo, 'idea', w.picnic), true);
  eq(await w.report(w.ann, 'comment', w.bos), true);
  eq((await w.list(w.olga)).map((r) => r.copy.title ?? r.copy.body).sort(), ['A rude thing to say', 'Picnic']);
});

await test('it will not run before the updates it needs', async () => {
  const none = await freshDb(['001-push-notifications.sql', '002-account-transfer.sql']);
  await rejects(none.exec(SQL), /Run update 003/);
  const noAdmin = await freshDb(BEFORE.filter((file) => file < '020-admin.sql'));
  await rejects(noAdmin.exec(SQL), /Run update 020/);
});
