-- SomeDaisy update 045: live updates for members only
--
-- Paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- Run it after updates 016 and 026. If either of those is ever run again, run this one again
-- after it, because they put the old, open signal back.
--
-- It ends with one row that says whether it worked.
--
-- What it is for: when something changes in a group, the database sends a short "something
-- changed" signal to everyone who has that group open (update 016), and to everyone reading an
-- idea's comments (updates 016 and 026). Until now those signals went out on open channels. A
-- signal carries nothing, but anyone who had a group's id could listen and learn when that group
-- was busy, and could send signals of their own that made members' phones load the group again.
-- With this update the signals go out on members-only channels. Supabase's Realtime asks the
-- database who may listen, and the database says yes only to a member of that group.
--
-- What it changes:
--   * tell_group and tell_idea_of_reaction send their signals to members-only channels. Nothing
--     else about them changes: one signal for each save, carrying nothing, and never in the way
--     of a save.
--   * may_hear: answers whether the signed-in person may listen on a channel. Yes for "group:"
--     and the id of a group they are in. Yes for "idea:" and the id of an idea in a group they
--     are in. No for anything else. The app also asks it, to learn that this update has been run.
--   * A rule on Realtime's own table (realtime.messages) that lets a signed-in person receive a
--     broadcast only where may_hear says yes. No rule lets anyone send, so the database is the
--     only sender on these channels.
--
-- The app: it needs the build that asks may_hear and listens on members-only channels. That
-- build works before this update and after it. A phone on an older build keeps listening on the
-- open channel, where it no longer hears the database. It still loads the group again every 20
-- seconds, as it always has.
--
-- Afterwards: once the phones have the new build, turn off "Allow public access" under
-- Realtime > Settings in the Supabase dashboard. From then on nobody can open an open channel
-- at all. See "Live updates" in README.md.
--
-- Good to know: Realtime checks the rule when a channel is opened and when a sign-in is renewed.
-- So a person who leaves a group, or is removed from it, can go on hearing that something
-- changed for up to an hour. The signal still carries nothing, and the database refuses to
-- show them the group from the moment they are out, as it always has.

-- ---------- Who may listen ----------

