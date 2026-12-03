// Database tests for supabase/updates/031-comment-pushes.sql. Run with: npm run test:db
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, rejects, REPO, rows, test } from './harness.mjs';

const UPDATE = '031-comment-pushes.sql';
const BEFORE = ['001-push-notifications.sql', '002-account-transfer.sql', '003-comments.sql', '010-notification-polish.sql', '026-comment-reactions.sql'];
const sql = () => fs.readFileSync(path.join(REPO, 'supabase/updates', UPDATE), 'utf8');

// Ann, Bo and Cy share "Friends", where Ann added "Picnic". Dee was in it and has left. Zed is a
// stranger. Everyone has a phone registered.
async function world(before = BEFORE) {
  const db = await freshDb([...before, UPDATE]);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const cy = await newUser(db, 'Cy');
  const dee = await newUser(db, 'Dee');
  const zed = await newUser(db, 'Zed');
  const group = await as(db, ann, async () => (await one(db, `select create_group('Friends', 'sky', array['Food']) as id`)).id);
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
  for (const user of [bo, cy, dee]) await as(db, user, () => db.query(`select join_group($1)`, [code]));
  const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);
  for (const [user, name] of [[ann, 'ann'], [bo, 'bo'], [cy, 'cy'], [dee, 'dee'], [zed, 'zed']]) {
    await as(db, user, () => db.query(`select register_push_token($1, 'android', 'UTC')`, [`ExponentPushToken[${name}-phone]`]));
  }
  const addIdea = (user, title) => as(db, user, async () =>
    (await one(db, `insert into ideas (group_id, list_id, title, added_by) values ($1, $2, $3, $4) returning id`, [group, list, title, user])).id);
  const comment = (user, idea, body) => as(db, user, async () =>
    (await one(db, `insert into comments (idea_id, group_id, user_id, body) values ($1, $2, $3, $4) returning id`, [idea, group, user, body])).id);
  // React the way the app does: add, or change the one already there. Null takes it off.
  const react = (user, commentId, idea, emoji) => as(db, user, () =>
    emoji === null
      ? db.query(`delete from comment_reactions where comment_id = $1 and user_id = $2`, [commentId, user])
      : db.query(
          `insert into comment_reactions (comment_id, idea_id, group_id, user_id, emoji) values ($1, $2, $3, $4, $5)
           on conflict (comment_id, user_id) do update set emoji = excluded.emoji`,
          [commentId, idea, group, user, emoji],
        ));
  const settings = (user, { reactions = true, comments = true }) =>
    as(db, user, () => db.query(`select set_notification_settings($1, true, $2)`, [reactions, comments]));
  const mute = (user) => as(db, user, () => db.query(`select set_group_muted($1, true)`, [group]));
  // Move what has been written so far back in time, as if it were written that long ago.
  const age = (table, column, minutes) => db.query(`update ${table} set ${column} = ${column} - make_interval(mins => $1)`, [minutes]);
  // The pushes queued since the last look.
  const sent = async () => {
    const calls = await rows(db, `select body from net.calls order by id`);
    await db.exec(`delete from net.calls`);
    return calls.flatMap((c) => c.body);
  };
  const to = (pushes) => pushes.map((p) => p.to.replace(/ExponentPushToken\[(.*)-phone\]/, '$1')).sort();

  await as(db, dee, () => db.query(`delete from group_members where group_id = $1 and user_id = $2`, [group, dee]));
  const picnic = await addIdea(ann, 'Picnic');
  await sent();
  return { db, ann, bo, cy, dee, zed, group, picnic, addIdea, comment, react, settings, mute, age, sent, to };
}

console.log('\nBefore it can run');

await test('it says which update to run first', async () => {
  const run = async (before) => (await freshDb(before)).exec(sql());
  await rejects(run([]), /Run update 003/);
  await rejects(run(['001-push-notifications.sql', '002-account-transfer.sql', '003-comments.sql']), /Run update 010/);
  await rejects(run(['001-push-notifications.sql', '002-account-transfer.sql', '003-comments.sql', '010-notification-polish.sql']), /Run update 026/);
});

console.log('\nWho hears about a comment');

await test('everyone else in the group, not only whoever added the idea', async () => {
  const w = await world();
  await w.comment(w.bo, w.picnic, 'Saturday works for me');
  const pushes = await w.sent();
  eq(w.to(pushes), ['ann', 'cy']);
  eq(pushes[0].title, 'Friends');
  eq(pushes[0].body, 'Bo commented on Picnic: Saturday works for me');
});

await test('a comment by whoever added the idea reaches the others too', async () => {
  const w = await world();
  await w.comment(w.ann, w.picnic, 'Bring a blanket');
  eq(w.to(await w.sent()), ['bo', 'cy']);
});

await test('never the person who wrote it, someone who left, or a stranger', async () => {
  const w = await world();
  await w.comment(w.cy, w.picnic, 'I am in');
  const heard = w.to(await w.sent());
  eq(heard, ['ann', 'bo']);
});

