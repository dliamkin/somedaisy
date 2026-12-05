-- SomeDaisy update 035: a daily board for plans that last several days
--
-- Before running: run updates 001 (push notifications), 010 (notification polish), 024 (nudges)
-- and 034 (plans that last more than a day) first. Then paste this whole file into the Supabase
-- SQL editor and run it once. It is safe to run again. For entries to show up on other people's
-- screens as they are saved, run update 016 (live updates) before this one; without it they show
-- within 20 seconds.
--
-- What it is for: a plan that lasts several days can ask each person for something every day. A
-- tick ("I did today's") or a score ("305 today"). It is for a week-long challenge between
-- friends, which until now was kept as comments under the idea, each written its own way.
--
-- What it adds:
--   * ideas.daily: what the plan asks for each day: 'tick', 'score', or empty for nothing.
--   * check_ins: each person's entry for each day. One for a person and a day at most, so saving
--     again changes it. An entry belongs to the day it is for, not the moment it was saved:
--     someone who forgot Saturday fills Saturday in on Sunday. The entry keeps the day it was
--     first saved on (`logged_on`, as its writer's own calendar had it) so a late one can be
--     marked as late, and when its score was last changed (`edited_at`).
--   * save_check_in and remove_check_in: the only ways an entry is written, and only ever the
--     entry of the person calling. A day that has not come yet is refused. So is any day once
--     the board is closed: that is when the plan is marked as done, or two days after its last day.
--   * ideas.winner, winner_by and winner_at: anyone in the group can name the winner, and anyone
--     can name someone else instead or take the name off. The database writes who named them and
--     when itself. Everyone else in the group is told, unless they have "Nudges" switched off on
--     the Notifications page.
--
-- What it leaves alone: an entry is only an entry. It earns no points. The plan is still
-- finished with "We did it!", which earns its points once.
--
-- Days here are calendar days with no time zone, as each person saw them on their own phone, the
-- same as the days in update 032. The database allows a day either side of its own date for
-- phones whose clocks are ahead of it or behind.

do $$
begin
  if to_regprocedure('public.push_send(uuid[], uuid, text, text, timestamptz, uuid)') is null then
    raise exception 'Run updates 001 (push notifications) and 010 (notification polish) first';
  end if;
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'notification_settings' and column_name = 'nudges'
  ) then
    raise exception 'Run update 024 (nudges) first';
  end if;
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'ideas' and column_name = 'planned_until'
  ) then
    raise exception 'Run update 034 (plans that last more than a day) first';
  end if;
end;
$$;

-- ---------- Columns and the table ----------

alter table public.ideas add column if not exists daily text;
alter table public.ideas drop constraint if exists ideas_daily_kind;
alter table public.ideas add constraint ideas_daily_kind check (daily is null or daily in ('tick', 'score'));

alter table public.ideas add column if not exists winner uuid references public.profiles (id) on delete set null;
alter table public.ideas add column if not exists winner_by uuid references public.profiles (id) on delete set null;
alter table public.ideas add column if not exists winner_at timestamptz;

