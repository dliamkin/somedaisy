-- SomeDaisy update 032: find a day that suits everyone
--
-- Before running: run updates 001 (push notifications), 003 (comments), 010 (notification polish)
-- and 024 (nudges) first. Then paste this whole file into the Supabase SQL editor and run it once.
-- It is safe to run again, and running it again is also how a database that ran an earlier draft
-- of it (one that kept days without times, or one stretch of time for a day at most) is brought
-- up to this one. For the days to show up on
-- other people's screens as they are saved, run update 016 (live updates) before this one;
-- without it they show within 20 seconds.
--
-- What it is for: settling on a day used to mean asking round, "does Saturday work for you? No?
-- What about Sunday?". Now one person asks the whole group at once. Everyone says when they are
-- free, day by day: all day, or as one or more stretches of the day. The calendar shades each day
-- by how many people can make it together, and whoever is planning picks the day and the time
-- from that.
--
-- What it adds:
--   * date_asks: the ideas a group is finding a day for, and who asked. One at most for an idea.
--   * free_days: each person's answer, as the list of stretches they are free: the day of each
--     and, beside it, when it starts and ends. A day with two stretches is there twice. Someone
--     who is free on none of the days still has an answer: an empty list.
--   * save_free_times: saves the signed-in person's days and times for an idea. The first person
--     to do so for an idea is the one asking.
--   * Three notifications, all switched off by "Nudges" on the Notifications page:
--       - to everyone else in the group, when someone starts asking;
--       - to the person who asked, the first time each other person answers;
--       - to everyone who took part, when a day is picked.
--     Tapping either of the first two opens the calendar for that idea. Older copies of the app
--     open the idea's own page instead.
--
-- When the asking ends: when the idea is given a date, or a different date, or is marked as done,
-- or when anyone in the group chooses "Stop asking". The answers go with it.
--
-- What stays as it was: every notification from the earlier updates, word for word.

do $$
begin
  if to_regclass('public.notification_settings') is null then
    raise exception 'Run update 001 (push notifications) first';
  end if;
  if to_regprocedure('public.push_send(uuid[], uuid, text, text, timestamptz, uuid)') is null then
    raise exception 'Run update 010 (notification polish) first';
  end if;
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'notification_settings' and column_name = 'nudges'
  ) then
    raise exception 'Run update 024 (nudges) first';
  end if;
end;
$$;

-- ---------- Tables ----------