await test('tapping it opens that idea\'s comments', async () => {
  const w = await world();
  await w.comment(w.bo, w.picnic, 'Yes!');
  eq((await w.sent())[0].data, { url: `/group/${w.group}`, idea: w.picnic });
});

await test('someone who switched comments off hears nothing, and the others still do', async () => {
  const w = await world();
  await w.settings(w.ann, { comments: false });
  await w.comment(w.bo, w.picnic, 'Yes!');
  eq(w.to(await w.sent()), ['cy']);
});

await test('someone who muted the group hears nothing', async () => {
  const w = await world();
  await w.mute(w.cy);
  await w.comment(w.bo, w.picnic, 'Yes!');
  eq(w.to(await w.sent()), ['ann']);
});

await test('a group of one sends nothing', async () => {
  const w = await world();
  const alone = await as(w.db, w.zed, async () => (await one(w.db, `select create_group('Zed only', 'sky', array['Food']) as id`)).id);
  const { id: list } = await one(w.db, `select id from lists where group_id = $1`, [alone]);
  await as(w.db, w.zed, async () => {
    const { id: idea } = await one(w.db, `insert into ideas (group_id, list_id, title, added_by) values ($1, $2, 'Nap', $3) returning id`, [alone, list, w.zed]);
    await w.db.query(`insert into comments (idea_id, group_id, user_id, body) values ($1, $2, $3, 'Zzz')`, [idea, alone, w.zed]);
  });
  eq(await w.sent(), []);
});

console.log('\nKept few');

await test('more comments from the same person within ten minutes stay quiet', async () => {
  const w = await world();
  await w.comment(w.bo, w.picnic, 'One');
  await w.comment(w.bo, w.picnic, 'Two');
  await w.comment(w.bo, w.picnic, 'Three');
  eq((await w.sent()).map((p) => p.body), ['Bo commented on Picnic: One', 'Bo commented on Picnic: One']);
});

await test('unless someone else has commented in between', async () => {
  const w = await world();
  await w.comment(w.bo, w.picnic, 'One');
  await w.comment(w.cy, w.picnic, 'Hello');
  await w.sent();
  await w.comment(w.bo, w.picnic, 'Two');
  eq(w.to(await w.sent()), ['ann', 'cy']);
});

await test('and after ten minutes the same person is heard again', async () => {
  const w = await world();
  await w.comment(w.bo, w.picnic, 'One');
  await w.sent();
  await w.age('comments', 'created_at', 11);
  await w.comment(w.bo, w.picnic, 'Two');
  eq(w.to(await w.sent()), ['ann', 'cy']);
});

await test('a comment on another idea is not part of the same burst', async () => {
  const w = await world();
  const bowling = await w.addIdea(w.cy, 'Bowling');
  await w.comment(w.bo, w.picnic, 'One');
  await w.sent();
  await w.comment(w.bo, bowling, 'Two');
  eq(w.to(await w.sent()), ['ann', 'cy']);
});

console.log('\nWho hears about a reaction to a comment');

await test('whoever wrote the comment, and nobody else', async () => {
  const w = await world();
  const said = await w.comment(w.bo, w.picnic, 'Saturday works for me');
  await w.sent();
  await w.react(w.cy, said, w.picnic, '😂');
  const pushes = await w.sent();
  eq(w.to(pushes), ['bo']);
  eq(pushes[0].title, 'Friends');
  eq(pushes[0].body, 'Cy reacted 😂 to your comment: Saturday works for me');
  eq(pushes[0].data, { url: `/group/${w.group}`, idea: w.picnic });
});

await test('not for a reaction to your own comment', async () => {
  const w = await world();
  const said = await w.comment(w.bo, w.picnic, 'Yes!');
  await w.sent();
  await w.react(w.bo, said, w.picnic, '❤️');
  eq(await w.sent(), []);
});

await test('not when they switched reactions off, muted the group, or left it', async () => {
  const w = await world();
  const bos = await w.comment(w.bo, w.picnic, 'From Bo');
  const cys = await w.comment(w.cy, w.picnic, 'From Cy');
  const anns = await w.comment(w.ann, w.picnic, 'From Ann');
  await w.settings(w.bo, { reactions: false });
  await w.mute(w.cy);
  await w.sent();
  await w.react(w.ann, bos, w.picnic, '👍');
  await w.react(w.ann, cys, w.picnic, '👍');
  eq(await w.sent(), []);
  // Ann leaves, and Bo reacts to what she wrote.
  await as(w.db, w.ann, () => w.db.query(`delete from group_members where group_id = $1 and user_id = $2`, [w.group, w.ann]));
  await w.react(w.bo, anns, w.picnic, '👍');
  eq(await w.sent(), []);
});

await test('switching comments off does not switch these off', async () => {
  const w = await world();
  const said = await w.comment(w.bo, w.picnic, 'Yes!');
  await w.settings(w.bo, { comments: false });
  await w.sent();
  await w.react(w.cy, said, w.picnic, '🎉');
  eq(w.to(await w.sent()), ['bo']);
});

