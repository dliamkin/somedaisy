-- SomeDaisy update 033: checklists
--
-- Before running: run update 015 (list options) first. Then paste this whole file into the
-- Supabase SQL editor and run it once. It is safe to run again.
--
-- What it is for: until now a list was one of two kinds. "Things to do" gives its ideas a date,
-- and an idea with a date can be marked as done. "Just a list" keeps things, with no dates and
-- nothing to finish. This adds a third: a checklist, for shopping, packing or chores. It has no
-- dates, and each thing on it can be marked as done with one tap. What is done stays on the
-- list, under what is still to do, and anyone in the group can take the mark off again.
--
-- What it adds:
--   * lists.checks: whether the ideas on this list can be marked as done there. It starts turned
--     off, so every list made so far stays the kind it was. Any member of the group can change
--     it, the same as the other things a list asks for.
--   * ideas.checked_at and ideas.checked_by: when an idea was marked as done on its list, and
--     who by. Both empty means it is still to do.
--   * The database writes those two itself. The app only says "done" or "not done": the time is
--     the database's own clock and the person is whoever is signed in, so nobody can mark
--     something in someone else's name or at a made-up time. The first mark stands until it is
--     taken off: marking something that is already done changes nothing.
--
-- What it leaves alone: a mark here is only a mark. It earns no points and no stamp, sends no
-- notification, and the idea does not move to "Things we did". All of that still belongs to
-- "We did it!" on an idea with a date (ideas.done_at), which works exactly as before.
--
-- Turning a list back into another kind only changes what the app offers. Nothing is removed:
-- an idea that is already marked keeps its mark, and it can still be taken off.
--
-- A copy of the app from before this update shows a checklist as "Just a list": its ideas are
-- all there, without the marks.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'lists' and column_name = 'dates'
  ) then
    raise exception 'Run update 015 (list options) first';
  end if;
end;
$$;

-- ---------- Columns ----------

alter table public.lists add column if not exists checks boolean not null default false;

alter table public.ideas add column if not exists checked_at timestamptz;
-- Someone who deletes their account leaves the mark behind, with no name on it.
alter table public.ideas add column if not exists checked_by uuid references public.profiles (id) on delete set null;

-- ---------- Marking ----------

-- Runs before an idea is added, or before its mark is changed. No access rule is needed beyond
-- the ones ideas already have: any member of the group can change an idea, and nobody else can.
create or replace function public.stamp_idea_check()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.checked_at is null then
    -- Not done, or no longer done: there is nobody to name.
    new.checked_by := null;
  elsif tg_op = 'UPDATE' and old.checked_at is not null then
    -- Already done. The first mark stands, with its time and its person. The name can still be
    -- emptied, which is what happens when that person's account is deleted.
    new.checked_at := old.checked_at;
    if new.checked_by is not null then
      new.checked_by := old.checked_by;
    end if;
  else
    -- Just marked. The clock is the database's, and the person is whoever is signed in. Only
    -- something run with nobody signed in, such as the SQL editor, can name someone itself.
    new.checked_at := now();
    new.checked_by := coalesce(auth.uid(), new.checked_by);
  end if;
  return new;
end;
$$;

revoke all on function public.stamp_idea_check() from public, anon, authenticated;

drop trigger if exists stamp_idea_check on public.ideas;
create trigger stamp_idea_check
  before insert or update of checked_at, checked_by on public.ideas
  for each row execute function public.stamp_idea_check();