create table if not exists public.date_asks (
  idea_id uuid primary key references public.ideas (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  asked_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.free_days (
  idea_id uuid not null references public.date_asks (idea_id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- One place in these three lists for each stretch of time the person is free. `days` has the
  -- calendar day of each, as the person saw it on their own calendar, so a day with two stretches
  -- is there twice. `starts` and `ends` have when each begins and ends, as minutes after midnight
  -- on the clock that day. 0 to 1440 is the whole day. A time on the clock, and so no time zone.
  days date[] not null default '{}' check (cardinality(days) <= 366),
  starts int[] not null default '{}',
  ends int[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);

-- An earlier draft of this update kept days without times. Where that one was run, the two lists
-- are added here, and every day already saved becomes a whole day, which is what it meant.
alter table public.free_days add column if not exists starts int[];
alter table public.free_days add column if not exists ends int[];

update public.free_days
   set starts = array(select 0 from unnest(days)),
       ends = array(select 1440 from unnest(days))
 where starts is null
    or ends is null
    or cardinality(starts) <> cardinality(days)
    or cardinality(ends) <> cardinality(days);

alter table public.free_days
  alter column starts set default '{}',
  alter column starts set not null,
  alter column ends set default '{}',
  alter column ends set not null;

alter table public.free_days drop constraint if exists free_days_times_match;
alter table public.free_days add constraint free_days_times_match
  check (cardinality(starts) = cardinality(days) and cardinality(ends) = cardinality(days));

create index if not exists date_asks_group_idx on public.date_asks (group_id);
create index if not exists free_days_group_idx on public.free_days (group_id);

-- ---------- Access rules ----------

alter table public.date_asks enable row level security;
alter table public.free_days enable row level security;

-- Members see what their group is finding a day for, and any of them can stop the asking, the
-- same way any of them can change an idea or remove it. Starting to ask goes through
-- save_free_times, below.
drop policy if exists "date_asks_select" on public.date_asks;
create policy "date_asks_select" on public.date_asks for select to authenticated
  using (public.is_member(group_id));

drop policy if exists "date_asks_delete" on public.date_asks;
create policy "date_asks_delete" on public.date_asks for delete to authenticated
  using (public.is_member(group_id));

-- Members see each other's days. Nobody writes them directly: save_free_times does, and only
-- ever the days of the person calling it.
drop policy if exists "free_days_select" on public.free_days;
create policy "free_days_select" on public.free_days for select to authenticated
  using (public.is_member(group_id));

-- ---------- Sending ----------

-- A day as a person would say it, in the given time zone: "Sat 12 Dec".
create or replace function public.push_day(p_at timestamptz, p_timezone text)
returns text
language sql
stable
set search_path = public
as $$
  select to_char(p_at at time zone p_timezone, 'Dy FMDD Mon');
$$;

-- The function from update 010 with two additions. p_page (when given) travels with the push,
-- so the app can open a page other than the idea's comments. And "{day}" in p_body becomes the
-- day of p_at in each phone's time zone, the way "{time}" becomes its time.
--
-- It is a second function beside the one from update 010, not a replacement for it: it takes
-- seven things and that one takes up to six, so everything that already sends a push carries on
-- calling the old one. The old one is turned into a call to this one just below.
create or replace function public.push_send(
  p_users uuid[],
  p_group uuid,
  p_title text,
  p_body text,
  p_at timestamptz,
  p_idea uuid,
  p_page text
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  messages jsonb;
  batch jsonb;
  total int;
  start_at int := 0;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', left(p_title, 120),
           'body', left(
             replace(
               replace(p_body, '{time}', coalesce(push_time(p_at, t.timezone), '')),
               '{day}', coalesce(push_day(p_at, t.timezone), '')),
             240),
           'sound', 'default',
           'channelId', 'default',
           'data', jsonb_strip_nulls(jsonb_build_object('url', '/group/' || p_group::text, 'idea', p_idea::text, 'page', p_page))
         ) order by t.token), '[]'::jsonb)
    into messages
    from push_tokens t
   where t.user_id = any (p_users)
     and not exists (
           select 1 from group_members m
            where m.group_id = p_group and m.user_id = t.user_id and m.muted
         );

  total := jsonb_array_length(messages);

  -- Expo accepts at most 100 messages in one request.
  while start_at < total loop
    select jsonb_agg(elem order by ord)
      into batch
      from jsonb_array_elements(messages) with ordinality as x (elem, ord)
     where ord > start_at and ord <= start_at + 100;

    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := batch,
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
    );
    start_at := start_at + 100;
  end loop;

  return total;
exception when others then
  raise warning 'SomeDaisy push not sent: %', sqlerrm;
  return 0;
end;
$$;

-- The function every earlier update calls. It sends exactly what it sent before.
create or replace function public.push_send(
  p_users uuid[],
  p_group uuid,
  p_title text,
  p_body text,
  p_at timestamptz default null,
  p_idea uuid default null
)
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  return public.push_send(p_users, p_group, p_title, p_body, p_at, p_idea, null::text);
end;
$$;

-- Only the database itself sends pushes; the app cannot call either.
revoke all on function public.push_send(uuid[], uuid, text, text, timestamptz, uuid, text) from public, anon, authenticated;
revoke all on function public.push_send(uuid[], uuid, text, text, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.push_day(timestamptz, text) from public, anon, authenticated;

-- ---------- Saving your days ----------

-- Save when the signed-in person is free for an idea, in place of anything they saved before.
-- Each stretch of time has one place in the three lists: its day in p_days, and when it starts
-- and ends in p_starts and p_ends, as minutes after midnight. A day can be given more than once,
-- for more than one stretch. A day with nothing at its place in p_starts and p_ends is a whole
-- day, so leaving both lists out marks every day as free all day.
-- If nobody has asked about this idea yet, this is the asking, and everyone else in the group is
-- told. Otherwise it is an answer, and the person who asked is told the first time.

-- The earlier drafts' functions. The first took days alone, and the second kept one stretch for
-- a day at most, so an app that sends several would have lost all but one without being told.
-- With them gone, an app that is ahead of the database is told the update is missing instead.
drop function if exists public.save_free_days(uuid, date[]);
drop function if exists public.save_free_days(uuid, date[], int[], int[]);

create or replace function public.save_free_times(p_idea uuid, p_days date[], p_starts int[] default null, p_ends int[] default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  idea record;
  kept date[];
  kept_starts int[];
  kept_ends int[];
  started boolean;
  asker uuid;
  first_answer boolean;
  my_name text;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;

  select i.group_id, i.title, i.done_at into idea from ideas i where i.id = p_idea;
  -- The same answer whether the idea is not there or is in someone else's group.
  if not found or not exists (select 1 from group_members where group_id = idea.group_id and user_id = me) then
    raise exception 'That idea is not in one of your groups';
  end if;
  if idea.done_at is not null then
    raise exception 'That idea is already done';
  end if;

  -- Each stretch once, in order of its day and then its start. Days that have passed are
  -- dropped. "Yesterday" is kept, since it can still be today for someone whose clock is behind
  -- the database's. Times are held within the day, and a stretch whose end is not after its start
  -- is dropped. Stretches of one day that overlap are kept as they were given: whoever reads them
  -- counts the time once.
  select coalesce(array_agg(t.d order by t.d, t.s, t.e), '{}'),
         coalesce(array_agg(t.s order by t.d, t.s, t.e), '{}'),
         coalesce(array_agg(t.e order by t.d, t.s, t.e), '{}')
    into kept, kept_starts, kept_ends
    from (
      select distinct
             u.d,
             greatest(coalesce(u.s, 0), 0) as s,
             least(coalesce(u.e, 1440), 1440) as e
        from unnest(coalesce(p_days, '{}'::date[]), coalesce(p_starts, '{}'::int[]), coalesce(p_ends, '{}'::int[])) as u (d, s, e)
       where u.d is not null
         and u.d >= current_date - 1
         and greatest(coalesce(u.s, 0), 0) < least(coalesce(u.e, 1440), 1440)
    ) t;
  if cardinality(kept) > 366 then
    raise exception 'That is too many days and times';
  end if;

  insert into date_asks (idea_id, group_id, asked_by)
  values (p_idea, idea.group_id, me)
  on conflict (idea_id) do nothing;
  started := found;

  select a.asked_by into asker from date_asks a where a.idea_id = p_idea;
  first_answer := not exists (select 1 from free_days f where f.idea_id = p_idea and f.user_id = me);

  insert into free_days (idea_id, group_id, user_id, days, starts, ends, updated_at)
  values (p_idea, idea.group_id, me, kept, kept_starts, kept_ends, now())
  on conflict (idea_id, user_id) do update
    set days = excluded.days, starts = excluded.starts, ends = excluded.ends, updated_at = now();

  my_name := coalesce((select name from profiles where id = me), 'Someone');

  if started then
    perform push_send(
      array(
        select m.user_id
          from group_members m
         where m.group_id = idea.group_id
           and m.user_id <> me
           and not exists (select 1 from notification_settings s where s.user_id = m.user_id and not s.nudges)
      ),
      idea.group_id,
      (select name from groups where id = idea.group_id),
      my_name || ' is finding a day for ' || idea.title || '. When are you free?',
      null,
      p_idea,
      'when'
    );
  elsif first_answer
    and asker is not null
    and asker <> me
    and exists (select 1 from group_members where group_id = idea.group_id and user_id = asker)
    and not exists (select 1 from notification_settings s where s.user_id = asker and not s.nudges)
  then
    -- Only the first time. Changing the days afterwards stays quiet.
    perform push_send(
      array[asker],
      idea.group_id,
      (select name from groups where id = idea.group_id),
      my_name || ' said when they are free for ' || idea.title,
      null,
      p_idea,
      'when'
    );
  end if;
end;
$$;

revoke all on function public.save_free_times(uuid, date[], int[], int[]) from public, anon;
grant execute on function public.save_free_times(uuid, date[], int[], int[]) to authenticated;

-- ---------- When the asking ends ----------

-- An idea was given a date, or a different one, or was marked as done: the question has its
-- answer, so the asking and everyone's days go. When it was a date, the people who took part
-- (whoever asked, and whoever answered) are told which day it is, except the one who picked it.
-- Nothing here can undo the change to the idea: whatever goes wrong, the date is still saved.
create or replace function public.close_date_ask()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  picker uuid := auth.uid();
  hearers uuid[];
begin
  if new.done_at is not null and old.done_at is null then
    delete from date_asks where idea_id = new.id;
    return new;
  end if;
  if new.planned_for is null or new.planned_for is not distinct from old.planned_for then
    return new;
  end if;

  -- Before the days go: who gave some, and who asked.
  select coalesce(array_agg(who.user_id), '{}')
    into hearers
    from (
      select f.user_id from free_days f where f.idea_id = new.id
      union
      select a.asked_by from date_asks a where a.idea_id = new.id and a.asked_by is not null
    ) who
   where who.user_id is distinct from picker
     and exists (select 1 from group_members m where m.group_id = new.group_id and m.user_id = who.user_id)
     and not exists (select 1 from notification_settings s where s.user_id = who.user_id and not s.nudges);

  delete from date_asks where idea_id = new.id;
  if not found then
    -- Nobody was asking about this idea: an ordinary date, which stays quiet as it always has.
    return new;
  end if;

  if cardinality(hearers) > 0 then
    perform push_send(
      hearers,
      new.group_id,
      (select name from groups where id = new.group_id),
      coalesce((select name from profiles where id = picker), 'Someone')
        || ' picked a day for ' || new.title || ': {day}, {time}',
      new.planned_for,
      new.id,
      null
    );
  end if;
  return new;
exception when others then
  raise warning 'SomeDaisy could not close the asking for an idea: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.close_date_ask() from public, anon, authenticated;

drop trigger if exists close_date_ask on public.ideas;
create trigger close_date_ask
  after update of planned_for, done_at on public.ideas
  for each row execute function public.close_date_ask();

-- Someone left a group, or was taken out of it: their days there go with them.
create or replace function public.forget_free_days()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from free_days where group_id = old.group_id and user_id = old.user_id;
  return old;
end;
$$;

revoke all on function public.forget_free_days() from public, anon, authenticated;

drop trigger if exists forget_free_days on public.group_members;
create trigger forget_free_days
  after delete on public.group_members
  for each row execute function public.forget_free_days();

-- ---------- Live updates ----------

-- The "something changed" signal from update 016, for the two new tables, so a day someone
-- saves shows up on the others' calendars straight away. Skipped when that update has not been
-- run; run this file again after it.
do $$
declare
  watched text;
begin
  if to_regprocedure('public.tell_group()') is not null then
    foreach watched in array array['date_asks', 'free_days']
    loop
      execute format('drop trigger if exists tell_group on public.%I', watched);
      execute format('create trigger tell_group after insert or update or delete on public.%I for each row execute function public.tell_group()', watched);
    end loop;
  else
    raise notice 'Update 016 (live updates) has not been run, so saved days reach other screens within 20 seconds. Run it, then run this file again.';
  end if;
end;
$$;
