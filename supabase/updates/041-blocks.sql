-- SomeDaisy update 041: block a person, for yourself only
--
-- Before running: run update 038 (mute a list) first. Then paste this whole file into the
-- Supabase SQL editor and run it once. It is safe to run again.
--
-- What it is for: a report (update 030) asks the people who run SomeDaisy to step in, and that
-- takes time. Blocking is what a person can do for themselves, at once: stop hearing from
-- someone in a group they share. Whoever is blocked is not told, and nothing changes for
-- anybody else.
--
-- What it adds:
--   * blocks: who each person has blocked. A person can read their own and nobody else's. It
--     works the same for a guest as for an account, since both are a person here. Each keeps the
--     name the person had when they were blocked, so the list of people you have blocked can
--     still name someone you no longer share a group with.
--   * set_blocked: block someone you share a group with, or unblock anyone you have blocked.
--   * Nothing a blocked person does sends a notification to whoever blocked them: no comments,
--     reactions, nudges, days being found or picked, board entries or winners. It applies in
--     every group the two share, now or later.
--   * A guest who signs in to an account keeps the people they blocked, and whoever had blocked
--     the guest has blocked the account. Signing in does not shake a block off.
--   * Deleting an account removes the blocks it made and the blocks made against it.
--
-- What the app does with it, for that person only: a blocked person's comments are folded away
-- behind "Show", and the words they add to a daily challenge are left out. Their ideas stay,
-- since ideas belong to the group and anyone in it can change or remove one.
--
-- What stays as it was: every notification, word for word, for everyone who has not blocked
-- whoever it is about. Reminders (a plan coming up, a daily challenge not yet added) are not
-- from anybody, so they arrive as before. Leaving a group does not undo a block.
--
-- It re-issues two functions from update 038, each with one addition. If update 032 or 038 is
-- ever run again, run this one again after it: each puts back an older copy.

do $$
begin
  if to_regclass('public.list_mutes') is null then
    raise exception 'Run update 038 (mute a list) first';
  end if;
end;
$$;

-- ---------- The table ----------

create table if not exists public.blocks (
  user_id uuid not null references public.profiles (id) on delete cascade,      -- who blocked
  blocked_id uuid not null references public.profiles (id) on delete cascade,   -- who they blocked
  name text not null,                                                           -- what the blocked person was called then
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id),
  check (user_id <> blocked_id)
);

-- For leaving out of a push whoever has blocked the person it is about.
create index if not exists blocks_blocked_idx on public.blocks (blocked_id);

alter table public.blocks enable row level security;

-- A person reads their own. There is no rule for writing: only set_blocked, below, writes.
-- Nobody can ask who has blocked them.
drop policy if exists "blocks_select" on public.blocks;
create policy "blocks_select" on public.blocks for select to authenticated
  using (user_id = auth.uid());

-- ---------- Blocking and unblocking ----------

create or replace function public.set_blocked(p_user uuid, p_blocked boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  their_name text;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;

  -- Unblocking is always allowed, whether or not the two still share a group.
  if not coalesce(p_blocked, false) then
    delete from blocks where user_id = me and blocked_id = p_user;
    return;
  end if;

  if p_user = me then
    raise exception 'You cannot block yourself';
  end if;

  -- Only someone in one of your groups. The same answer whether the person is not there or is
  -- in none of them, so this cannot be used to find out who exists.
  select p.name into their_name
    from profiles p
   where p.id = p_user
     and exists (
           select 1
             from group_members mine
             join group_members theirs on theirs.group_id = mine.group_id
            where mine.user_id = me and theirs.user_id = p_user
         );
  if their_name is null then
    raise exception 'That person is not in one of your groups';
  end if;

  insert into blocks (user_id, blocked_id, name) values (me, p_user, their_name)
  on conflict (user_id, blocked_id) do nothing;
end;
$$;

revoke all on function public.set_blocked(uuid, boolean) from public, anon;
grant execute on function public.set_blocked(uuid, boolean) to authenticated;

-- ---------- Notifications ----------

-- The function from update 038 with one addition: whoever has blocked the person whose doing
-- this push is gets left out. Every push that a person causes passes through here while that
-- person is the one signed in, so this one place covers them all: comments and reactions,
-- nudges, finding and picking a day, board entries and winners. The reminders that run on a
-- timer have nobody signed in, and go to everyone as before.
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
  sender uuid := auth.uid();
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
     and (p_idea is null or not muted_list_of(t.user_id, p_idea))
     and (sender is null or not exists (
           select 1 from blocks b
            where b.user_id = t.user_id and b.blocked_id = sender
         ));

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

-- ---------- Moving a guest into an account ----------

-- The same function as in update 038, with one addition: the people the guest blocked stay
-- blocked for the account, and whoever blocked the guest has blocked the account.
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

  -- Blocks, both ways: who the guest blocked is blocked for the account, and whoever blocked
  -- the guest has blocked the account. Neither can leave the account blocking itself.
  insert into blocks (user_id, blocked_id, name, created_at)
  select me, blocked_id, name, created_at from blocks where user_id = guest and blocked_id <> me
  on conflict (user_id, blocked_id) do nothing;
  insert into blocks (user_id, blocked_id, name, created_at)
  select user_id, me, name, created_at from blocks where blocked_id = guest and user_id <> me
  on conflict (user_id, blocked_id) do nothing;

  -- Removing the guest's profile clears whatever is left of theirs: memberships,
  -- leftover reactions and answers, and any phones registered for notifications.
  delete from profiles where id = guest;

  return moved;
end;
$$;

revoke all on function public.claim_transfer(text) from public, anon;
grant execute on function public.claim_transfer(text) to authenticated;
