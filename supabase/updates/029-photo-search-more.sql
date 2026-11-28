-- SomeDaisy update 029: a bigger share of photo search for each person
--
-- Before running: run update 021 (a limit on photo search for each person) first. Then paste this
-- whole file into the Supabase SQL editor and run it once. It is safe to run again.
--
-- Nothing else needs doing: the photo-search helper and the app are unchanged, and no new copy of
-- either is needed.
--
-- What it is for: Unsplash approved the app for production in November 2026, so the app is now
-- allowed 1,000 requests an hour across everyone, where it was 50. Update 021 gave each person a
-- share small enough for 50: 12 searches and 12 saved photos an hour. With this, each person has
-- 40 of each.
--
-- Why 40: a search is one request to Unsplash, and saving a found photo is one more, so one
-- person can now make 80 in an hour. It takes twelve people all at their limit in the same hour
-- to use up the 1,000, where it used to take two. And 40 searches is more than someone choosing
-- a cover or a picture for an idea gets through, where 12 could run out.
--
-- What it changes: take_photo_search, and only its two numbers. Everything else in it is as
-- update 021 left it, and so are the table and the daily clearing out.
--
-- Running update 021 again after this one puts the numbers back to 12. Run this file after it.

do $$
begin
  if to_regclass('public.photo_search_uses') is null then
    raise exception 'Run update 021 (a limit on photo search for each person) first';
  end if;
end;
$$;

-- True, and the request is noted, when the signed-in person is still within their share for the
-- last hour. False when they have used it up, and then nothing is noted. `p_kind` is 'search' or
-- 'chosen'; anything else is taken as a search. Calling it yourself only uses up your own share.
create or replace function public.take_photo_search(p_kind text default 'search')
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_kind text := case when p_kind = 'chosen' then 'chosen' else 'search' end;
  -- How many of each one person may make in an hour.
  v_most int := case when v_kind = 'chosen' then 40 else 40 end;
  v_used int;
begin
  if me is null then
    return false;
  end if;

  -- One at a time for each person, so two requests sent together cannot both take the last place.
  perform pg_advisory_xact_lock(hashtextextended('photo-search:' || me::text, 0));

  -- Anything over an hour old no longer counts, whoever it belongs to.
  delete from public.photo_search_uses u where u.at < now() - interval '1 hour';

  select count(*) into v_used
  from public.photo_search_uses u
  where u.user_id = me and u.kind = v_kind;

  if v_used >= v_most then
    return false;
  end if;

  insert into public.photo_search_uses (user_id, kind) values (me, v_kind);
  return true;
end;
$$;

revoke all on function public.take_photo_search(text) from public, anon;
grant execute on function public.take_photo_search(text) to authenticated;
