-- SomeDaisy update 038: mute a list, for yourself only
--
-- Before running: run updates 002 (account transfer), 008 (you did it), 024 (nudges) and 032
-- (find a day) first. Then paste this whole file into the Supabase SQL editor and run it once.
-- It is safe to run again.
--
-- What it is for: a group can keep a list that only some of its people care about. A trip has a
-- list for each city, and not everyone is going to every city. Whoever is not going can mute
-- that list. Nobody else sees that they have, and nothing changes for anybody else.
--
-- What it adds:
--   * list_mutes: which lists each person has muted. A person can read their own and nobody
--     else's. It works the same for a guest as for an account, since both are a person here.
--   * set_list_muted: mute or unmute a list in one of your own groups.
--   * A muted list sends that person no notifications about its ideas: no comments, reactions,
--     reminders, nudges, days being found or board entries. Their other lists are not affected,
--     and muting the whole group (update 010) still silences everything.
--   * Leaving a group, or being taken out of it, forgets the lists muted there. Removing a list
--     forgets who muted it.
--   * A guest who signs in to an account keeps the lists they muted.
--
-- What the app does with it, for that person only: a muted list's ideas stay out of "Newest",
-- "Coming up" and "Pick for us". The list keeps its tab, so it can be opened and unmuted.
--
-- What stays as it was: every notification, word for word, for everyone who has not muted the
-- list it is about.
--
-- It re-issues five functions from earlier updates, each with one addition. If update 001, 008,
-- 024 or 032 is ever run again, run this one again after it: each puts back an older copy.

do $$
begin
  if to_regclass('public.account_transfers') is null then
    raise exception 'Run update 002 (account transfer) first';
  end if;
  if to_regclass('public.do_again_votes') is null then
    raise exception 'Run update 008 (you did it) first';
  end if;
  if to_regclass('public.idea_nudges') is null then
    raise exception 'Run update 024 (nudges) first';
  end if;
  if to_regprocedure('public.push_send(uuid[], uuid, text, text, timestamptz, uuid, text)') is null then
    raise exception 'Run update 032 (find a day) first';
  end if;
end;
$$;

-- ---------- The table ----------

create table if not exists public.list_mutes (
  list_id uuid not null references public.lists (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (list_id, user_id)
);

-- For reading one person's mutes in one group, which is what the group's page does.
create index if not exists list_mutes_person_idx on public.list_mutes (user_id, group_id);

alter table public.list_mutes enable row level security;

-- A person reads their own. There is no rule for writing: only set_list_muted, below, writes.
drop policy if exists "list_mutes_select" on public.list_mutes;
create policy "list_mutes_select" on public.list_mutes for select to authenticated
  using (user_id = auth.uid());

-- ---------- Muting and unmuting ----------

create or replace function public.set_list_muted(p_list uuid, p_muted boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  home uuid;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;

  select l.group_id into home from lists l where l.id = p_list;
  -- The same answer whether the list is not there or is in someone else's group.
  if home is null or not exists (select 1 from group_members where group_id = home and user_id = me) then
    raise exception 'That list is not in one of your groups';
  end if;

  if coalesce(p_muted, false) then
    insert into list_mutes (list_id, user_id, group_id) values (p_list, me, home)
    on conflict (list_id, user_id) do nothing;
  else
    delete from list_mutes where list_id = p_list and user_id = me;
  end if;
end;
$$;

revoke all on function public.set_list_muted(uuid, boolean) from public, anon;
grant execute on function public.set_list_muted(uuid, boolean) to authenticated;

-- Someone left a group, or was taken out of it: the lists they muted there are forgotten.
create or replace function public.forget_list_mutes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from list_mutes where group_id = old.group_id and user_id = old.user_id;
  return old;
end;
$$;

revoke all on function public.forget_list_mutes() from public, anon, authenticated;

drop trigger if exists forget_list_mutes on public.group_members;
create trigger forget_list_mutes
  after delete on public.group_members
  for each row execute function public.forget_list_mutes();

-- ---------- Notifications ----------

-- Whether a person has muted the list an idea is on. Only the database asks: the app must not
-- be able to find out who has muted what.
create or replace function public.muted_list_of(p_user uuid, p_idea uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from list_mutes lm
      join ideas i on i.list_id = lm.list_id
     where i.id = p_idea and lm.user_id = p_user
  );
$$;

revoke all on function public.muted_list_of(uuid, uuid) from public, anon, authenticated;

-- The function from update 032 with one addition: when the push says which idea it is about,
-- whoever has muted that idea's list is left out. That covers every notification that names its
-- idea: comments and reactions to them, finding a day, board entries and winners.
create or replace function public.push_send(
  p_users uuid[],
  p_group uuid,
  p_title text,
  p_body text,
  p_at timestamptz,
  p_idea uuid,
  p_page text
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  messages jsonb;
  batch jsonb;
  total int;
  start_at int := 0;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', left(p_title, 120),
           'body', left(
             replace(
               replace(p_body, '{time}', coalesce(push_time(p_at, t.timezone), '')),
               '{day}', coalesce(push_day(p_at, t.timezone), '')),
             240),
           'sound', 'default',
           'channelId', 'default',
           'data', jsonb_strip_nulls(jsonb_build_object('url', '/group/' || p_group::text, 'idea', p_idea::text, 'page', p_page))
         ) order by t.token), '[]'::jsonb)
    into messages
    from push_tokens t
   where t.user_id = any (p_users)
     and not exists (
           select 1 from group_members m
            where m.group_id = p_group and m.user_id = t.user_id and m.muted
         )
     and (p_idea is null or not muted_list_of(t.user_id, p_idea));

  total := jsonb_array_length(messages);

  -- Expo accepts at most 100 messages in one request.
  while start_at < total loop
    select jsonb_agg(elem order by ord)
      into batch
      from jsonb_array_elements(messages) with ordinality as x (elem, ord)
     where ord > start_at and ord <= start_at + 100;

    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := batch,
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
    );
    start_at := start_at + 100;
  end loop;

  return total;
