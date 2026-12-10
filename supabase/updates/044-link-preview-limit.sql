-- SomeDaisy update 044: a limit on reading links for each person
--
-- Before running: "pg_cron" should be turned on under Database > Extensions (update 001 already
-- asked for it). Then paste this whole file into the Supabase SQL editor and run it once.
-- It is safe to run again. It does not depend on the other updates.
--
-- After running it, deploy the link-preview helper (supabase/functions/link-preview/index.ts,
-- see "Link previews" in README.md). The order does not matter: the helper carries on without a
-- limit until this file has been run.
--
-- What it is for: when an idea is given a link, the app's own server reads that page to find
-- its picture and its name (update 011). Photo search and place search each give a person a
-- share of the hour (updates 021 and 040). Reading links had none, so one signed-in person
-- could have the server fetch pages all day: other people's websites would see that traffic
-- coming from SomeDaisy, and it would use up what the server is allowed to do. With this, each
-- person gets a share of each hour.
--
-- What it adds:
--   * link_preview_uses: one row each time someone has a link read. It holds who and when,
--     never the link and never what was found. Nobody can read or change it through the app.
--     Rows are removed once they are over an hour old.
--   * take_link_preview: the helper asks this before it reads a page. It answers true and notes
--     the request, or answers false when that person has had their share for the hour.
--   * A job that clears out old rows once a day, for when nobody has added a link in a while.
--
-- The number: 120 links an hour for each person. A link is read again as it is typed or
-- changed, and a poll can be started from thirty links pasted at once, so 120 is enough for a
-- long sitting of adding ideas. It is the one number in take_link_preview below. To change it,
-- do it in a new update that replaces take_link_preview, as update 029 does for photo search.
--
-- Someone over their share loses nothing they typed. The link is saved on the idea as before.
-- It just gets no picture and no name from its page until the hour has moved on.
--
-- This is separate from the limits on photo search and place search, with its own table and
-- its own count.

-- ---------- What has been asked for lately ----------

create table if not exists public.link_preview_uses (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);

create index if not exists link_preview_uses_user_at on public.link_preview_uses (user_id, at);
create index if not exists link_preview_uses_at on public.link_preview_uses (at);

-- Row level security with no rules at all: the app can neither read this table nor write to it.
-- Only the function below can.
alter table public.link_preview_uses enable row level security;
revoke all on public.link_preview_uses from anon, authenticated;

-- ---------- May this person have one more link read? ----------

-- True, and the request is noted, when the signed-in person is still within their share for the
-- last hour. False when they have used it up, and then nothing is noted. Calling it yourself
-- only uses up your own share.
create or replace function public.take_link_preview()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  -- How many links one person may have read in an hour.
  v_most int := 120;
  v_used int;
begin
  if me is null then
    return false;
  end if;

  -- One at a time for each person, so two requests sent together cannot both take the last place.
  perform pg_advisory_xact_lock(hashtextextended('link-preview:' || me::text, 0));

  -- Anything over an hour old no longer counts, whoever it belongs to.
  delete from public.link_preview_uses u where u.at < now() - interval '1 hour';

  select count(*) into v_used
  from public.link_preview_uses u
  where u.user_id = me;

  if v_used >= v_most then
    return false;
  end if;

  insert into public.link_preview_uses (user_id) values (me);
  return true;
end;
$$;

revoke all on function public.take_link_preview() from public, anon;
grant execute on function public.take_link_preview() to authenticated;

-- ---------- Clearing out ----------

-- Removes every row over an hour old. The function above does the same each time it is asked;
-- this is for the days when nobody adds a link. Only the database itself runs it.
create or replace function public.clear_link_preview_uses()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed int;
begin
  delete from public.link_preview_uses u where u.at < now() - interval '1 hour';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.clear_link_preview_uses() from public, anon, authenticated;

-- Once a day, in the small hours. Skipped, with a notice, when pg_cron is not turned on.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('somedaisy-clear-link-preview-uses', '43 3 * * *', 'select public.clear_link_preview_uses()');
  else
    raise notice 'pg_cron is not turned on, so old link counts are only cleared when someone next adds a link. Turn it on and run this file again.';
  end if;
end;
$$;
