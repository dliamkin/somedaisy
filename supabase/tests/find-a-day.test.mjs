// Database tests for supabase/updates/032-find-a-day.sql. Run with: npm run test:db
//
// They load the real SQL into an in-memory Postgres, with a stand-in for pg_net that records
// each push instead of sending it.
import fs from 'node:fs';
import path from 'node:path';

import { as, eq, freshDb, newUser, one, rejects, REPO, rows, test } from './harness.mjs';

const BEFORE = ['001-push-notifications.sql', '003-comments.sql', '010-notification-polish.sql', '024-nudges.sql'];
const FIND_A_DAY = '032-find-a-day.sql';

// A day that many days from today, as the database writes a date: "2026-12-12".
const dayFrom = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

// With and without update 016, which sends the "something changed" signal.
for (const live of [false, true]) {
  const db = await freshDb([...BEFORE, ...(live ? ['016-live-updates.sql'] : []), FIND_A_DAY]);
  // Ann, Bo, Cy and Di share "Friends". Zed is an outsider.
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const cy = await newUser(db, 'Cy');
  const di = await newUser(db, 'Di');
  const zed = await newUser(db, 'Zed');
  const group = await as(db, ann, async () => (await one(db, `select create_group('Friends', 'sky', array['Food']) as id`)).id);
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
  for (const user of [bo, cy, di]) await as(db, user, () => db.query(`select join_group($1)`, [code]));
  const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);
  for (const [user, token] of [[ann, 'ann'], [bo, 'bo'], [cy, 'cy'], [di, 'di'], [zed, 'zed']]) {
    await as(db, user, () => db.query(`select register_push_token($1, 'ios', 'UTC')`, [`ExponentPushToken[${token}-phone]`]));
  }

  const sent = async () => {
    const calls = await rows(db, `select body from net.calls order by id`);
    await db.exec(`delete from net.calls`);
    return calls.flatMap((c) => c.body);
  };
  const phones = (pushes) => pushes.map((p) => p.to).sort();
  const phone = (name) => `ExponentPushToken[${name}-phone]`;
  const addIdea = (user, title) =>
    as(db, user, async () => (await one(db, `insert into ideas (group_id, list_id, title, added_by) values ($1, $2, $3, $4) returning id`, [group, list, title, user])).id);
  const save = (user, idea, days) => as(db, user, () => db.query(`select save_free_times($1, $2::date[])`, [idea, days]));
  // The same with a time for each day: [day, start, end], in minutes after midnight.
  const saveTimes = (user, idea, times) =>
    as(db, user, () => db.query(`select save_free_times($1, $2::date[], $3::int[], $4::int[])`, [idea, times.map((t) => t[0]), times.map((t) => t[1]), times.map((t) => t[2])]));
  // What one person has saved for an idea, as [day, start, end] for each day.
  const timesOf = async (idea, name) => {
    const answer = await one(db, `select f.days::text[] as days, f.starts, f.ends from free_days f join profiles p on p.id = f.user_id where f.idea_id = $1 and p.name = $2`, [idea, name]);
    return answer ? answer.days.map((day, i) => [day, answer.starts[i], answer.ends[i]]) : null;
  };
  // What is kept for an idea: who asked, and each person's days by their name.
  const kept = async (idea) => {
    const ask = await one(db, `select asked_by from date_asks where idea_id = $1`, [idea]);
    const answers = await rows(db, `select p.name, f.days::text[] as days from free_days f join profiles p on p.id = f.user_id where f.idea_id = $1 order by p.name`, [idea]);
    return { asked_by: ask?.asked_by ?? null, days: Object.fromEntries(answers.map((a) => [a.name, a.days])) };
  };

  console.log(`\nFind a day${live ? ' (with update 016)' : ''}`);

  const golf = await addIdea(ann, 'Mini golf');
  await sent();

  await test('the first person to save their days is the one asking, and everyone else is told', async () => {
    await save(ann, golf, [dayFrom(3), dayFrom(4)]);
    eq(await kept(golf), { asked_by: ann, days: { Ann: [dayFrom(3), dayFrom(4)] } });
    const pushes = await sent();
    eq(phones(pushes), [phone('bo'), phone('cy'), phone('di')], 'not Ann herself, and not an outsider');
    eq(pushes[0].title, 'Friends');
    eq(pushes[0].body, 'Ann is finding a day for Mini golf. When are you free?');
    eq(pushes[0].data, { url: `/group/${group}`, idea: golf, page: 'when' });
  });

  await test('an answer tells the person who asked, the first time only', async () => {
    await save(bo, golf, [dayFrom(4), dayFrom(5)]);
    const pushes = await sent();
    eq(phones(pushes), [phone('ann')]);
    eq(pushes[0].body, 'Bo said when they are free for Mini golf');
    eq(pushes[0].data, { url: `/group/${group}`, idea: golf, page: 'when' });
    // Changing the days replaces them, and stays quiet.
    await save(bo, golf, [dayFrom(4)]);
    eq(await sent(), []);
    eq((await kept(golf)).days.Bo, [dayFrom(4)]);
  });

  await test('the person who asked changing their own days tells nobody', async () => {
    await save(ann, golf, [dayFrom(4)]);
    eq(await sent(), []);
    eq((await kept(golf)).asked_by, ann);
  });

  await test('days are kept once each and in order, and days that have passed are dropped', async () => {
    await save(cy, golf, [dayFrom(9), dayFrom(4), dayFrom(9), dayFrom(-5), null]);
    eq((await kept(golf)).days.Cy, [dayFrom(4), dayFrom(9)]);
    await sent();
  });

  await test('a day saved without times is a whole day', async () => {
    eq(await timesOf(golf, 'Cy'), [[dayFrom(4), 0, 1440], [dayFrom(9), 0, 1440]]);
  });

  await test('each day keeps the times given with it, in the order of the days', async () => {
    await saveTimes(cy, golf, [[dayFrom(9), 1080, 1320], [dayFrom(4), 0, 1440], [dayFrom(6), 510, 720]]);
    eq(await timesOf(golf, 'Cy'), [[dayFrom(4), 0, 1440], [dayFrom(6), 510, 720], [dayFrom(9), 1080, 1320]]);
    eq(await sent(), [], 'changing the times is not a first answer');
  });

  await test('times are held within the day, and a day whose end is not after its start is dropped', async () => {
    await saveTimes(cy, golf, [[dayFrom(4), -60, 2000], [dayFrom(5), 1320, 1080], [dayFrom(6), 600, 600], [dayFrom(7), 600, 660]]);
    eq(await timesOf(golf, 'Cy'), [[dayFrom(4), 0, 1440], [dayFrom(7), 600, 660]]);
  });

  await test('a day can have several stretches, each kept once and in order', async () => {
    await saveTimes(cy, golf, [[dayFrom(9), 1080, 1320], [dayFrom(4), 1080, 1320], [dayFrom(4), 780, 900], [dayFrom(4), 1080, 1320], [dayFrom(-5), 0, 1440]]);
    eq(await timesOf(golf, 'Cy'), [[dayFrom(4), 780, 900], [dayFrom(4), 1080, 1320], [dayFrom(9), 1080, 1320]]);
  });

  await test('a day with no time at its place is a whole day, and a time with no day belongs to nothing', async () => {
    // More days than times: the days past the end of the lists are whole days.
    await as(db, cy, () => db.query(`select save_free_times($1, $2::date[], '{1080}', '{1320}')`, [golf, [dayFrom(4), dayFrom(9)]]));
    eq(await timesOf(golf, 'Cy'), [[dayFrom(4), 1080, 1320], [dayFrom(9), 0, 1440]]);
    // More times than days: the extra ones belong to no day.
    await as(db, cy, () => db.query(`select save_free_times($1, $2::date[], '{600,700,800}', '{660,760,860}')`, [golf, [dayFrom(4)]]));
    eq(await timesOf(golf, 'Cy'), [[dayFrom(4), 600, 660]]);
    await save(cy, golf, [dayFrom(4), dayFrom(9)]);
    await sent();
  });

  await test('being free on none of the days is an answer too', async () => {
    const before = await kept(golf);
    await save(di, golf, []);
    eq((await kept(golf)).days, { ...before.days, Di: [] });
    eq(phones(await sent()), [phone('ann')], 'it is Di answering for the first time');
    await save(di, golf, null);
    eq((await kept(golf)).days.Di, []);
    eq(await sent(), []);
  });

  await test('more days than a year holds are refused, and so are that many stretches', async () => {
    const many = Array.from({ length: 367 }, (_, i) => dayFrom(i + 1));
    await rejects(save(di, golf, many), /too many days/, 'a list of 367 days');
    await rejects(saveTimes(di, golf, Array.from({ length: 367 }, (_, i) => [dayFrom(1 + (i % 100)), 60 * (i % 4), 60 * (i % 4) + 30 + Math.floor(i / 100)])), /too many days and times/, '367 stretches over 100 days');
    eq((await kept(golf)).days.Di, []);
  });

  await test('members see the asking and each other\'s days, and an outsider sees nothing', async () => {
    eq((await as(db, di, () => rows(db, `select idea_id from date_asks`))).length, 1);
    eq((await as(db, di, () => rows(db, `select user_id from free_days where idea_id = $1`, [golf]))).length, 4);
    eq(await as(db, zed, () => rows(db, `select idea_id from date_asks`)), []);
    eq(await as(db, zed, () => rows(db, `select user_id from free_days`)), []);
  });

  await test('nobody writes days except through the function, and never someone else\'s', async () => {
    const ramen = await addIdea(bo, 'Ramen');
    await rejects(as(db, bo, () => db.query(`insert into date_asks (idea_id, group_id, asked_by) values ($1, $2, $3)`, [ramen, group, bo])), /row-level security/, 'asking without the function');
    await rejects(as(db, bo, () => db.query(`insert into free_days (idea_id, group_id, user_id, days) values ($1, $2, $3, '{}')`, [golf, group, zed])), /row-level security/, 'an answer in someone else\'s name');
    await as(db, bo, () => db.query(`update free_days set days = '{}', starts = '{}', ends = '{}' where idea_id = $1 and user_id = $2`, [golf, ann]));
    await as(db, bo, () => db.query(`delete from free_days where idea_id = $1 and user_id = $2`, [golf, ann]));
    eq((await kept(golf)).days.Ann, [dayFrom(4)], 'Ann\'s days are as she left them');
  });

  await test('only a member of the group can save days for its ideas', async () => {
    await rejects(save(zed, golf, [dayFrom(4)]), /not in one of your groups/, 'an outsider');
    await rejects(save(ann, '00000000-0000-0000-0000-000000000000', [dayFrom(4)]), /not in one of your groups/, 'an idea that is not there');
    await rejects(as(db, null, () => db.query(`select save_free_times($1, '{}')`, [golf])), /Not signed in/, 'nobody signed in');
  });

  await test('someone with nudges off hears none of it, and a muted group stays silent', async () => {
    const hike = await addIdea(ann, 'Hike');
    await as(db, cy, () => db.query(`select set_notification_settings(true, true, p_nudges => false)`));
    await as(db, di, () => db.query(`select set_group_muted($1, true)`, [group]));
    await save(ann, hike, [dayFrom(6)]);
    eq(phones(await sent()), [phone('bo')], 'Cy has nudges off and Di has muted the group');
    // The person who asked has them off: an answer tells nobody.
    await save(cy, hike, [dayFrom(6)]);
    await sent();
    const swim = await addIdea(cy, 'Swim');
    await save(cy, swim, [dayFrom(6)]);
    await sent();
    await save(bo, swim, [dayFrom(6)]);
    eq(await sent(), []);
    await as(db, cy, () => db.query(`select set_notification_settings(true, true, p_nudges => true)`));
    await as(db, di, () => db.query(`select set_group_muted($1, false)`, [group]));
  });

  await test('changing anything but the date leaves the asking as it is', async () => {
    const before = await kept(golf);
    await as(db, bo, () => db.query(`update ideas set title = 'Crazy golf', note = 'The one by the pier' where id = $1`, [golf]));
    eq(await kept(golf), before);
    eq(await sent(), []);
  });

  await test('picking a date ends the asking and tells the people who took part, except the one who picked', async () => {
    const bowling = await addIdea(ann, 'Bowling');
    await save(ann, bowling, [dayFrom(7)]);
    await save(bo, bowling, [dayFrom(7)]);
    await save(cy, bowling, [dayFrom(8)]);
    await sent();
    // 15 June 2030 is a Saturday.
    await as(db, bo, () => db.query(`update ideas set planned_for = '2030-06-15 19:00+00' where id = $1`, [bowling]));
    eq(await kept(bowling), { asked_by: null, days: {} });
    const pushes = await sent();
    eq(phones(pushes), [phone('ann'), phone('cy')], 'Di never answered, and Bo picked the day');
    eq(pushes[0].body, 'Bo picked a day for Bowling: Sat 15 Jun, 7:00 PM');
    eq(pushes[0].data, { url: `/group/${group}`, idea: bowling }, 'it opens the idea, since there is no calendar to answer on any more');
  });

  await test('the day in that notification is the day on each phone', async () => {
    const dinner = await addIdea(ann, 'Dinner');
    await save(ann, dinner, [dayFrom(7)]);
    await save(cy, dinner, [dayFrom(7)]);
    await as(db, cy, () => db.query(`select register_push_token($1, 'android', 'Pacific/Auckland')`, [phone('cy')]));
    await sent();
    await as(db, bo, () => db.query(`update ideas set planned_for = '2030-06-15 19:00+00' where id = $1`, [dinner]));
    const pushes = await sent();
    eq(pushes.find((p) => p.to === phone('ann')).body, 'Bo picked a day for Dinner: Sat 15 Jun, 7:00 PM');
    eq(pushes.find((p) => p.to === phone('cy')).body, 'Bo picked a day for Dinner: Sun 16 Jun, 7:00 AM');
    await as(db, cy, () => db.query(`select register_push_token($1, 'ios', 'UTC')`, [phone('cy')]));
  });

  await test('a date on an idea nobody was asking about stays quiet, as it always has', async () => {
    const tacos = await addIdea(ann, 'Tacos');
    await as(db, bo, () => db.query(`update ideas set planned_for = '2030-06-15 19:00+00' where id = $1`, [tacos]));
    eq(await sent(), []);
  });

  await test('asking again about an idea that has a date, and then moving the date, ends it again', async () => {
    const film = await addIdea(ann, 'Film night');
    await as(db, ann, () => db.query(`update ideas set planned_for = '2030-06-15 19:00+00' where id = $1`, [film]));
    await save(bo, film, [dayFrom(10)]);
    eq((await kept(film)).asked_by, bo);
    await sent();
    // Taking the date off is not picking one.
    await as(db, ann, () => db.query(`update ideas set planned_for = null where id = $1`, [film]));
    eq((await kept(film)).asked_by, bo);
    eq(await sent(), []);
    await as(db, ann, () => db.query(`update ideas set planned_for = '2030-06-22 19:00+00' where id = $1`, [film]));
    eq(await kept(film), { asked_by: null, days: {} });
    eq(phones(await sent()), [phone('bo')]);
  });

  await test('marking the idea as done ends the asking quietly, and a done idea cannot be asked about', async () => {
    const picnic = await addIdea(ann, 'Picnic');
    await save(ann, picnic, [dayFrom(7)]);
    await save(bo, picnic, [dayFrom(7)]);
    await sent();
    await as(db, bo, () => db.query(`update ideas set done_at = now() where id = $1`, [picnic]));
    eq(await kept(picnic), { asked_by: null, days: {} });
    eq(await sent(), []);
    await rejects(save(ann, picnic, [dayFrom(7)]), /already done/, 'days for a done idea');
  });

  await test('any member can stop the asking, which clears everyone\'s days, and an outsider cannot', async () => {
    await as(db, zed, () => db.query(`delete from date_asks where idea_id = $1`, [golf]));
    eq((await kept(golf)).asked_by, ann);
    await as(db, di, () => db.query(`delete from date_asks where idea_id = $1`, [golf]));
    eq(await kept(golf), { asked_by: null, days: {} });
    eq(await sent(), []);
    // And it can be asked again, by anyone.
    await save(cy, golf, [dayFrom(4)]);
    eq((await kept(golf)).asked_by, cy);
    eq(phones(await sent()), [phone('ann'), phone('bo'), phone('di')]);
  });

  await test('removing the idea takes the asking and the days with it', async () => {
    const zoo = await addIdea(ann, 'Zoo');
    await save(ann, zoo, [dayFrom(7)]);
    await as(db, ann, () => db.query(`delete from ideas where id = $1`, [zoo]));
    eq(await rows(db, `select 1 from date_asks where idea_id = $1`, [zoo]), []);
    eq(await rows(db, `select 1 from free_days where idea_id = $1`, [zoo]), []);
    await sent();
  });

  await test('someone who leaves the group takes their days with them', async () => {
    await save(di, golf, [dayFrom(4)]);
    await as(db, di, () => db.query(`delete from group_members where group_id = $1 and user_id = $2`, [group, di]));
    eq(Object.keys((await kept(golf)).days), ['Cy']);
    await as(db, di, () => db.query(`select join_group($1)`, [code]));
    await sent();
  });

  await test('what sent a notification before still sends the same one', async () => {
    const sushi = await addIdea(ann, 'Sushi');
    await as(db, bo, () => db.query(`insert into reactions (idea_id, group_id, user_id, emoji) values ($1, $2, $3, '👍')`, [sushi, group, bo]));
    let pushes = await sent();
    eq(pushes.map((p) => [p.to, p.body, p.data]), [[phone('ann'), 'Bo reacted 👍 to your idea: Sushi', { url: `/group/${group}` }]]);
    await as(db, bo, () => db.query(`insert into comments (idea_id, group_id, user_id, body) values ($1, $2, $3, 'Yes please')`, [sushi, group, bo]));
    pushes = await sent();
    eq(pushes.map((p) => [p.to, p.body, p.data]), [[phone('ann'), 'Bo commented on Sushi: Yes please', { url: `/group/${group}`, idea: sushi }]]);
    eq(await as(db, cy, async () => (await one(db, `select nudge_idea($1) as nudged`, [sushi])).nudged.length), 2);
    eq((await sent()).map((p) => p.body), ['Cy watered Sushi. Are you in?', 'Cy watered Sushi. Are you in?']);
  });

  await test('the app cannot send a notification of its own', async () => {
    await rejects(as(db, ann, () => db.query(`select push_send(array[$1::uuid], $2, 'Hi', 'there')`, [bo, group])), /permission denied/, 'the function from before');
    await rejects(as(db, ann, () => db.query(`select push_send(array[$1::uuid], $2, 'Hi', 'there', null, null, 'when')`, [bo, group])), /permission denied/, 'the new one');
  });

  await test('a notification that cannot be sent does not stop the days being saved', async () => {
    const walk = await addIdea(ann, 'Walk');
    await db.exec(`set test.net_broken = 'on'`);
    try {
      await save(ann, walk, [dayFrom(7)]);
      await as(db, bo, () => db.query(`update ideas set planned_for = '2030-06-15 19:00+00' where id = $1`, [walk]));
    } finally {
      await db.exec(`set test.net_broken = 'off'`);
    }
    eq((await one(db, `select planned_for is not null as planned from ideas where id = $1`, [walk])).planned, true);
    eq(await kept(walk), { asked_by: null, days: {} });
    eq(await sent(), []);
  });

  if (live) {
    await test('the two new tables tell everyone with the group open that something changed', async () => {
      const told = await rows(db, `select tgrelid::regclass::text as on_table from pg_trigger where tgname = 'tell_group' and tgrelid in ('public.date_asks'::regclass, 'public.free_days'::regclass) order by 1`);
      eq(told.map((t) => t.on_table), ['date_asks', 'free_days']);
    });
  }

  await test('running the update a second time changes nothing', async () => {
    await saveTimes(cy, golf, [[dayFrom(4), 1080, 1320], [dayFrom(9), 0, 1440]]);
    await sent();
    const before = await kept(golf);
    await db.exec(fs.readFileSync(path.join(REPO, 'supabase/updates', FIND_A_DAY), 'utf8'));
    eq(await kept(golf), before);
    eq(await timesOf(golf, 'Cy'), [[dayFrom(4), 1080, 1320], [dayFrom(9), 0, 1440]]);
    await save(bo, golf, [dayFrom(4)]);
    // The idea was renamed further up, and Cy is the one asking now.
    eq((await sent()).map((p) => [p.to, p.body]), [[phone('cy'), 'Bo said when they are free for Crazy golf']]);
  });
}

