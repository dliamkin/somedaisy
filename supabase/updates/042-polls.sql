-- SomeDaisy update 042: polls
--
-- Before running: run update 041 (block a person) first, and before it any earlier update this
-- database has not had yet. This one also needs 011 (link previews) and 030 (reports). Then
-- paste this whole file into the Supabase SQL editor and run it once. It is safe to run again.
-- For a vote to show up on other people's screens as it is saved, run update 016 (live updates)
-- before this one; without it, it shows within 20 seconds.
--
-- What it is for: a group puts a set of options to a vote. Everyone picks a first choice, and a
-- second if the poll asks for two. A group planning a trip has a "Barcelona" list of fifteen
-- things to do, and twenty-five places to stay to choose between. Those twenty-five must not
-- flood the list, and the one that wins should end up on it.
--
-- How it works: every option is an idea, with its own page, picture, link, note and comments.
-- While an idea is an option in an open poll, the poll holds it: it shows in the poll and not
-- among the group's ideas. When the poll is closed, the winner goes on a list as an ordinary
-- idea, marked as the group's pick. An option that was made for the poll and did not win stays
-- with the closed poll, off every list, until someone puts it on one. An idea that was borrowed
-- from a list goes back to its own list.
--
-- What it adds:
--   * polls: the question, how many options each person picks (1 or 2), the list the winner
--     goes on, who started it, and once it is closed, when, who by and what won.
--   * poll_options: the ideas in each poll, and whether each was made for the poll or borrowed.
--   * poll_votes: who has voted in each poll, and nothing else. Everyone in the group can read it.
--   * poll_picks: what each person chose. A person can read a poll's picks only once they have
--     voted in it themselves, or once it is closed. The database keeps that rule, not the screen.
--   * poll_nudges: when each person was last nudged about each poll. The app cannot read it.
--   * ideas.poll_id: the poll that holds the idea, or empty. ideas.group_pick_at: when the idea
--     won a poll, or empty. The app cannot change either directly.
--   * The functions that are the only way any of this is written: start_poll, add_poll_options,
--     remove_poll_option, rename_poll, save_poll_picks, clear_poll_picks, close_poll,
--     reopen_poll, delete_poll, release_poll_option and nudge_poll. Each takes the person from
--     who is signed in, and each checks that they are in the group.
--   * Three notifications, all switched off by "Nudges" on the Notifications page, and none for
--     a muted group, or for someone who muted the list the poll's winner goes on:
--       - to everyone else in the group, when a poll is started;
--       - to the members who have not voted, when someone taps "Nudge". A person gets one about
--         the same poll in 24 hours at most, whoever taps;
--       - to everyone else in the group, when a poll is closed with a winner.
--     Tapping one opens the poll. Older copies of the app open the group's page instead.
--   * A poll's question can be reported, like an idea or a comment (update 030).
--
-- The rules it keeps:
--   * A question has 80 characters at most, and a poll 2 to 30 options when it starts.
--   * An idea is in one open poll at a time. An idea with a date, one that is done, and one the
--     group is finding a day for cannot go in a poll. An idea a poll holds cannot be given a
--     date or marked as done.
--   * Scores: with one pick each, an option's score is how many people picked it. With two, a
--     first choice counts 2 and a second counts 1. Highest score first. Level on score, the one
--     with more first choices is ahead. Still level, they share a place. The app works it out
--     the same way (src/lib/polls.ts), and a test checks that the two agree.
--   * Anyone in the group can close a poll. A poll never closes by itself. Closing can be undone
--     for 10 minutes, by anyone in the group, and everything goes back as it was.
--   * Someone who leaves the group takes their votes with them. Deleting an account removes
--     them too. Polls they started stay, with no name on them, as ideas do.
--   * A guest who signs in to an account keeps their votes, unless the account has already
--     voted in the same poll.
--   * A poll earns no points.
--
-- A copy of the app from before this update does not know that a poll holds an idea. It shows a
-- poll's options among the group's ideas, and shows no polls. Trying to give one of those ideas
-- a date there, or to mark it as done, is refused with a sentence that says why.
--
-- It re-issues four functions from earlier updates, each with one addition: claim_transfer from
-- update 041, and report, report_tell_admins and admin_reports from update 030. If update 030,
-- 038 or 041 is ever run again, run this one again after it: each puts back an older copy.

do $$
begin
  if to_regclass('public.blocks') is null then
    raise exception 'Run update 041 (block a person) first';
  end if;
  if to_regclass('public.reports') is null then
    raise exception 'Run update 030 (reports) first';
  end if;
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'ideas' and column_name = 'image_url'
  ) then
    raise exception 'Run update 011 (link previews) first';
  end if;
end;
$$;

-- ---------- Tables ----------

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  question text not null check (char_length(question) between 1 and 80),
  -- How many options each person chooses: one, or a first and a second.
  picks int not null default 1 check (picks in (1, 2)),
  -- The list the winner goes on, if it was made for the poll. Options made for the poll are kept
  -- on this list while the poll holds them.
  list_id uuid references public.lists (id) on delete set null,
  -- Someone who deletes their account leaves the poll behind, with no name on it.
  started_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Empty while the poll is open.
  closed_at timestamptz,
  closed_by uuid references public.profiles (id) on delete set null,
  -- What won, with a copy of its name, so a closed poll still reads right if the idea is later
  -- deleted. Both empty for a poll that was closed with no votes.
  winner_idea uuid references public.ideas (id) on delete set null,
  winner_title text
);