create or replace function public.may_hear(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  v_id uuid;
begin
  if me is null or p_topic is null then
    return false;
  end if;
  -- Only the two names the database sends to: "group:" or "idea:", then an id written the way
  -- the database writes it. Anything else is turned away before it is read as an id.
  if p_topic !~ '^(group|idea):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  v_id := split_part(p_topic, ':', 2)::uuid;
  if split_part(p_topic, ':', 1) = 'group' then
    return exists (
      select 1 from public.group_members m
      where m.group_id = v_id and m.user_id = me
    );
  end if;
  return exists (
    select 1
    from public.ideas i
    join public.group_members m on m.group_id = i.group_id
    where i.id = v_id and m.user_id = me
  );
end;
$$;

revoke all on function public.may_hear(text) from public, anon;
grant execute on function public.may_hear(text) to authenticated;

-- ---------- The signals, sent to members only ----------

-- The same function as in update 016, with "private => true" in place of "private => false".
create or replace function public.tell_group()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed jsonb;
  target text;
  told text;
begin
  if tg_op = 'DELETE' then
    changed := to_jsonb(old);
  else
    changed := to_jsonb(new);
  end if;
  -- Every table carries its group's id, except the groups table, where it is the row's own id.
  target := case when tg_table_name = 'groups' then changed ->> 'id' else changed ->> 'group_id' end;
  if target is null then
    return null;
  end if;

  -- One signal per group for each save, however many rows it touches. Removing a group, for
  -- example, removes every idea in it, and that should not send a hundred signals.
  told := coalesce(current_setting('somedaisy.told', true), '');
  if position('group:' || target in told) = 0 then
    perform set_config('somedaisy.told', told || ' group:' || target, true);
    begin
      -- Nothing to do where Realtime is not installed.
      if to_regprocedure('realtime.send(jsonb, text, text, boolean)') is not null then
        perform realtime.send(payload => '{}'::jsonb, event => 'changed', topic => 'group:' || target, private => true);
      end if;
    exception when others then
      -- A signal that cannot be sent must not undo the change it was about.
      null;
    end;
  end if;

  -- People reading an idea's comments listen on a channel of their own.
  if tg_table_name = 'comments' and changed ->> 'idea_id' is not null then
    told := coalesce(current_setting('somedaisy.told', true), '');
    if position('idea:' || (changed ->> 'idea_id') in told) = 0 then
      perform set_config('somedaisy.told', told || ' idea:' || (changed ->> 'idea_id'), true);
      begin
        if to_regprocedure('realtime.send(jsonb, text, text, boolean)') is not null then
          perform realtime.send(payload => '{}'::jsonb, event => 'changed', topic => 'idea:' || (changed ->> 'idea_id'), private => true);
        end if;
      exception when others then
        null;
      end;
    end if;
  end if;

  return null;
end;
$$;

-- Only the database calls this, from the triggers of update 016 and the updates after it.
revoke all on function public.tell_group() from public, anon, authenticated;

-- The same function as in update 026, with "private => true" in place of "private => false".
create or replace function public.tell_idea_of_reaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  idea text;
  told text;
begin
  if tg_op = 'DELETE' then
    idea := old.idea_id::text;
  else
    idea := new.idea_id::text;
  end if;
  told := coalesce(current_setting('somedaisy.told', true), '');
  if position('idea:' || idea in told) = 0 then
    perform set_config('somedaisy.told', told || ' idea:' || idea, true);
    begin
      -- Nothing to do where Realtime is not installed.
      if to_regprocedure('realtime.send(jsonb, text, text, boolean)') is not null then
        perform realtime.send(payload => '{}'::jsonb, event => 'changed', topic => 'idea:' || idea, private => true);
      end if;
    exception when others then
      -- A signal that cannot be sent must not undo the reaction it was about.
      null;
    end;
  end if;
  return null;
end;
$$;

revoke all on function public.tell_idea_of_reaction() from public, anon, authenticated;

-- ---------- The rule Realtime asks ----------

-- Realtime keeps this table and has row level security turned on for it already. Do not turn it
-- on here: the table is not ours to change, and trying to stops the whole update.
do $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
    raise notice 'Realtime is not installed here, so there is no rule to add.';
    return;
  end if;
  drop policy if exists "somedaisy_members_hear" on realtime.messages;
  -- For reading only, and only broadcasts. There is no rule for adding a row, which is how a
  -- phone would send a signal, so nobody but the database can.
  create policy "somedaisy_members_hear" on realtime.messages
    for select to authenticated
    using (
      realtime.messages.extension = 'broadcast'
      and public.may_hear((select realtime.topic()))
    );
end;
$$;

-- ---------- Did it work? ----------

select case
  when to_regclass('realtime.messages') is null then
    'Realtime is not installed here. The signals are ready for when it is.'
  when not exists (
    select 1 from pg_policies p
    where p.schemaname = 'realtime' and p.tablename = 'messages' and p.policyname = 'somedaisy_members_hear'
  ) then
    'Something is wrong: the rule on realtime.messages is missing. Do not turn off public access yet.'
  when not coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('realtime.messages')), false) then
    'Something is wrong: row level security is off on realtime.messages. Do not turn off public access yet.'
  when exists (
    select 1 from pg_policies p
    where p.schemaname = 'realtime' and p.tablename = 'messages' and p.policyname <> 'somedaisy_members_hear'
  ) then
    'Live updates now go to members only. Check these other rules on realtime.messages, which this update did not add: '
      || (
        select string_agg(p.policyname, ', ' order by p.policyname) from pg_policies p
        where p.schemaname = 'realtime' and p.tablename = 'messages' and p.policyname <> 'somedaisy_members_hear'
      )
  else
    'Live updates now go to members only.'
end as result;