exception when others then
  raise warning 'SomeDaisy push not sent: %', sqlerrm;
  return 0;
end;
$$;

revoke all on function public.push_send(uuid[], uuid, text, text, timestamptz, uuid, text) from public, anon, authenticated;

-- Three older notifications do not say which idea they are about, so that tapping them opens
-- the group as it always has. Each is the same function as before with one addition: whoever
-- has muted the idea's list is left out.

-- A reaction to your idea (update 001).
create or replace function public.push_on_reaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  idea record;
begin
  select i.title, i.added_by into idea from ideas i where i.id = new.idea_id;

  if idea.added_by is null or idea.added_by = new.user_id then
    return new;
  end if;
  if not exists (select 1 from group_members where group_id = new.group_id and user_id = idea.added_by) then
    return new;
  end if;
  if exists (select 1 from notification_settings where user_id = idea.added_by and not reactions) then
    return new;
  end if;
  if muted_list_of(idea.added_by, new.idea_id) then
    return new;
  end if;
  -- One push per burst: a second emoji on the same idea within ten minutes stays quiet.
  if exists (
    select 1 from reactions
     where idea_id = new.idea_id
       and user_id = new.user_id
       and emoji <> new.emoji
       and created_at > now() - interval '10 minutes'
  ) then
    return new;
  end if;

  perform push_send(
    array[idea.added_by],
    new.group_id,
    (select name from groups where id = new.group_id),
    coalesce((select name from profiles where id = new.user_id), 'Someone')
      || ' reacted ' || new.emoji || ' to your idea: ' || idea.title
  );
  return new;
end;
$$;

-- A plan starting within the next two hours (update 001).
create or replace function public.send_plan_reminders()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  plan record;
  sent int := 0;
begin
  for plan in
    select i.id, i.group_id, i.title, i.planned_for, g.name as group_name
      from ideas i
      join groups g on g.id = i.group_id
     where i.done_at is null
       and i.reminded_at is null
       and i.planned_for > now()
       and i.planned_for <= now() + interval '2 hours'
     order by i.planned_for
     for update of i skip locked
  loop
    perform push_send(
      array(
        select m.user_id
          from group_members m
         where m.group_id = plan.group_id
           and not exists (select 1 from notification_settings s where s.user_id = m.user_id and not s.reminders)
           and not muted_list_of(m.user_id, plan.id)
      ),
      plan.group_id,
      plan.group_name,
      plan.title || ' is coming up at {time}',
      plan.planned_for
    );
    update ideas set reminded_at = now() where id = plan.id;
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

revoke all on function public.send_plan_reminders() from public, anon, authenticated;

-- A nudge to answer an idea (update 024). Whoever has muted its list is left out of the push
-- the way whoever has switched nudges off is: they still count as nudged, so nobody can tell
-- from the answer who has muted it.
create or replace function public.nudge_idea(p_idea uuid)
returns uuid[]
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  idea record;
  waiting uuid[];
