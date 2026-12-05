-- SomeDaisy update 037: more kinds of daily board
--
-- Before running: run update 036 (the daily board tells people) first. Then paste this whole file
-- into the Supabase SQL editor and run it once. It is safe to run again. If update 035 or 036 is
-- ever run again, run this file again after it: each of them puts back an older copy of the
-- function that saves an entry.
--
-- What it is for: a daily board asked for "a tick" or "a score", and a score was a number where
-- the highest won. That fits some games and not others. In golf the lowest wins. In Wordle the
-- score is how many tries it took out of six, or that it was not got at all.
--
-- A board is now one of four kinds, kept in ideas.daily:
--   * 'tick'   Check-in: did it that day or not. As before.
--   * 'score'  Highest score wins: a number each day. As before.
--   * 'low'    Lowest score wins: a number each day. New.
--   * 'tries'  Fewest tries: how many tries it took, from 1 up to a most (6 unless the plan says
--              otherwise), or a miss. New.
--
-- What it adds:
--   * ideas.daily_max: the most tries a "fewest tries" board allows, from 2 to 20. Empty means 6.
--   * check_ins.missed: true for an entry that says it was not got that day. It has no score.
--   * save_check_in takes one more thing, p_missed, and checks an entry against its board's kind:
--     a whole number of tries within the most allowed, or a miss, for "fewest tries".
--   * The notifications of update 036 say the right thing for each kind, and a check-in is now
--     called that: "Sam checked in today for 10,000 steps".
--
-- Who is ahead is worked out by the app, not here: the database keeps what each person entered.
--
-- What stays as it was: every board that exists, every entry on it, and every rule about when an
-- entry can be saved. A copy of the app from before this update still saves entries on the two
-- kinds it knows, and shows no board for the two it does not.

do $$
begin
  if to_regclass('public.check_in_reminders') is null then
    raise exception 'Run update 036 (the daily board tells people) first';
  end if;
end;
$$;

-- ---------- Columns ----------

alter table public.ideas drop constraint if exists ideas_daily_kind;
alter table public.ideas add constraint ideas_daily_kind check (daily is null or daily in ('tick', 'score', 'low', 'tries'));

alter table public.ideas add column if not exists daily_max int;
alter table public.ideas drop constraint if exists ideas_daily_max;
alter table public.ideas add constraint ideas_daily_max check (daily_max is null or daily_max between 2 and 20);

alter table public.check_ins add column if not exists missed boolean not null default false;
alter table public.check_ins drop constraint if exists check_ins_missed_has_no_score;
alter table public.check_ins add constraint check_ins_missed_has_no_score check (not (missed and score is not null));

-- ---------- Saving an entry ----------

-- The function from update 036 took five things. This one takes six, so the older one goes: with
-- both there, the database could not tell which one an app meant.
drop function if exists public.save_check_in(uuid, date, date, numeric, text);

-- Save the signed-in person's entry for one day, in place of any they saved for it before.
-- p_today is today on their own calendar. p_score is the number, for the kinds that have one.
-- p_missed says it was not got that day, on a "fewest tries" board.
create or replace function public.save_check_in(
  p_idea uuid,
  p_day date,
  p_today date,
  p_score numeric default null,
  p_note text default null,
  p_missed boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  idea ideas := open_board(p_idea);
  kept_score numeric;
  kept_missed boolean := false;
  kept_note text := nullif(left(btrim(coalesce(p_note, '')), 200), '');
  most int;
  was_there boolean;
  my_name text;
  day_words text := to_char(p_day, 'Dy FMDD Mon');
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

  if idea.daily in ('score', 'low') then
    if p_score is null or p_score = 'NaN'::numeric or abs(p_score) > 1000000000 then
      raise exception 'Enter a number for the score';
    end if;
    -- Two decimal places at most, and no noughts after the point: 300, not 300.00.
    kept_score := trim_scale(round(p_score, 2));
  elsif idea.daily = 'tries' then
    most := coalesce(idea.daily_max, 6);
    if coalesce(p_missed, false) then
      kept_missed := true;
    elsif p_score is null or p_score = 'NaN'::numeric or p_score <> trunc(p_score) or p_score < 1 or p_score > most then
      raise exception 'Say how many tries it took, from 1 to %', most;
    else
      kept_score := trunc(p_score);
    end if;
  end if;

  was_there := exists (select 1 from check_ins c where c.idea_id = p_idea and c.user_id = me and c.day = p_day);

  insert into check_ins (idea_id, group_id, user_id, day, logged_on, score, missed, note)
  values (p_idea, idea.group_id, me, p_day, p_today, kept_score, kept_missed, kept_note)
  on conflict (idea_id, user_id, day) do update
    set score = excluded.score,
        missed = excluded.missed,
        note = excluded.note,
        -- The day it was first saved on stands. A changed entry says when it was changed.
        edited_at = case
          when check_ins.score is distinct from excluded.score or check_ins.missed is distinct from excluded.missed then now()
          else check_ins.edited_at
        end;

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
      when idea.daily in ('score', 'low') and p_day = p_today then my_name || ' added today''s score for ' || idea.title || ': ' || kept_score::text
      when idea.daily in ('score', 'low') then my_name || ' filled in ' || day_words || ' for ' || idea.title || ': ' || kept_score::text
      when idea.daily = 'tries' and kept_missed and p_day = p_today then my_name || ' did not get ' || idea.title || ' today'
      when idea.daily = 'tries' and kept_missed then my_name || ' filled in ' || day_words || ' for ' || idea.title || ': a miss'
      when idea.daily = 'tries' and p_day = p_today then my_name || ' got ' || idea.title || ' in ' || kept_score::text || case when kept_score = 1 then ' try' else ' tries' end || ' today'
      when idea.daily = 'tries' then my_name || ' filled in ' || day_words || ' for ' || idea.title || ': ' || kept_score::text || case when kept_score = 1 then ' try' else ' tries' end
      when p_day = p_today then my_name || ' checked in today for ' || idea.title
      else my_name || ' checked in for ' || day_words || ' on ' || idea.title
    end,
    null,
    p_idea,
    'today'
  );
end;
$$;

revoke all on function public.save_check_in(uuid, date, date, numeric, text, boolean) from public, anon;
grant execute on function public.save_check_in(uuid, date, date, numeric, text, boolean) to authenticated;

-- ---------- The evening reminder ----------

-- The function from update 036, saying what each kind of board is waiting for.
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
          || case due.daily
               when 'tick' then 'check in if you did it today'
               when 'tries' then 'add how many tries it took today'
               else 'add today''s score'
             end,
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
