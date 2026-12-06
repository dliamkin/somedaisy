-- SomeDaisy update 036: the daily board tells people
--
-- Before running: run updates 032 (find a day) and 035 (daily board) first, and have "pg_cron"
-- turned on under Database > Extensions (update 001 already asked for it). Then paste this whole
-- file into the Supabase SQL editor and run it once. It is safe to run again.
--
-- What it is for: a daily board only works if people remember it. Until now nothing said that a
-- friend had added today's score, and nothing reminded anyone who had not added theirs.
--
-- What it adds, all switched off by "Nudges" on the Notifications page, and by muting the group:
--   * When someone adds their entry for a day, everyone else in the group is told, with the
--     score: "Sam added today's score for Krillion battle: 305". Only the first time an entry is
--     added for a day. Changing it afterwards stays quiet.
--   * At 8 in the evening, on each person's own clock, whoever has not added today's entry on a
--     board that is running is reminded, once. The clock is the time zone their phone gave when
--     notifications were turned on. A board that has not started, has passed its last day or is
--     marked as done reminds nobody.
--   * Tapping either opens the board with today's entry ready to add, and tapping the one about
--     a winner (update 035) now opens the board too. Older copies of the app open the idea's own
--     page instead, which leads to the board.
--   * check_in_reminders: which reminders have gone out, so each goes once. The app cannot read it.
--
-- It also takes the winner's name off an idea when its date is taken off. An idea put back on
-- its list to be done again starts without last time's winner.
--
-- What stays as it was: every other notification, word for word, and everything about what an
-- entry is and when it can be saved.

do $$
begin
  if to_regprocedure('public.push_send(uuid[], uuid, text, text, timestamptz, uuid, text)') is null then
    raise exception 'Run update 032 (find a day) first';
  end if;
  if to_regclass('public.check_ins') is null then
    raise exception 'Run update 035 (daily board) first';
  end if;
end;
$$;

-- ---------- Saving an entry, and telling the others ----------

-- The function from update 035 with one addition: the first time a person adds their entry for
-- a day, the rest of the group is told. Nothing else about it has changed.
create or replace function public.save_check_in(p_idea uuid, p_day date, p_today date, p_score numeric default null, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  idea ideas := open_board(p_idea);
  kept_score numeric;
  kept_note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
  was_there boolean;
  my_name text;
begin
  if p_today is null or p_today < current_date - 1 or p_today > current_date + 1 then
    raise exception 'The date on your phone looks wrong. Check it and try again';
  end if;
  if p_day is null or p_day > p_today then
    raise exception 'That day has not come yet';
  end if;
  if p_day < (idea.planned_for at time zone 'UTC')::date - 1 or p_day > (idea.planned_until at time zone 'UTC')::date + 1 then
    raise exception 'That day is not one of the days this lasts';
  end if;

  if idea.daily = 'score' then
    if p_score is null or p_score = 'NaN'::numeric or abs(p_score) > 1000000000 then
      raise exception 'Enter a number for the score';
    end if;
    -- Two decimal places at most, and no noughts after the point: 300, not 300.00.
    kept_score := trim_scale(round(p_score, 2));
  end if;

  was_there := exists (select 1 from check_ins c where c.idea_id = p_idea and c.user_id = me and c.day = p_day);

  insert into check_ins (idea_id, group_id, user_id, day, logged_on, score, note)
  values (p_idea, idea.group_id, me, p_day, p_today, kept_score, kept_note)
  on conflict (idea_id, user_id, day) do update
    set score = excluded.score,
        note = excluded.note,
        -- The day it was first saved on stands. A changed score says when it was changed.
        edited_at = case when check_ins.score is distinct from excluded.score then now() else check_ins.edited_at end;

  -- Only the first time. Changing an entry afterwards stays quiet.
  if was_there then
    return;
  end if;
  my_name := coalesce((select name from profiles where id = me), 'Someone');
  -- push_send keeps its own failures to itself, so nothing here can undo the entry.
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
    case
      when idea.daily = 'score' and p_day = p_today then my_name || ' added today''s score for ' || idea.title || ': ' || kept_score::text
      when idea.daily = 'score' then my_name || ' filled in ' || to_char(p_day, 'Dy FMDD Mon') || ' for ' || idea.title || ': ' || kept_score::text
      when p_day = p_today then my_name || ' ticked today for ' || idea.title
      else my_name || ' ticked ' || to_char(p_day, 'Dy FMDD Mon') || ' for ' || idea.title
    end,
    null,
    p_idea,
    'today'
  );
end;
$$;

revoke all on function public.save_check_in(uuid, date, date, numeric, text) from public, anon;
grant execute on function public.save_check_in(uuid, date, date, numeric, text) to authenticated;

-- ---------- The winner's push opens the board ----------

-- The function from update 035, with the board named as the page to open.
create or replace function public.tell_winner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  caller_name text;
  winner_name text;