begin
  if me is null then
    raise exception 'Not signed in';
  end if;

  select i.group_id, i.title, i.done_at into idea from ideas i where i.id = p_idea;
  -- The same answer whether the idea is not there or is in someone else's group.
  if not found or not exists (select 1 from group_members where group_id = idea.group_id and user_id = me) then
    raise exception 'That idea is not in one of your groups';
  end if;
  if idea.done_at is not null then
    return '{}';
  end if;

  select coalesce(array_agg(m.user_id order by m.joined_at, m.user_id), '{}')
    into waiting
    from group_members m
   where m.group_id = idea.group_id
     and m.user_id <> me
     and not exists (
           select 1 from reactions r
            where r.idea_id = p_idea and r.user_id = m.user_id and r.emoji in ('👍', '👎')
         )
     and not exists (
           select 1 from idea_nudges n
            where n.idea_id = p_idea and n.user_id = m.user_id and n.sent_at > now() - interval '24 hours'
         );

  if cardinality(waiting) = 0 then
    return waiting;
  end if;

  insert into idea_nudges (idea_id, user_id, sent_by, sent_at)
  select p_idea, u, me, now() from unnest(waiting) as u
  on conflict (idea_id, user_id) do update set sent_by = excluded.sent_by, sent_at = excluded.sent_at;

  -- Whoever has switched nudges off, or muted this idea's list, is left out of the push. They
  -- still count as nudged, so nobody can tell from the answer who has.
  perform push_send(
    array(
      select u from unnest(waiting) as u
       where not exists (select 1 from notification_settings s where s.user_id = u and not s.nudges)
         and not muted_list_of(u, p_idea)
    ),
    idea.group_id,
    (select name from groups where id = idea.group_id),
    coalesce((select name from profiles where id = me), 'Someone') || ' watered ' || idea.title || '. Are you in?'
  );

  return waiting;
end;
$$;

revoke all on function public.nudge_idea(uuid) from public, anon;
grant execute on function public.nudge_idea(uuid) to authenticated;

-- ---------- Moving a guest into an account ----------

-- The same function as in update 008, with one addition: the lists the guest muted stay muted
-- for the account.
create or replace function public.claim_transfer(p_token text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  guest uuid;
  moved int := 0;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in to an account first';
  end if;
  if not exists (select 1 from profiles where id = me) then
    raise exception 'Set your name first';
  end if;

  delete from account_transfers
   where token_hash = transfer_fingerprint(p_token) and expires_at > now()
   returning from_user into guest;

  if guest is null then
    raise exception 'That pass is not valid any more';
  end if;
  if guest = me then
    return 0;
  end if;

  -- Groups: join the account to each of the guest's groups it is not already in.
  insert into group_members (group_id, user_id, joined_at)
  select group_id, me, joined_at from group_members where user_id = guest
  on conflict do nothing;
  get diagnostics moved = row_count;

  -- Ideas the guest added, groups the guest started, comments the guest wrote and
  -- completions the guest marked now belong to the account.
  update ideas set added_by = me where added_by = guest;
  update groups set created_by = me where created_by = guest;
  update comments set user_id = me where user_id = guest;
  update completions set marked_by = me where marked_by = guest;

  -- Reactions: hand over the guest's, except where the account has already had its say.
  -- A person has one thumb per idea, so the account's own thumbs up or down wins.
  update reactions r
     set user_id = me
   where r.user_id = guest
     and not exists (
           select 1 from reactions mine
            where mine.idea_id = r.idea_id
              and mine.user_id = me
              and (mine.emoji = r.emoji
                   or (mine.emoji in ('👍', '👎') and r.emoji in ('👍', '👎')))
         );

  -- Do-again answers: the same, the account's own answer wins.
  update do_again_votes v
     set user_id = me
   where v.user_id = guest
     and not exists (select 1 from do_again_votes mine where mine.idea_id = v.idea_id and mine.user_id = me);

  -- Muted lists: what the guest muted is muted for the account too.
  insert into list_mutes (list_id, user_id, group_id, created_at)
  select list_id, me, group_id, created_at from list_mutes where user_id = guest
  on conflict (list_id, user_id) do nothing;

  -- Removing the guest's profile clears whatever is left of theirs: memberships,
  -- leftover reactions and answers, and any phones registered for notifications.
  delete from profiles where id = guest;

  return moved;
end;
$$;

revoke all on function public.claim_transfer(text) from public, anon;
grant execute on function public.claim_transfer(text) to authenticated;
