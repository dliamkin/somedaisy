-- SomeDaisy update 040: a limit on place search for each person
--
-- Before running: "pg_cron" should be turned on under Database > Extensions (update 001 already
-- asked for it). Then paste this whole file into the Supabase SQL editor and run it once.
-- It is safe to run again. It does not depend on the other updates.
--
-- After running it, deploy the place-search helper (supabase/functions/place-search/index.ts,
-- see "Places" in README.md). The order does not matter: the helper carries on without a limit
-- until this file has been run.
--
-- What it is for: when someone types where an idea is, the app looks the place up (update 039).
-- The look-up comes from Geoapify, which allows the app a set number of searches a day, across
-- everyone. Without a limit one person could use up the day and leave place search "busy" for
-- everybody else. With this, each person gets a share of each hour.
--
-- What it adds:
--   * place_search_uses: one row each time someone searches for a place. It holds who and when,
--     never the words searched for and never the place that was chosen. Nobody can read or
--     change it through the app. Rows are removed once they are over an hour old.
--   * take_place_search: the helper asks this before it calls Geoapify. It answers true and
--     notes the request, or answers false when that person has had their share for the hour.
--   * A job that clears out old rows once a day, for when nobody has searched in a while.
--
-- The number: 60 searches an hour for each person. Search runs while a place is being typed,
-- so finding one place takes a few searches, and 60 is enough to add a dozen places in one
-- sitting. It is the one number in take_place_search below. To change it, do it in a new update
-- that replaces take_place_search, as update 029 does for photo search.
--
-- This is separate from the limit on photo search (updates 021 and 029), with its own table and
-- its own count. Searching for places uses up none of a person's photo searches.

-- ---------- What has been asked for lately ----------

create table if not exists public.place_search_uses (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);

create index if not exists place_search_uses_user_at on public.place_search_uses (user_id, at);
create index if not exists place_search_uses_at on public.place_search_uses (at);

-- Row level security with no rules at all: the app can neither read this table nor write to it.
-- Only the function below can.
alter table public.place_search_uses enable row level security;
revoke all on public.place_search_uses from anon, authenticated;

-- ---------- May this person search once more? ----------

-- True, and the search is noted, when the signed-in person is still within their share for the
-- last hour. False when they have used it up, and then nothing is noted. Calling it yourself
-- only uses up your own share.
create or replace function public.take_place_search()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  -- How many searches one person may make in an hour.
  v_most int := 60;
  v_used int;
begin
  if me is null then
    return false;
  end if;

  -- One at a time for each person, so two requests sent together cannot both take the last place.
  perform pg_advisory_xact_lock(hashtextextended('place-search:' || me::text, 0));

  -- Anything over an hour old no longer counts, whoever it belongs to.
  delete from public.place_search_uses u where u.at < now() - interval '1 hour';

  select count(*) into v_used
  from public.place_search_uses u
  where u.user_id = me;

  if v_used >= v_most then
    return false;
  end if;

  insert into public.place_search_uses (user_id) values (me);
  return true;
end;
$$;

revoke all on function public.take_place_search() from public, anon;
grant execute on function public.take_place_search() to authenticated;

-- ---------- Clearing out ----------

-- Removes every row over an hour old. The function above does the same each time it is asked;
-- this is for the days when nobody searches. Only the database itself runs it.
create or replace function public.clear_place_search_uses()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed int;
begin
  delete from public.place_search_uses u where u.at < now() - interval '1 hour';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.clear_place_search_uses() from public, anon, authenticated;

-- Once a day, in the small hours. Skipped, with a notice, when pg_cron is not turned on.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('somedaisy-clear-place-search-uses', '53 3 * * *', 'select public.clear_place_search_uses()');
  else
    raise notice 'pg_cron is not turned on, so old place search counts are only cleared when someone next searches. Turn it on and run this file again.';
  end if;
end;
$$;
