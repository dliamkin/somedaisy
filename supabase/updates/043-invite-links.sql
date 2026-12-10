-- SomeDaisy update 043: longer invite links, and a limit on wrong ones
--
-- Before running: update 007 (group settings) has to be in already, and "pg_cron" should be
-- turned on under Database > Extensions (update 001 already asked for it). Then paste this whole
-- file into the Supabase SQL editor and run it once. It is safe to run again.
--
-- What it is for: a group's invite link ends in a code, and whoever holds the code can see the
-- group's name and join it. Until now a code was ten characters, and someone signed in could try
-- as many codes as they liked. No one group could be found that way. But with many groups, a
-- program trying codes all day would in time land on one of them. This update closes that from
-- both ends: new codes are far longer, and wrong ones are counted.
--
-- What it changes:
--   * A new group's code, and one that replaces an old one ("Replace the invite link" in a
--     group's settings), is 24 characters where it was 10.
--   * Codes that exist already are left as they are, so the links people have shared keep
--     working. The limit below covers them. A group's owner gets a long one by replacing the
--     link. To replace every short code at once, see the end of this file.
--   * invite_tries: one row each time someone uses an invite code that no group has. It holds
--     who and when, never the code. Nobody can read or change it through the app. Rows are
--     removed once they are over a day old.
--   * A person who has used 10 wrong codes in an hour, or 30 in a day, is told to try again
--     later. That goes for every code, right or wrong, until their wrong ones are old enough.
--     Someone who only ever opens links that work is never counted and never stopped.
--   * join_group answers with nothing for a wrong code, where it used to stop with an error.
--     The database can only keep count of a wrong try when the request ends normally: an error
--     undoes everything the request did, the count included. The app says "This invite link is
--     not valid" itself.
--   * A job that clears out old rows once a day, for when nobody has tried a wrong code in a
--     while.
--
-- A copy of the app from before this update joins groups as before. One thing differs: if a
-- group's link is replaced in the moment between someone opening it and tapping "Join group",
-- the older copy opens a page that cannot load, where the newer one says the link is not valid.

do $$
begin
  if to_regprocedure('public.group_owner(uuid)') is null then
    raise exception 'Run update 007 (group settings) first';
  end if;
end;
$$;

-- ---------- A longer code ----------

-- 24 characters, every one of them chance. They are the first twelve and the last twelve of a
-- random id. The middle of such an id carries its version, which is always the same, so it is
-- left out. Only the database itself calls this.
create or replace function public.new_invite_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select left(one.id, 12) || right(one.id, 12)
  from (select replace(gen_random_uuid()::text, '-', '') as id) one;
$$;

revoke all on function public.new_invite_code() from public, anon, authenticated;

alter table public.groups alter column invite_code set default public.new_invite_code();

-- ---------- Wrong codes, lately ----------

create table if not exists public.invite_tries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);

create index if not exists invite_tries_user_at on public.invite_tries (user_id, at);
create index if not exists invite_tries_at on public.invite_tries (at);

-- Row level security with no rules at all: the app can neither read this table nor write to it.
-- Only the functions below can.
alter table public.invite_tries enable row level security;
revoke all on public.invite_tries from anon, authenticated;

-- ---------- Which group is this code for? ----------

-- The group an invite code belongs to, or nothing when no group has it. A wrong code is noted
-- against the signed-in person. Someone with too many wrong ones lately is stopped before the
-- code is even looked at, so being stopped says nothing about the code they sent. Only the two
-- functions after this one call it.
create or replace function public.invite_group(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  -- How many wrong codes one person may use in an hour, and in a day.
  v_hour int := 10;
  v_day int := 30;
  v_in_hour int;
  v_in_day int;
  g uuid;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;

  -- One at a time for each person, so two requests sent together cannot both take the last try.
  perform pg_advisory_xact_lock(hashtextextended('invite-tries:' || me::text, 0));

  select count(*) filter (where t.at > now() - interval '1 hour'), count(*)
    into v_in_hour, v_in_day
  from public.invite_tries t
  where t.user_id = me and t.at > now() - interval '1 day';

  if v_in_hour >= v_hour or v_in_day >= v_day then
    raise exception 'Too many invite links that did not work. Try again later.';
  end if;

  select gr.id into g from public.groups gr where gr.invite_code = p_code;

  if g is null then
    -- Anything over a day old no longer counts, whoever it belongs to.
    delete from public.invite_tries t where t.at < now() - interval '1 day';
    insert into public.invite_tries (user_id) values (me);
  end if;

  return g;
end;
$$;

revoke all on function public.invite_group(text) from public, anon, authenticated;

-- ---------- What a code shows, and joining with one ----------

-- Show a group's name and size to someone holding its invite code. No rows for a wrong code.
create or replace function public.group_preview(p_code text)
returns table (name text, cover text, member_count int)
language plpgsql
security definer
set search_path = public
as $$
declare
  g uuid := public.invite_group(p_code);
begin
  if g is null then
    return;
  end if;
  return query
    select gr.name, gr.cover, (select count(*)::int from group_members m where m.group_id = gr.id)
    from groups gr
    where gr.id = g;
end;
$$;

-- Join a group with its invite code. Returns the group id, or nothing for a wrong code.
create or replace function public.join_group(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  g uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if not exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'Set your name first';
  end if;

  g := public.invite_group(p_code);
  if g is null then
    -- Not an error: that would undo the note of this wrong try.
    return null;
  end if;

  insert into group_members (group_id, user_id)
  values (g, auth.uid())
  on conflict do nothing;

  return g;
end;
$$;

revoke all on function public.group_preview(text) from public, anon;
revoke all on function public.join_group(text) from public, anon;
grant execute on function public.group_preview(text) to authenticated;
grant execute on function public.join_group(text) to authenticated;

-- ---------- A new invite link ----------

-- As in update 007, with the longer code.
create or replace function public.reset_invite_code(p_group uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  code text;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  if not exists (select 1 from group_members where group_id = p_group and user_id = me)
     or group_owner(p_group) is distinct from me then
    raise exception 'Only the group''s owner can change the invite link';
  end if;

  code := public.new_invite_code();
  update groups set invite_code = code where id = p_group;
  return code;
end;
$$;

revoke all on function public.reset_invite_code(uuid) from public, anon;
grant execute on function public.reset_invite_code(uuid) to authenticated;

-- ---------- Clearing out ----------

-- Removes every row over a day old. invite_group does the same each time it notes a wrong code;
-- this is for the days when nobody uses one. Only the database itself runs it.
create or replace function public.clear_invite_tries()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed int;
begin
  delete from public.invite_tries t where t.at < now() - interval '1 day';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.clear_invite_tries() from public, anon, authenticated;

-- Once a day, in the small hours. Skipped, with a notice, when pg_cron is not turned on.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('somedaisy-clear-invite-tries', '57 3 * * *', 'select public.clear_invite_tries()');
  else
    raise notice 'pg_cron is not turned on, so old invite tries are only cleared when someone next uses a wrong code. Turn it on and run this file again.';
  end if;
end;
$$;

-- ---------- Not run: replacing every short code at once ----------
--
-- This update leaves the codes that exist alone. To give every group that still has a short
-- code a long one, run the line below by itself, without the two dashes. Every invite link
-- shared before then stops working, and each group's Invite screen shows its new one. People
-- already in a group are not affected.
--
-- update public.groups set invite_code = public.new_invite_code() where length(invite_code) < 24;