begin
  if new.winner is null or new.winner is not distinct from old.winner then
    return new;
  end if;
  caller_name := coalesce((select name from profiles where id = caller), 'Someone');
  winner_name := coalesce((select name from profiles where id = new.winner), 'Someone');
  perform push_send(
    array(
      select m.user_id
        from group_members m
       where m.group_id = new.group_id
         and m.user_id is distinct from caller
         and not exists (select 1 from notification_settings s where s.user_id = m.user_id and not s.nudges)
    ),
    new.group_id,
    (select name from groups where id = new.group_id),
    case when new.winner is not distinct from caller
      then caller_name || ' claimed the win for ' || new.title
      else caller_name || ' named ' || winner_name || ' the winner of ' || new.title
    end,
    null,
    new.id,
    'board'
  );
  return new;
exception when others then
  raise warning 'SomeDaisy could not tell the group about a winner: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.tell_winner() from public, anon, authenticated;

-- ---------- The evening reminder ----------

create table if not exists public.check_in_reminders (
  idea_id uuid not null references public.ideas (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The day the reminder was about, as the person's own clock had it.
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (idea_id, user_id, day)
);

-- No access rules at all: the app can neither read this nor write to it. Only the function below does.
alter table public.check_in_reminders enable row level security;

-- A moment as a clock in the given time zone shows it. A time zone the database does not know,
-- or none at all, is read as UTC, so one phone with a strange setting cannot stop the reminders.
create or replace function public.phone_clock(p_at timestamptz, p_timezone text)
returns timestamp
language plpgsql
stable
set search_path = public
as $$
begin
  return p_at at time zone coalesce(nullif(btrim(p_timezone), ''), 'UTC');
exception when others then
  return p_at at time zone 'UTC';
end;
$$;

revoke all on function public.phone_clock(timestamptz, text) from public, anon, authenticated;

-- Remind everyone for whom it is now the hour given (8 in the evening unless said otherwise) and
-- who has not added today's entry on a board that is running. Each person is reminded once for
-- a board and a day. Returns how many reminders went out.
create or replace function public.send_board_reminders(p_hour int default 20)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  due record;
  sent int := 0;
begin
  for due in
    select i.id as idea_id, i.group_id, i.title, i.daily, g.name as group_name, m.user_id, z.today,
           z.today - phone_clock(i.planned_for, z.timezone)::date + 1 as day_number,
           phone_clock(i.planned_until, z.timezone)::date - phone_clock(i.planned_for, z.timezone)::date + 1 as days
      from ideas i
      join groups g on g.id = i.group_id
      join group_members m on m.group_id = i.group_id
      -- The person's clock: the time zone of one of their phones, the same one every time.
      join lateral (
        select t.timezone, phone_clock(now(), t.timezone)::date as today, extract(hour from phone_clock(now(), t.timezone))::int as hour
          from push_tokens t
         where t.user_id = m.user_id
         order by t.token
         limit 1
      ) z on true
     where i.daily is not null
       and i.done_at is null
       and i.planned_until is not null
       -- It has started, and its last day has not gone, on that clock.
       and i.planned_for <= now()
       and z.today <= phone_clock(i.planned_until, z.timezone)::date
       and z.hour = p_hour
       and not exists (select 1 from notification_settings s where s.user_id = m.user_id and not s.nudges)
       and not exists (select 1 from check_ins c where c.idea_id = i.id and c.user_id = m.user_id and c.day = z.today)
       and not exists (select 1 from check_in_reminders r where r.idea_id = i.id and r.user_id = m.user_id and r.day = z.today)
     order by i.id, m.user_id
  loop
    insert into check_in_reminders (idea_id, user_id, day) values (due.idea_id, due.user_id, due.today)
    on conflict do nothing;
    if found then
      perform push_send(
        array[due.user_id],
        due.group_id,
        due.group_name,
        due.title || ', day ' || due.day_number || ' of ' || due.days || ': '
          || case when due.daily = 'score' then 'add today''s score' else 'tick today if you did it' end,
        null,
        due.idea_id,
        'today'
      );
      sent := sent + 1;
    end if;
  end loop;
  return sent;
end;
$$;

revoke all on function public.send_board_reminders(int) from public, anon, authenticated;

-- Look every ten minutes, so the reminder arrives in the first minutes of the hour. Skipped,
-- with a notice, when pg_cron is not turned on.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('somedaisy-board-reminders', '*/10 * * * *', 'select public.send_board_reminders()');
  else
    raise notice 'pg_cron is not turned on, so the evening reminder is not scheduled. Turn it on and run this file again.';
  end if;
end;
$$;

-- ---------- A winner goes with the date ----------

-- An idea whose date is taken off is no longer a plan that anyone has won. This is what makes
-- something put back on its list to be done again start afresh.
create or replace function public.forget_winner()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.planned_for is null and old.planned_for is not null then
    new.winner := null;
    new.winner_by := null;
    new.winner_at := null;
  end if;
  return new;
end;
$$;

revoke all on function public.forget_winner() from public, anon, authenticated;

drop trigger if exists forget_winner on public.ideas;
create trigger forget_winner
  before update of planned_for on public.ideas
  for each row execute function public.forget_winner();