await test('changing the emoji stays quiet', async () => {
  const w = await world();
  const said = await w.comment(w.bo, w.picnic, 'Yes!');
  await w.react(w.cy, said, w.picnic, '👍');
  await w.sent();
  await w.react(w.cy, said, w.picnic, '😂');
  eq(await w.sent(), []);
});

await test('taking it off and putting it back stays quiet for ten minutes, then is heard again', async () => {
  const w = await world();
  const said = await w.comment(w.bo, w.picnic, 'Yes!');
  await w.react(w.cy, said, w.picnic, '👍');
  await w.sent();
  await w.react(w.cy, said, w.picnic, null);
  await w.react(w.cy, said, w.picnic, '👍');
  eq(await w.sent(), [], 'straight away');
  await w.react(w.cy, said, w.picnic, null);
  await w.age('comment_reaction_pushes', 'sent_at', 11);
  await w.react(w.cy, said, w.picnic, '👍');
  eq(w.to(await w.sent()), ['bo'], 'eleven minutes later');
});

await test('each person who reacts is heard once', async () => {
  const w = await world();
  const said = await w.comment(w.bo, w.picnic, 'Yes!');
  await w.sent();
  await w.react(w.cy, said, w.picnic, '👍');
  await w.react(w.ann, said, w.picnic, '❤️');
  eq((await w.sent()).map((p) => p.body), ['Cy reacted 👍 to your comment: Yes!', 'Ann reacted ❤️ to your comment: Yes!']);
});

console.log('\nWhat cannot go wrong');

await test('a failure to send does not undo the comment or the reaction', async () => {
  const w = await world();
  await w.db.query(`select set_config('test.net_broken', 'on', false)`);
  const said = await w.comment(w.bo, w.picnic, 'Yes!');
  await w.react(w.cy, said, w.picnic, '👍');
  await w.db.query(`select set_config('test.net_broken', 'off', false)`);
  eq((await one(w.db, `select count(*)::int as n from comments`)).n, 1);
  eq((await one(w.db, `select count(*)::int as n from comment_reactions`)).n, 1);
});

await test('the app cannot read or change when a reaction last sent a notification', async () => {
  const w = await world();
  const said = await w.comment(w.bo, w.picnic, 'Yes!');
  await w.react(w.cy, said, w.picnic, '👍');
  eq(await as(w.db, w.cy, () => rows(w.db, `select * from comment_reaction_pushes`)), []);
  await as(w.db, w.cy, () => w.db.query(`delete from comment_reaction_pushes`));
  eq((await one(w.db, `select count(*)::int as n from comment_reaction_pushes`)).n, 1);
});

await test('the note goes when the comment does', async () => {
  const w = await world();
  const said = await w.comment(w.bo, w.picnic, 'Yes!');
  await w.react(w.cy, said, w.picnic, '👍');
  await as(w.db, w.bo, () => w.db.query(`delete from comments where id = $1`, [said]));
  eq((await one(w.db, `select count(*)::int as n from comment_reaction_pushes`)).n, 0);
});

await test('reactions to ideas and plan reminders are as they were', async () => {
  const w = await world();
  await as(w.db, w.bo, () => w.db.query(`insert into reactions (idea_id, group_id, user_id, emoji) values ($1, $2, $3, '👍')`, [w.picnic, w.group, w.bo]));
  const pushes = await w.sent();
  eq(w.to(pushes), ['ann']);
  eq(pushes[0].body, 'Bo reacted 👍 to your idea: Picnic');
  await w.db.query(`update ideas set planned_for = now() + interval '1 hour' where id = $1`, [w.picnic]);
  await w.db.query(`select send_plan_reminders()`);
  eq(w.to(await w.sent()), ['ann', 'bo', 'cy']);
});

console.log('\nRunning the update twice, and beside the later updates');

await test('running it twice is harmless', async () => {
  const w = await world();
  const said = await w.comment(w.bo, w.picnic, 'Yes!');
  await w.react(w.cy, said, w.picnic, '👍');
  await w.db.exec(sql());
  await w.sent();
  eq((await one(w.db, `select count(*)::int as n from comment_reaction_pushes`)).n, 1, 'the notes are kept');
  eq((await one(w.db, `select count(*)::int as n from pg_trigger where tgname in ('push_comment', 'push_comment_reaction')`)).n, 2, 'one of each trigger');
  await w.comment(w.ann, w.picnic, 'Me too');
  eq(w.to(await w.sent()), ['bo', 'cy']);
});

await test('it works with every earlier update in place', async () => {
  const every = fs.readdirSync(path.join(REPO, 'supabase/updates')).filter((f) => f.endsWith('.sql') && f < UPDATE).sort();
  const w = await world(every);
  const said = await w.comment(w.bo, w.picnic, 'Yes!');
  eq(w.to(await w.sent()), ['ann', 'cy']);
  await w.react(w.ann, said, w.picnic, '❤️');
  eq(w.to(await w.sent()), ['bo']);
  // Changing a comment's words (update 028) still tells nobody.
  await as(w.db, w.bo, () => w.db.query(`select edit_comment($1, 'Yes, definitely!')`, [said]));
  eq(await w.sent(), []);
});