console.log('\nFind a day: over the earlier drafts');

await test('running it brings that database up to this one, and every day already saved becomes a whole day', async () => {
  const db = await freshDb([...BEFORE, FIND_A_DAY]);
  const ann = await newUser(db, 'Ann');
  const bo = await newUser(db, 'Bo');
  const group = await as(db, ann, async () => (await one(db, `select create_group('Friends', 'sky', array['Food']) as id`)).id);
  const { invite_code: code } = await one(db, `select invite_code from groups where id = $1`, [group]);
  await as(db, bo, () => db.query(`select join_group($1)`, [code]));
  const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);
  const golf = await as(db, ann, async () => (await one(db, `insert into ideas (group_id, list_id, title, added_by) values ($1, $2, 'Mini golf', $3) returning id`, [group, list, ann])).id);
  // Back to the shape the first draft left: no times, and a function that takes days alone.
  await db.exec(`
    alter table public.free_days drop constraint free_days_times_match;
    alter table public.free_days drop column starts, drop column ends;
    drop function public.save_free_times(uuid, date[], int[], int[]);
    create function public.save_free_days(p_idea uuid, p_days date[]) returns void language sql as 'select null::void';
  `);
  await db.query(`insert into date_asks (idea_id, group_id, asked_by) values ($1, $2, $3)`, [golf, group, ann]);
  await db.query(`insert into free_days (idea_id, group_id, user_id, days) values ($1, $2, $3, $4::date[]), ($1, $2, $5, '{}')`, [golf, group, ann, [dayFrom(3), dayFrom(4)], bo]);

  await db.exec(fs.readFileSync(path.join(REPO, 'supabase/updates', FIND_A_DAY), 'utf8'));

  const saved = await rows(db, `select p.name, f.days::text[] as days, f.starts, f.ends from free_days f join profiles p on p.id = f.user_id order by p.name`);
  eq(saved, [
    { name: 'Ann', days: [dayFrom(3), dayFrom(4)], starts: [0, 0], ends: [1440, 1440] },
    { name: 'Bo', days: [], starts: [], ends: [] },
  ]);
  eq(await rows(db, `select 1 from pg_proc where proname = 'save_free_days'`), [], 'the function that took days alone is gone');
  await as(db, bo, () => db.query(`select save_free_times($1, $2::date[], '{1080}', '{1320}')`, [golf, [dayFrom(4)]]));
  eq(await one(db, `select days::text[] as days, starts, ends from free_days where user_id = $1`, [bo]), { days: [dayFrom(4)], starts: [1080], ends: [1320] });
});