create table if not exists public.poll_options (
  poll_id uuid not null references public.polls (id) on delete cascade,
  idea_id uuid not null references public.ideas (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  -- True for an option made for the poll. False for an idea borrowed from a list.
  made boolean not null,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- The order options were added in: a number that only ever goes up. Options made in one call
  -- share a moment, so the moment alone cannot say which of them came first.
  seq bigint generated always as identity,
  primary key (poll_id, idea_id)
);
-- For a table made by an earlier copy of this file.
alter table public.poll_options add column if not exists seq bigint generated always as identity;

-- Who has voted. A row here says that a person has voted in a poll, and not what they chose.
create table if not exists public.poll_votes (
  poll_id uuid not null references public.polls (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  voted_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

-- What they chose. `place` is 1 for a first choice and 2 for a second. A person has one of each
-- at most in a poll, and never the same idea twice. A pick goes when its option does, and when
-- the person's vote does.
create table if not exists public.poll_picks (
  poll_id uuid not null,
  user_id uuid not null,
  idea_id uuid not null,
  place int not null check (place in (1, 2)),
  group_id uuid not null references public.groups (id) on delete cascade,
  primary key (poll_id, user_id, place),
  unique (poll_id, user_id, idea_id),
  foreign key (poll_id, user_id) references public.poll_votes (poll_id, user_id) on delete cascade,
  foreign key (poll_id, idea_id) references public.poll_options (poll_id, idea_id) on delete cascade
);

-- When each person was last nudged about each poll.
create table if not exists public.poll_nudges (
  poll_id uuid not null references public.polls (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,   -- who was nudged
  sent_by uuid references public.profiles (id) on delete set null,           -- who tapped "Nudge"
  sent_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

create index if not exists polls_group_idx on public.polls (group_id);
create index if not exists poll_options_group_idx on public.poll_options (group_id);
create index if not exists poll_options_idea_idx on public.poll_options (idea_id);
create index if not exists poll_votes_group_idx on public.poll_votes (group_id);
create index if not exists poll_picks_group_idx on public.poll_picks (group_id);
create index if not exists poll_picks_option_idx on public.poll_picks (poll_id, idea_id);

-- ---------- The two new things on an idea ----------

-- The poll that holds the idea. Set while the idea is an option in an open poll, and left set
-- on an option that was made for a poll and did not win. This is the one thing every list of
-- ideas checks. Deleting the poll lets the idea go.
alter table public.ideas add column if not exists poll_id uuid references public.polls (id) on delete set null;
-- When the idea won a poll. It stays if the poll is later deleted.
alter table public.ideas add column if not exists group_pick_at timestamptz;

create index if not exists ideas_poll_idx on public.ideas (poll_id) where poll_id is not null;

-- Any member can change an idea, but not these two things: only the functions below can, which
-- run as the owner of the tables rather than as the person using the app. And an idea a poll
-- holds has no date and is not done, whoever asks.
create or replace function public.ideas_poll_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.poll_id is not null or new.group_pick_at is not null then
        raise exception 'That part of an idea cannot be changed directly';
      end if;
    elsif new.poll_id is distinct from old.poll_id or new.group_pick_at is distinct from old.group_pick_at then
      raise exception 'That part of an idea cannot be changed directly';
    end if;
  end if;

  -- Read as a whole row for the mark on a checklist, which is there only after update 033.
  if new.poll_id is not null
     and (new.planned_for is not null or new.done_at is not null or to_jsonb(new) ->> 'checked_at' is not null) then
    if tg_op = 'UPDATE' and old.poll_id is not null then
      if new.planned_for is not null then
        raise exception 'This idea is an option in a poll. It can have a date once it is on a list.';
      end if;
      raise exception 'This idea is an option in a poll. It can be marked as done once it is on a list.';
    end if;
    raise exception 'An idea with a date, or one that is done, cannot go in a poll';
  end if;
  return new;
end;
$$;

revoke all on function public.ideas_poll_guard() from public, anon, authenticated;

drop trigger if exists ideas_poll_guard on public.ideas;
create trigger ideas_poll_guard
  before insert or update on public.ideas
  for each row execute function public.ideas_poll_guard();

-- ---------- Access rules ----------

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.poll_picks enable row level security;
-- Nobody reads or writes this from the app. Only nudge_poll, below, touches it.
alter table public.poll_nudges enable row level security;

-- Whether the signed-in person may see what people chose in a poll: they are in its group, and
-- either they have voted in it themselves or it is closed. Before that they may know who has
-- voted (poll_votes), but not what anyone chose.
create or replace function public.sees_poll_picks(p_poll uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
      from polls q
     where q.id = p_poll
       and exists (select 1 from group_members m where m.group_id = q.group_id and m.user_id = auth.uid())
       and (q.closed_at is not null
            or exists (select 1 from poll_votes v where v.poll_id = q.id and v.user_id = auth.uid()))
  );
$$;

revoke all on function public.sees_poll_picks(uuid) from public, anon;
grant execute on function public.sees_poll_picks(uuid) to authenticated;

-- Members read their group's polls, the options in them and who has voted. There is no rule for
-- writing any of these four tables: only the functions below write.
drop policy if exists "polls_select" on public.polls;
create policy "polls_select" on public.polls for select to authenticated
  using (public.is_member(group_id));

drop policy if exists "poll_options_select" on public.poll_options;
create policy "poll_options_select" on public.poll_options for select to authenticated
  using (public.is_member(group_id));

drop policy if exists "poll_votes_select" on public.poll_votes;
create policy "poll_votes_select" on public.poll_votes for select to authenticated
  using (public.is_member(group_id));

drop policy if exists "poll_picks_select" on public.poll_picks;
create policy "poll_picks_select" on public.poll_picks for select to authenticated
  using (public.sees_poll_picks(poll_id));

-- ---------- Keeping votes tidy ----------

-- A pick went, because its option was removed from an open poll or its idea was deleted. If it
-- was the person's first choice and they have a second, the second is their first choice now.
-- If it was all they had, they have not voted any more, so they can vote again and be waited
-- for. A closed poll is left as it stood.
create or replace function public.tidy_poll_picks()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from polls q where q.id = old.poll_id and q.closed_at is null) then
    return old;
  end if;
  if exists (select 1 from poll_picks k where k.poll_id = old.poll_id and k.user_id = old.user_id) then
    update poll_picks k
       set place = 1
     where k.poll_id = old.poll_id
       and k.user_id = old.user_id
       and k.place = 2
       and not exists (
             select 1 from poll_picks f
              where f.poll_id = old.poll_id and f.user_id = old.user_id and f.place = 1
           );
  else
    delete from poll_votes v where v.poll_id = old.poll_id and v.user_id = old.user_id;
  end if;
  return old;
end;
$$;

revoke all on function public.tidy_poll_picks() from public, anon, authenticated;

drop trigger if exists tidy_poll_picks on public.poll_picks;
create trigger tidy_poll_picks
  after delete on public.poll_picks
  for each row execute function public.tidy_poll_picks();

-- Someone left a group, or was taken out of it: their votes there go with them.
create or replace function public.forget_poll_votes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from poll_votes where group_id = old.group_id and user_id = old.user_id;
  delete from poll_nudges n
   where n.user_id = old.user_id
     and exists (select 1 from polls q where q.id = n.poll_id and q.group_id = old.group_id);
  return old;
end;
$$;

revoke all on function public.forget_poll_votes() from public, anon, authenticated;

drop trigger if exists forget_poll_votes on public.group_members;
create trigger forget_poll_votes
  after delete on public.group_members
  for each row execute function public.forget_poll_votes();

-- ---------- How a poll stands ----------

-- Every option of a poll with its score, how many first choices it has, and its place. Options
-- level on score and on first choices share a place. `src/lib/polls.ts` follows the same rule.
-- Only the database asks: the app works the standings out from the picks it is allowed to read.
create or replace function public.poll_standing(p_poll uuid)
returns table (idea_id uuid, score int, firsts int, place int)
language sql
stable
security definer
set search_path = public
as $$
  with tally as (
    select o.idea_id as option_id,
           coalesce(sum(case when k.place = 1 and q.picks = 2 then 2 else 1 end) filter (where k.user_id is not null), 0)::int as points,
           (count(*) filter (where k.place = 1))::int as first_choices
      from poll_options o
      join polls q on q.id = o.poll_id
      left join poll_picks k on k.poll_id = o.poll_id and k.idea_id = o.idea_id
     where o.poll_id = p_poll
     group by o.idea_id
  )
  select t.option_id, t.points, t.first_choices, (rank() over (order by t.points desc, t.first_choices desc))::int
    from tally t;
$$;

revoke all on function public.poll_standing(uuid) from public, anon, authenticated;

-- ---------- Shared by the functions below ----------

-- The poll, for the signed-in person, held still until what they are doing to it is saved. The
-- same answer whether the poll is not there or is in someone else's group.
create or replace function public.poll_for_member(p_poll uuid)
returns public.polls
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  found_poll polls;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  select * into found_poll from polls q where q.id = p_poll for update;
  if not found or not exists (select 1 from group_members m where m.group_id = found_poll.group_id and m.user_id = me) then
    raise exception 'That poll is not in one of your groups';
  end if;
  return found_poll;
end;
$$;

revoke all on function public.poll_for_member(uuid) from public, anon, authenticated;

-- Send a notification about a poll to some of its group. Left out: whoever has switched nudges
-- off, and whoever has muted the list the poll's winner goes on. push_send then leaves out a
-- muted group, and whoever has blocked the person this is from. It carries the poll and no idea,
-- so the app opens the poll, and a copy of the app from before this update opens the group.
create or replace function public.poll_tell(p_poll uuid, p_users uuid[], p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  about polls;
begin
  select * into about from polls q where q.id = p_poll;
  if not found then
    return;
  end if;
  perform push_send(
    array(
      select u
        from unnest(p_users) as u
       where not exists (select 1 from notification_settings s where s.user_id = u and not s.nudges)
         and not exists (select 1 from list_mutes lm where lm.user_id = u and lm.list_id = about.list_id)
    ),
    about.group_id,
    (select g.name from groups g where g.id = about.group_id),
    p_body,
    null::timestamptz,
    null::uuid,
    'poll:' || p_poll::text
  );
exception when others then
  -- A notification that cannot be sent must not undo what it was about.
  raise warning 'SomeDaisy could not tell the group about a poll: %', sqlerrm;
end;
$$;

revoke all on function public.poll_tell(uuid, uuid[], text) from public, anon, authenticated;

-- Put options in a poll: new ones, made for it, and ideas borrowed from the group's lists.
-- `p_new` is a list of {title, link, note, image_url}. A new option is an idea on the list the
-- poll's winner goes on, held by the poll from the start. Answers with how many were added.
create or replace function public.poll_take_options(p_poll uuid, p_new jsonb, p_borrowed uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  into_poll polls;
  item jsonb;
  option_name text;
  web text;
  shown text;
  made_id uuid;
  made_link text;
  lent uuid;
  lent_idea record;
  added int := 0;
begin
  select * into into_poll from polls q where q.id = p_poll;

  for item in select * from jsonb_array_elements(case when jsonb_typeof(p_new) = 'array' then p_new else '[]'::jsonb end)
  loop
    option_name := btrim(regexp_replace(coalesce(item ->> 'title', ''), '\s+', ' ', 'g'));
    if option_name = '' then
      raise exception 'Every option needs a name';
    end if;
    if char_length(option_name) > 120 then
      raise exception 'An option''s name can have 120 characters at most';
    end if;
    if into_poll.list_id is null then
      raise exception 'The list this poll''s winner goes on has been removed. Start a new poll instead.';
    end if;
    web := nullif(btrim(coalesce(item ->> 'link', '')), '');
    -- The picture a link gave: only a secure web address, the rule update 011 keeps.
    shown := item ->> 'image_url';
    if web is null or shown is null or char_length(shown) > 2000 or shown !~* '^https://[^[:space:]]+$' then
      shown := null;
    end if;

    insert into ideas (group_id, list_id, title, link, note, image_url, added_by, poll_id)
    values (into_poll.group_id, into_poll.list_id, option_name, web, nullif(btrim(coalesce(item ->> 'note', '')), ''), shown, me, into_poll.id)
    returning id, link into made_id, made_link;
    -- A link that was not a web address is dropped as the idea is saved, and its picture goes with it.
    if made_link is null and shown is not null then
      update ideas set image_url = null where id = made_id;
    end if;

    insert into poll_options (poll_id, idea_id, group_id, made, added_by)
    values (into_poll.id, made_id, into_poll.group_id, true, me);
    added := added + 1;
  end loop;

  -- In the order they were given, each once.
  for lent in
    select b from unnest(coalesce(p_borrowed, '{}'::uuid[])) with ordinality as given (b, at)
     where b is not null
     group by b
     order by min(at)
  loop
    select i.title, i.group_id, i.planned_for, i.done_at, i.poll_id, to_jsonb(i) ->> 'checked_at' as checked
      into lent_idea
      from ideas i
     where i.id = lent
       for update;
    if not found or lent_idea.group_id <> into_poll.group_id then
      raise exception 'That idea is not in this group';
    end if;
    -- Already an option here: nothing to do.
    if lent_idea.poll_id = into_poll.id then
      continue;
    end if;
    if lent_idea.poll_id is not null then
      raise exception '% is in another poll', lent_idea.title;
    end if;
    if lent_idea.done_at is not null or lent_idea.checked is not null then
      raise exception '% is already done', lent_idea.title;
    end if;
    if lent_idea.planned_for is not null then
      raise exception '% has a date already', lent_idea.title;
    end if;
    if exists (select 1 from date_asks a where a.idea_id = lent) then
      raise exception 'Your group is finding a day for %', lent_idea.title;
    end if;

    update ideas set poll_id = into_poll.id where id = lent;
    insert into poll_options (poll_id, idea_id, group_id, made, added_by)
    values (into_poll.id, lent, into_poll.group_id, false, me)
    on conflict (poll_id, idea_id) do nothing;
    added := added + 1;
  end loop;

  if (select count(*) from poll_options o where o.poll_id = into_poll.id) > 30 then
    raise exception 'A poll can have 30 options at most';
  end if;
  return added;
end;
$$;

revoke all on function public.poll_take_options(uuid, jsonb, uuid[]) from public, anon, authenticated;

-- ---------- Starting a poll ----------

-- Make a poll, its new options and its borrowed ones in one go, so a poll can never be half
-- made. Everyone else in the group is told. Answers with the poll's id.
create or replace function public.start_poll(
  p_group uuid,
  p_question text,
  p_picks int,
  p_list uuid,
  p_new jsonb default '[]'::jsonb,
  p_borrowed uuid[] default '{}'::uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  words text := btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g'));
  made_poll uuid;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  -- The same answer whether the group is not there or the person is not in it.
  if p_group is null or not exists (select 1 from group_members m where m.group_id = p_group and m.user_id = me) then
    raise exception 'That group is not one of yours';
  end if;
  if words = '' then
    raise exception 'A poll needs a question';
  end if;
  if char_length(words) > 80 then
    raise exception 'A question can have 80 characters at most';
  end if;
  if p_picks is null or p_picks not in (1, 2) then
    raise exception 'Each person picks one option, or their top two';
  end if;
  if p_list is null or not exists (select 1 from lists l where l.id = p_list and l.group_id = p_group) then
    raise exception 'That list is not in this group';
  end if;

  insert into polls (group_id, question, picks, list_id, started_by)
  values (p_group, words, p_picks, p_list, me)
  returning id into made_poll;

  perform poll_take_options(made_poll, p_new, p_borrowed);
  if (select count(*) from poll_options o where o.poll_id = made_poll) < 2 then
    raise exception 'A poll needs at least two options';
  end if;

  perform poll_tell(
    made_poll,
    array(select m.user_id from group_members m where m.group_id = p_group and m.user_id <> me),
    coalesce((select p.name from profiles p where p.id = me), 'Someone') || ' started a poll: ' || words
  );
  return made_poll;
end;
$$;

revoke all on function public.start_poll(uuid, text, int, uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.start_poll(uuid, text, int, uuid, jsonb, uuid[]) to authenticated;

-- ---------- Changing an open poll ----------

-- Add options to an open poll. Anyone in the group can. It stays quiet. Answers with how many
-- were added.
create or replace function public.add_poll_options(p_poll uuid, p_new jsonb default '[]'::jsonb, p_borrowed uuid[] default '{}'::uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  open_poll polls;
begin
  open_poll := poll_for_member(p_poll);
  if open_poll.closed_at is not null then
    raise exception 'That poll is closed';
  end if;
  return poll_take_options(open_poll.id, p_new, p_borrowed);
end;
$$;

revoke all on function public.add_poll_options(uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.add_poll_options(uuid, jsonb, uuid[]) to authenticated;

-- Take one option out of an open poll. A borrowed idea goes back to its list. An option made
-- for the poll is deleted, with its comments. Either way, people's picks of it go with it.
-- Answers with how many people had picked it.
create or replace function public.remove_poll_option(p_poll uuid, p_idea uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  open_poll polls;
  was_made boolean;
  pickers int;
begin
  open_poll := poll_for_member(p_poll);
  if open_poll.closed_at is not null then
    raise exception 'That poll is closed';
  end if;
  select o.made into was_made from poll_options o where o.poll_id = open_poll.id and o.idea_id = p_idea;
  if not found then
    raise exception 'That is not an option in this poll';
  end if;
  select count(distinct k.user_id)::int into pickers from poll_picks k where k.poll_id = open_poll.id and k.idea_id = p_idea;

  if was_made then
    -- The option and the picks of it go with the idea.
    delete from ideas where id = p_idea;
  else
    delete from poll_options o where o.poll_id = open_poll.id and o.idea_id = p_idea;
    update ideas set poll_id = null where id = p_idea and poll_id = open_poll.id;
  end if;
  return pickers;
end;
$$;

revoke all on function public.remove_poll_option(uuid, uuid) from public, anon;
grant execute on function public.remove_poll_option(uuid, uuid) to authenticated;

-- Change the question of an open poll. Anyone in the group can.
create or replace function public.rename_poll(p_poll uuid, p_question text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  open_poll polls;
  words text := btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g'));
begin
  open_poll := poll_for_member(p_poll);
  if open_poll.closed_at is not null then
    raise exception 'That poll is closed';
  end if;
  if words = '' then
    raise exception 'A poll needs a question';
  end if;
  if char_length(words) > 80 then
    raise exception 'A question can have 80 characters at most';
  end if;
  update polls set question = words where id = open_poll.id;
end;
$$;

revoke all on function public.rename_poll(uuid, text) from public, anon;
grant execute on function public.rename_poll(uuid, text) to authenticated;

-- ---------- Voting ----------

-- Save the signed-in person's vote in an open poll, in place of any they saved before: a first
-- choice, and a second where the poll asks for two. The second is never required. It stays quiet.
create or replace function public.save_poll_picks(p_poll uuid, p_first uuid, p_second uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  open_poll polls;
  first_voted timestamptz;
begin
  open_poll := poll_for_member(p_poll);
  if open_poll.closed_at is not null then
    raise exception 'That poll is closed';
  end if;
  if p_first is null then
    raise exception 'Choose an option first';
  end if;
  if p_second is not null and open_poll.picks < 2 then
    raise exception 'This poll asks for one choice';
  end if;
  if p_second = p_first then
    raise exception 'Your second choice has to be a different option';
  end if;
  if not exists (select 1 from poll_options o where o.poll_id = open_poll.id and o.idea_id = p_first)
     or (p_second is not null and not exists (select 1 from poll_options o where o.poll_id = open_poll.id and o.idea_id = p_second)) then
    raise exception 'That is not an option in this poll';
  end if;

  -- When they first voted stands, however often they change their mind.
  select v.voted_at into first_voted from poll_votes v where v.poll_id = open_poll.id and v.user_id = me;
  delete from poll_picks k where k.poll_id = open_poll.id and k.user_id = me;
  insert into poll_votes (poll_id, user_id, group_id, voted_at)
  values (open_poll.id, me, open_poll.group_id, coalesce(first_voted, now()))
  on conflict (poll_id, user_id) do nothing;
  insert into poll_picks (poll_id, user_id, idea_id, place, group_id)
  values (open_poll.id, me, p_first, 1, open_poll.group_id);
  if p_second is not null then
    insert into poll_picks (poll_id, user_id, idea_id, place, group_id)
    values (open_poll.id, me, p_second, 2, open_poll.group_id);
  end if;
end;
$$;

revoke all on function public.save_poll_picks(uuid, uuid, uuid) from public, anon;
grant execute on function public.save_poll_picks(uuid, uuid, uuid) to authenticated;

-- Take the signed-in person's vote back, in an open poll. They are waited for again.
create or replace function public.clear_poll_picks(p_poll uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  open_poll polls;
begin
  open_poll := poll_for_member(p_poll);
  if open_poll.closed_at is not null then
    raise exception 'That poll is closed';
  end if;
  delete from poll_votes v where v.poll_id = open_poll.id and v.user_id = me;
end;
$$;

revoke all on function public.clear_poll_picks(uuid) from public, anon;
grant execute on function public.clear_poll_picks(uuid) to authenticated;

-- ---------- Closing, and afterwards ----------

-- Close a poll. Anyone in the group can. The winner is worked out here, from the votes as they
-- stand at this moment:
--   * one option ahead: it wins. `p_winner`, when given, has to be that option, so a screen that
--     has fallen behind the votes cannot close the poll for the wrong one.
--   * a tie at the top: `p_winner` says which of the tied options wins, and has to be one of them.
--   * nobody has voted: it closes with no winner.
-- The winner is let go and marked as the group's pick. If it was made for the poll, it is on the
-- poll's list from now on. Every borrowed idea goes back to its own list. Every other option
-- made for the poll stays with the closed poll. Everyone else in the group is told what won.
-- Answers with the winner, or nothing when there is none.
create or replace function public.close_poll(p_poll uuid, p_winner uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  open_poll polls;
  ahead uuid[];
  won uuid;
  won_made boolean;
  won_title text;
begin
  open_poll := poll_for_member(p_poll);
  if open_poll.closed_at is not null then
    raise exception 'That poll is already closed';
  end if;

  if exists (select 1 from poll_picks k where k.poll_id = open_poll.id) then
    select coalesce(array_agg(s.idea_id), '{}') into ahead from poll_standing(open_poll.id) s where s.place = 1;
    if p_winner is not null then
      if not (p_winner = any (ahead)) then
        raise exception 'That option is not ahead any more. Look at how the poll stands and try again.';
      end if;
      won := p_winner;
    elsif cardinality(ahead) = 1 then
      won := ahead[1];
    else
      raise exception 'It is a tie. Choose which one wins.';
    end if;
  elsif p_winner is not null then
    raise exception 'Nobody has voted, so there is no winner to choose';
  end if;

  if won is not null then
    select o.made into won_made from poll_options o where o.poll_id = open_poll.id and o.idea_id = won;
    update ideas i
       set poll_id = null,
           group_pick_at = now(),
           list_id = case when won_made and open_poll.list_id is not null then open_poll.list_id else i.list_id end
     where i.id = won
    returning i.title into won_title;
  end if;

  -- Every borrowed idea goes back to its own list.
  update ideas i
     set poll_id = null
   where i.poll_id = open_poll.id
     and exists (select 1 from poll_options o where o.poll_id = open_poll.id and o.idea_id = i.id and not o.made);

  update polls
     set closed_at = now(), closed_by = me, winner_idea = won, winner_title = won_title
   where id = open_poll.id;

  if won is not null then
    perform poll_tell(
      open_poll.id,
      array(select m.user_id from group_members m where m.group_id = open_poll.group_id and m.user_id <> me),
      'The group picked ' || won_title || '.'
    );
  end if;
  return won;
end;
$$;

revoke all on function public.close_poll(uuid, uuid) from public, anon;
grant execute on function public.close_poll(uuid, uuid) to authenticated;

-- Undo closing a poll, for 10 minutes afterwards, counted on the database's own clock. Anyone
-- in the group can. Everything goes back as it was: the poll is open, it holds its options
-- again, the winner loses its mark, and every vote is as it stood. True when it was undone.
-- False when the 10 minutes have passed, and then nothing changes. It is refused when one of the
-- options has since been given a date, marked as done or put in another poll.
create or replace function public.reopen_poll(p_poll uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  shut_poll polls;
  moved_on text;
begin
  shut_poll := poll_for_member(p_poll);
  if shut_poll.closed_at is null then
    raise exception 'That poll is still open';
  end if;
  if shut_poll.closed_at <= now() - interval '10 minutes' then
    return false;
  end if;

  select i.title into moved_on
    from poll_options o
    join ideas i on i.id = o.idea_id
   where o.poll_id = shut_poll.id
     and i.poll_id is distinct from shut_poll.id
     and (i.poll_id is not null or i.planned_for is not null or i.done_at is not null or to_jsonb(i) ->> 'checked_at' is not null)
   limit 1;
  if moved_on is not null then
    raise exception '% has moved on since the poll was closed, so closing it cannot be undone', moved_on;
  end if;

  -- The winner's mark goes. If it had won an earlier poll as well, that mark is the one it keeps.
  if shut_poll.winner_idea is not null then
    update ideas i
       set group_pick_at = (select max(q.closed_at) from polls q where q.winner_idea = i.id and q.id <> shut_poll.id)
     where i.id = shut_poll.winner_idea;
  end if;

  update ideas i
     set poll_id = shut_poll.id
   where i.poll_id is null
     and exists (select 1 from poll_options o where o.poll_id = shut_poll.id and o.idea_id = i.id);

  update polls set closed_at = null, closed_by = null, winner_idea = null, winner_title = null where id = shut_poll.id;
  return true;
end;
$$;

revoke all on function public.reopen_poll(uuid) from public, anon;
grant execute on function public.reopen_poll(uuid) to authenticated;

-- Delete a poll, open or closed. Anyone in the group can. Borrowed ideas go back to their lists.
-- For the options made for the poll that it still holds, `p_keep` decides: true lets them go to
-- the poll's list as ordinary ideas, and false deletes them for everyone, with their comments.
-- A winner that is already on a list is never touched, and keeps its mark.
create or replace function public.delete_poll(p_poll uuid, p_keep boolean default true)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  going polls;
begin
  going := poll_for_member(p_poll);

  if not coalesce(p_keep, true) then
    delete from ideas i
     where i.poll_id = going.id
       and exists (select 1 from poll_options o where o.poll_id = going.id and o.idea_id = i.id and o.made);
  end if;
  update ideas set poll_id = null where poll_id = going.id;
  delete from polls where id = going.id;
end;
$$;

revoke all on function public.delete_poll(uuid, boolean) from public, anon;
grant execute on function public.delete_poll(uuid, boolean) to authenticated;

-- Put an option that a closed poll still holds on a list. It is an ordinary idea from then on.
-- Anyone in the group can.
create or replace function public.release_poll_option(p_idea uuid, p_list uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  held record;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  select i.group_id, i.poll_id into held from ideas i where i.id = p_idea for update;
  -- The same answer whether the idea is not there or is in someone else's group.
  if not found or not exists (select 1 from group_members m where m.group_id = held.group_id and m.user_id = me) then
    raise exception 'That idea is not in one of your groups';
  end if;
  if held.poll_id is null then
    raise exception 'That idea is already on a list';
  end if;
  if exists (select 1 from polls q where q.id = held.poll_id and q.closed_at is null) then
    raise exception 'That poll is still open';
  end if;
  if p_list is null or not exists (select 1 from lists l where l.id = p_list and l.group_id = held.group_id) then
    raise exception 'That list is not in this group';
  end if;
  update ideas set poll_id = null, list_id = p_list where id = p_idea;
end;
$$;

revoke all on function public.release_poll_option(uuid, uuid) from public, anon;
grant execute on function public.release_poll_option(uuid, uuid) to authenticated;

-- ---------- Nudging ----------

-- Nudge the members who have not voted in an open poll. Returns the people nudged, which is
-- empty when everyone has voted or has already been nudged about this poll in the last 24
-- hours. Whoever has nudges switched off, or has muted the poll's list, is left out of the push
-- but still counts as nudged, so nobody can tell from the answer who has.
create or replace function public.nudge_poll(p_poll uuid)
returns uuid[]
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  open_poll polls;
  waiting uuid[];
begin
  open_poll := poll_for_member(p_poll);
  if open_poll.closed_at is not null then
    return '{}';
  end if;

  select coalesce(array_agg(m.user_id order by m.joined_at, m.user_id), '{}')
    into waiting
    from group_members m
   where m.group_id = open_poll.group_id
     and m.user_id <> me
     and not exists (select 1 from poll_votes v where v.poll_id = open_poll.id and v.user_id = m.user_id)
     and not exists (
           select 1 from poll_nudges n
            where n.poll_id = open_poll.id and n.user_id = m.user_id and n.sent_at > now() - interval '24 hours'
         );

  if cardinality(waiting) = 0 then
    return waiting;
  end if;

  insert into poll_nudges (poll_id, user_id, sent_by, sent_at)
  select open_poll.id, u, me, now() from unnest(waiting) as u
  on conflict (poll_id, user_id) do update set sent_by = excluded.sent_by, sent_at = excluded.sent_at;

  perform poll_tell(open_poll.id, waiting, 'Your group is waiting on your vote: ' || open_poll.question);
  return waiting;
end;
$$;

revoke all on function public.nudge_poll(uuid) from public, anon;
grant execute on function public.nudge_poll(uuid) to authenticated;

-- ---------- Moving a guest into an account ----------

-- The same function as in update 041, with one addition: the guest's polls and votes become the
-- account's. Where the account has already voted in a poll, its own vote stands.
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

  -- Polls the guest started or closed, and options the guest added, now belong to the account.
  update polls set started_by = me where started_by = guest;
  update polls set closed_by = me where closed_by = guest;
  update poll_options set added_by = me where added_by = guest;

  -- Votes: the guest's vote in a poll becomes the account's, with what it chose, except where
  -- the account has already voted in that poll.
  with handed as (
    insert into poll_votes (poll_id, user_id, group_id, voted_at)
    select v.poll_id, me, v.group_id, v.voted_at
      from poll_votes v
     where v.user_id = guest
       and not exists (select 1 from poll_votes mine where mine.poll_id = v.poll_id and mine.user_id = me)
    returning poll_id
  )
  insert into poll_picks (poll_id, user_id, idea_id, place, group_id)
  select k.poll_id, me, k.idea_id, k.place, k.group_id
    from poll_picks k
    join handed h on h.poll_id = k.poll_id
   where k.user_id = guest;

  -- Removing the guest's profile clears whatever is left of theirs: memberships,
  -- leftover reactions, answers and votes, and any phones registered for notifications.
  delete from profiles where id = guest;

  return moved;
end;
$$;

revoke all on function public.claim_transfer(text) from public, anon;
grant execute on function public.claim_transfer(text) to authenticated;

-- ---------- Reporting a poll's question ----------

-- A poll's question is words people write for each other, so it can be reported like an idea
-- or a comment (update 030). An option is an idea, and is reported as one.
alter table public.reports drop constraint if exists reports_kind_check;
alter table public.reports add constraint reports_kind_check check (kind in ('idea', 'comment', 'person', 'poll'));

-- The function from update 030, with one more kind of thing to name.
create or replace function public.report_tell_admins(p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  messages jsonb;
begin
  if to_regclass('public.push_tokens') is null then
    return;
  end if;

  select jsonb_agg(jsonb_build_object(
           'to', t.token,
           'title', 'SomeDaisy: a new report',
           'body', case p_kind
                     when 'idea' then 'An idea was reported.'
                     when 'comment' then 'A comment was reported.'
                     when 'poll' then 'A poll was reported.'
                     else 'A person was reported.'
                   end
                   || ' Open the admin page to read it.',
           'sound', 'default',
           'channelId', 'default',
           'data', jsonb_build_object('url', '/admin')
         ) order by t.token)
    into messages
    from public.push_tokens t
    join public.admins a on a.user_id = t.user_id;

  if messages is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := messages,
      headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
    );
  end if;
exception when others then
  raise warning 'SomeDaisy report notification not sent: %', sqlerrm;
end;
$$;

revoke all on function public.report_tell_admins(text) from public, anon, authenticated;

-- The function from update 030, with one addition: a poll can be reported, by anyone in its
-- group but whoever started it. `p_target` is then the poll's id, and the copy kept is its
-- question.
create or replace function public.report(p_kind text, p_group uuid, p_target uuid, p_reason text, p_note text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  words text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
  found_group text;
  thing jsonb;
  whose uuid;
  on_idea uuid;
  kept jsonb;
  taken boolean;
begin
  if me is null then
    raise exception 'Not signed in';
  end if;
  if p_kind is null or p_kind not in ('idea', 'comment', 'person', 'poll') then
    raise exception 'That cannot be reported';
  end if;
  if p_reason is null or p_reason not in ('hateful', 'sexual', 'spam', 'unsafe', 'other') then
    raise exception 'Choose what is wrong with it';
  end if;
  if char_length(words) > 500 then
    raise exception 'A report can have 500 characters of your own words at most';
  end if;

  -- The same answer for a group that does not exist and one the person is not in.
  if p_group is null or p_target is null or not public.is_member(p_group) then
    raise exception 'That is not in one of your groups';
  end if;
  select g.name into found_group from public.groups g where g.id = p_group;

  if p_kind = 'idea' then
    -- Read as a whole row, so that an idea is copied whichever of the later updates have been run.
    select to_jsonb(i) into thing from public.ideas i where i.id = p_target and i.group_id = p_group;
    if thing is null then
      raise exception 'That is not in one of your groups';
    end if;
    whose := (thing ->> 'added_by')::uuid;
    on_idea := p_target;
    kept := jsonb_strip_nulls(jsonb_build_object(
      'title', thing -> 'title',
      'note', thing -> 'note',
      'link', thing -> 'link',
      'picture', thing -> 'picture',
      'photo', thing -> 'photo' -> 'url'
    ));
  elsif p_kind = 'comment' then
    select to_jsonb(c) into thing from public.comments c where c.id = p_target and c.group_id = p_group;
    if thing is null then
      raise exception 'That is not in one of your groups';
    end if;
    whose := (thing ->> 'user_id')::uuid;
    if whose = me then
      raise exception 'You cannot report your own comment';
    end if;
    on_idea := (thing ->> 'idea_id')::uuid;
    kept := jsonb_strip_nulls(jsonb_build_object(
      'body', thing -> 'body',
      'idea', (select to_jsonb(i.title) from public.ideas i where i.id = on_idea)
    ));
  elsif p_kind = 'poll' then
    select to_jsonb(q) into thing from public.polls q where q.id = p_target and q.group_id = p_group;
    if thing is null then
      raise exception 'That is not in one of your groups';
    end if;
    whose := (thing ->> 'started_by')::uuid;
    if whose = me then
      raise exception 'You cannot report your own poll';
    end if;
    kept := jsonb_strip_nulls(jsonb_build_object('question', thing -> 'question'));
  else
    if p_target = me then
      raise exception 'You cannot report yourself';
    end if;
    if not exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = p_target) then
      raise exception 'That is not in one of your groups';
    end if;
    whose := p_target;
    kept := jsonb_strip_nulls(jsonb_build_object('name', (select to_jsonb(p.name) from public.profiles p where p.id = p_target)));
  end if;

  -- Someone who already has a report open about this is told so, before the day's limit is counted.
  if exists (select 1 from public.reports r where r.reporter = me and r.kind = p_kind and r.target = p_target and r.handled_at is null) then
    return false;
  end if;
  if (select count(*) from public.reports r where r.reporter = me and r.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'That is a lot of reports for one day';
  end if;

  insert into public.reports (kind, reason, note, reporter, reporter_name, group_id, group_name, target, idea_id, about, about_name, copy)
  values (
    p_kind,
    p_reason,
    words,
    me,
    (select p.name from public.profiles p where p.id = me),
    p_group,
    coalesce(found_group, ''),
    p_target,
    on_idea,
    -- Someone whose account is gone can no longer be pointed at.
    (select u.id from auth.users u where u.id = whose),
    (select p.name from public.profiles p where p.id = whose),
    coalesce(kept, '{}'::jsonb)
  )
  on conflict (reporter, kind, target) where handled_at is null do nothing;
  taken := found;

  if taken then
    perform public.report_tell_admins(p_kind);
  end if;
  return taken;
end;
$$;

revoke all on function public.report(text, uuid, uuid, text, text) from public, anon;
grant execute on function public.report(text, uuid, uuid, text, text) to authenticated;

-- The function from update 030, with one addition: whether a reported poll is still there.
create or replace function public.admin_reports(p_open boolean default true, p_limit int default 50, p_offset int default 0)
returns table (
  id uuid,
  created_at timestamptz,
  kind text,
  reason text,
  note text,
  copy jsonb,
  reporter uuid,
  reporter_name text,
  about uuid,
  about_name text,
  group_id uuid,
  group_name text,
  group_there boolean,
  there boolean,
  handled_at timestamptz,
  handled_note text,
  total bigint
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  waiting boolean := coalesce(p_open, true);
begin
  if not public.is_admin() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  return query
  select
    r.id,
    r.created_at,
    r.kind,
    r.reason,
    r.note,
    r.copy,
    r.reporter,
    r.reporter_name,
    r.about,
    r.about_name,
    r.group_id,
    r.group_name,
    exists (select 1 from public.groups g where g.id = r.group_id),
    case r.kind
      when 'idea' then exists (select 1 from public.ideas i where i.id = r.target)
      when 'comment' then exists (select 1 from public.comments c where c.id = r.target)
      when 'poll' then exists (select 1 from public.polls q where q.id = r.target)
      else exists (select 1 from public.group_members m where m.group_id = r.group_id and m.user_id = r.target)
    end,
    r.handled_at,
    r.handled_note,
    count(*) over ()
  from public.reports r
  where (r.handled_at is null) = waiting
  order by r.created_at desc, r.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke all on function public.admin_reports(boolean, int, int) from public, anon;
grant execute on function public.admin_reports(boolean, int, int) to authenticated;

-- ---------- Live updates ----------

-- The "something changed" signal from update 016, for the four new tables, so a vote someone
-- saves moves the cards and the standings on the others' screens straight away. Skipped when
-- that update has not been run; run this file again after it.
do $$
declare
  watched text;
begin
  if to_regprocedure('public.tell_group()') is not null then
    foreach watched in array array['polls', 'poll_options', 'poll_votes', 'poll_picks']
    loop
      execute format('drop trigger if exists tell_group on public.%I', watched);
      execute format('create trigger tell_group after insert or update or delete on public.%I for each row execute function public.tell_group()', watched);
    end loop;
  else
    raise notice 'Update 016 (live updates) has not been run, so votes reach other screens within 20 seconds. Run it, then run this file again.';
  end if;
end;
$$;