create table if not exists public.check_ins (
  idea_id uuid not null references public.ideas (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The day the entry is for, and the day it was first saved on, both as its writer's calendar had them.
  day date not null,
  logged_on date not null,
  -- Empty for a tick.
  score numeric,
  note text check (note is null or char_length(note) between 1 and 200),
  created_at timestamptz not null default now(),
  -- When the score was last changed after it was first saved. Empty if it never was.
  edited_at timestamptz,
  primary key (idea_id, user_id, day)
);

create index if not exists check_ins_group_idx on public.check_ins (group_id);

-- ---------- Access rules ----------

alter table public.check_ins enable row level security;

-- Members see each other's entries. Nobody writes them directly: the two functions below do.
drop policy if exists "check_ins_select" on public.check_ins;
create policy "check_ins_select" on public.check_ins for select to authenticated
  using (public.is_member(group_id));

-- ---------- Saving an entry ----------

-- The idea a person is writing an entry for, checked: it is in one of their groups, it keeps a
-- daily board, and the board is still open. Raises otherwise.
create or replace function public.open_board(p_idea uuid)
returns public.ideas
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  idea ideas;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  select * into idea from ideas i where i.id = p_idea;
  -- The same answer whether the idea is not there or is in someone else's group.
  if not found or not exists (select 1 from group_members where group_id = idea.group_id and user_id = me) then
    raise exception 'That idea is not in one of your groups';
  end if;
  if idea.daily is null or idea.planned_for is null or idea.planned_until is null then
    raise exception 'That idea has no daily board';
  end if;
  -- Closed once it is marked as done, or two days after its last day. One more day is allowed
  -- here for a phone whose calendar is a day behind the database's.
  if idea.done_at is not null or current_date > (idea.planned_until at time zone 'UTC')::date + 3 then
    raise exception 'That board is closed';
  end if;
  return idea;
end;
$$;

revoke all on function public.open_board(uuid) from public, anon, authenticated;

-- Save the signed-in person's entry for one day, in place of any they saved for it before.
-- p_today is today on their own calendar, which is how the database knows whether p_day has come
-- yet for them, and whether the entry is late.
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

  insert into check_ins (idea_id, group_id, user_id, day, logged_on, score, note)
  values (p_idea, idea.group_id, me, p_day, p_today, kept_score, kept_note)
  on conflict (idea_id, user_id, day) do update
    set score = excluded.score,
        note = excluded.note,
        -- The day it was first saved on stands. A changed score says when it was changed.
        edited_at = case when check_ins.score is distinct from excluded.score then now() else check_ins.edited_at end;
end;
$$;

revoke all on function public.save_check_in(uuid, date, date, numeric, text) from public, anon;
grant execute on function public.save_check_in(uuid, date, date, numeric, text) to authenticated;

-- Take back the signed-in person's entry for one day. True when there was one.
create or replace function public.remove_check_in(p_idea uuid, p_day date)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  idea ideas := open_board(p_idea);
begin
  delete from check_ins where idea_id = p_idea and user_id = auth.uid() and day = p_day;
  return found;
end;
$$;

revoke all on function public.remove_check_in(uuid, date) from public, anon;
grant execute on function public.remove_check_in(uuid, date) to authenticated;

-- ---------- Naming the winner ----------

-- Any member can change an idea, so any member can name its winner, name someone else, or take
-- the name off. This runs before that is saved and writes who named them and when, so nobody
-- can name a winner in someone else's name.
create or replace function public.stamp_winner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.winner is null then
    new.winner_by := null;
    new.winner_at := null;
  elsif tg_op = 'UPDATE' and new.winner is not distinct from old.winner then
    -- The same winner as before: who named them, and when, stand. The name of whoever did can
    -- still be emptied, which is what happens when that person's account is deleted.
    new.winner_at := old.winner_at;
    if new.winner_by is not null then
      new.winner_by := old.winner_by;
    end if;
  else
    if not exists (select 1 from group_members m where m.group_id = new.group_id and m.user_id = new.winner) then
      raise exception 'The winner has to be someone in the group';
    end if;
    new.winner_by := coalesce(auth.uid(), new.winner_by);
    new.winner_at := now();
  end if;
  return new;
end;
$$;

revoke all on function public.stamp_winner() from public, anon, authenticated;

drop trigger if exists stamp_winner on public.ideas;
create trigger stamp_winner
  before insert or update of winner, winner_by, winner_at on public.ideas
  for each row execute function public.stamp_winner();

-- Once a winner is named, or a different one, the rest of the group is told. Nothing here can
-- undo the change to the idea: whatever goes wrong, the winner is still saved.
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
    new.id
  );
  return new;
exception when others then
  raise warning 'SomeDaisy could not tell the group about a winner: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.tell_winner() from public, anon, authenticated;

drop trigger if exists tell_winner on public.ideas;
create trigger tell_winner
  after update of winner on public.ideas
  for each row execute function public.tell_winner();

-- ---------- When someone leaves ----------

-- Someone left a group, or was taken out of it: their entries there go with them, and they are
-- no longer the winner of anything in it.
create or replace function public.forget_check_ins()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from check_ins where group_id = old.group_id and user_id = old.user_id;
  update ideas set winner = null where group_id = old.group_id and winner = old.user_id;
  return old;
end;
$$;

revoke all on function public.forget_check_ins() from public, anon, authenticated;

drop trigger if exists forget_check_ins on public.group_members;
create trigger forget_check_ins
  after delete on public.group_members
  for each row execute function public.forget_check_ins();

-- ---------- Live updates ----------

-- The "something changed" signal from update 016, for the new table, so an entry someone saves
-- shows up on the others' boards straight away. Skipped when that update has not been run; run
-- this file again after it.
do $$
begin
  if to_regprocedure('public.tell_group()') is not null then
    drop trigger if exists tell_group on public.check_ins;
    create trigger tell_group after insert or update or delete on public.check_ins for each row execute function public.tell_group();
  else
    raise notice 'Update 016 (live updates) has not been run, so saved entries reach other screens within 20 seconds. Run it, then run this file again.';
  end if;
end;
$$;