await test('the second draft, which kept one stretch for a day, is brought up too, and its function goes', async () => {
  const db = await freshDb([...BEFORE, FIND_A_DAY]);
  const ann = await newUser(db, 'Ann');
  const group = await as(db, ann, async () => (await one(db, `select create_group('Friends', 'sky', array['Food']) as id`)).id);
  const { id: list } = await one(db, `select id from lists where group_id = $1`, [group]);
  const golf = await as(db, ann, async () => (await one(db, `insert into ideas (group_id, list_id, title, added_by) values ($1, $2, 'Mini golf', $3) returning id`, [group, list, ann])).id);
  await db.exec(`
    drop function public.save_free_times(uuid, date[], int[], int[]);
    create function public.save_free_days(p_idea uuid, p_days date[], p_starts int[] default null, p_ends int[] default null) returns void language sql as 'select null::void';
  `);
  await db.query(`insert into date_asks (idea_id, group_id, asked_by) values ($1, $2, $3)`, [golf, group, ann]);
  await db.query(`insert into free_days (idea_id, group_id, user_id, days, starts, ends) values ($1, $2, $3, $4::date[], '{780}', '{1320}')`, [golf, group, ann, [dayFrom(3)]]);

  await db.exec(fs.readFileSync(path.join(REPO, 'supabase/updates', FIND_A_DAY), 'utf8'));

  eq(await one(db, `select days::text[] as days, starts, ends from free_days where user_id = $1`, [ann]), { days: [dayFrom(3)], starts: [780], ends: [1320] }, 'what was saved is as it was');
  eq(await rows(db, `select 1 from pg_proc where proname = 'save_free_days'`), [], 'the function that kept one stretch for a day is gone');
  await as(db, ann, () => db.query(`select save_free_times($1, $2::date[], '{780,1080}', '{900,1320}')`, [golf, [dayFrom(3), dayFrom(3)]]));
  eq(await one(db, `select days::text[] as days, starts, ends from free_days where user_id = $1`, [ann]), { days: [dayFrom(3), dayFrom(3)], starts: [780, 1080], ends: [900, 1320] });
});

console.log('\nFind a day: what has to be run first');

await test('it says which update is missing', async () => {
  await rejects(freshDb([FIND_A_DAY]), /Run update 001/, 'with nothing before it');
  await rejects(freshDb(['001-push-notifications.sql', FIND_A_DAY]), /Run update 010/, 'with only push notifications');
  await rejects(freshDb(['001-push-notifications.sql', '003-comments.sql', '010-notification-polish.sql', FIND_A_DAY]), /Run update 024/, 'without nudges');
});
