-- SomeDaisy update 034: plans that last more than a day
--
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- It needs nothing turned on first, and does not depend on the other updates.
--
-- What it is for: a plan used to be one moment, such as Saturday at 7 PM. Some things take longer:
-- a wedding from Friday to Sunday, a trip, a week-long challenge. Now a plan can have a last day
-- as well as a start. The calendar shows it on every day it covers, and "Coming up" counts
-- "Day 3 of 7" while it runs.
--
-- What it adds:
--   * ideas.planned_until: a moment on the plan's last day. The app writes the same time of day
--     as the start, so the plan covers the same days whatever time zone it is read in. Empty for
--     a plan that is one moment, which is every plan made so far.
--   * The database keeps the two in step. A last day is only kept on an idea that has a start,
--     and only when it is later than the start. Taking the date off an idea takes its last day
--     off too. The longest a plan can last is 366 days, and anything longer is cut to that.
--
-- What stays as it was: the reminder two hours before a plan still goes by its start, "We did
-- it!" still finishes it, and finishing it earns its points once, however many days it lasted.
--
-- A copy of the app from before this update shows such a plan on its first day only. If that
-- copy moves the start past the last day, the last day is dropped and it is one moment again.

alter table public.ideas add column if not exists planned_until timestamptz;

create or replace function public.tidy_plan_end()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.planned_until is null then
    return new;
  end if;
  if new.planned_for is null or new.planned_until <= new.planned_for then
    new.planned_until := null;
  elsif new.planned_until > new.planned_for + interval '366 days' then
    new.planned_until := new.planned_for + interval '366 days';
  end if;
  return new;
end;
$$;

revoke all on function public.tidy_plan_end() from public, anon, authenticated;

drop trigger if exists tidy_plan_end on public.ideas;
create trigger tidy_plan_end
  before insert or update of planned_for, planned_until on public.ideas
  for each row execute function public.tidy_plan_end();
