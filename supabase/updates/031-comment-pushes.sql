-- SomeDaisy update 031: notifications for comments, and for reactions to comments
--
-- Before running: run updates 001 (push notifications), 003 (comments), 010 (notification polish)
-- and 026 (reactions on comments) first. Then paste this whole file into the Supabase SQL editor
-- and run it once. It is safe to run again.
--
-- What it is for: until now a comment reached one phone only, that of the person who added the
-- idea, and a reaction to a comment reached nobody. So a friend answering your comment on someone
-- else's idea was silent, and so was every heart left on something you wrote.
--
-- What it changes:
--   * A comment now notifies everyone else in the group, not only the person who added the idea.
--     "Comments" on the Notifications page switches these off, as before.
--   * A reaction to a comment now notifies the person who wrote the comment. "Reactions" on the
--     Notifications page switches these off, together with reactions to ideas.
--   * Tapping either one opens that idea's comments.
--
-- What stays as it was: nobody is told about their own comment or reaction, a muted group stays
-- silent (update 010), and someone who has left the group hears nothing.
--
-- Kept few on purpose:
--   * Several comments from one person on the same idea within ten minutes send one notification,
--     unless someone else has commented in between.
--   * A person's reaction to a comment sends one notification in ten minutes. Changing the emoji,
--     or taking it off and putting it back, stays quiet.

do $$
begin
  if to_regclass('public.comments') is null then
    raise exception 'Run update 003 (comments) first';
  end if;
  if to_regprocedure('public.push_send(uuid[], uuid, text, text, timestamptz, uuid)') is null then
    raise exception 'Run update 010 (notification polish) first';
  end if;
  if to_regclass('public.comment_reactions') is null then
    raise exception 'Run update 026 (reactions on comments) first';
  end if;
end;
$$;

-- ---------- A comment: everyone else in the group ----------

-- The same function as in update 010, except for who hears: every other member who wants to hear
-- about comments, where it was only the person who added the idea.
create or replace function public.push_on_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  idea_title text;
  hearers uuid[];
begin
  select i.title into idea_title from ideas i where i.id = new.idea_id;
  if idea_title is null then
    return new;
  end if;

  -- One push per burst: more comments from the same person within ten minutes stay quiet,
  -- unless someone else has commented in between.
  if exists (
    select 1 from comments earlier
     where earlier.idea_id = new.idea_id
       and earlier.user_id = new.user_id
       and earlier.id <> new.id
       and earlier.created_at > now() - interval '10 minutes'
       and not exists (
             select 1 from comments answer
              where answer.idea_id = new.idea_id
                and answer.user_id <> new.user_id
                and answer.created_at >= earlier.created_at
           )
  ) then
    return new;
  end if;

  select coalesce(array_agg(m.user_id), '{}')
    into hearers
    from group_members m
   where m.group_id = new.group_id
     and m.user_id <> new.user_id
     and not exists (select 1 from notification_settings s where s.user_id = m.user_id and not s.comments);

  if cardinality(hearers) = 0 then
    return new;
  end if;

  perform push_send(
    hearers,
    new.group_id,
    (select name from groups where id = new.group_id),
    coalesce((select name from profiles where id = new.user_id), 'Someone')
      || ' commented on ' || idea_title || ': ' || new.body,
    null,
    new.idea_id
  );
  return new;
end;
$$;

drop trigger if exists push_comment on public.comments;
create trigger push_comment
  after insert on public.comments
  for each row execute function public.push_on_comment();

-- ---------- A reaction to a comment: whoever wrote the comment ----------

-- When each person's reaction to each comment last sent a notification, so that taking a reaction
-- off and putting it back does not send another straight away.
create table if not exists public.comment_reaction_pushes (
  comment_id uuid not null references public.comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,   -- who reacted
  sent_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

-- Nobody reads or writes this from the app. Only the function below touches it.
alter table public.comment_reaction_pushes enable row level security;
revoke all on public.comment_reaction_pushes from anon, authenticated;

-- Someone reacted to a comment. Only the person who wrote the comment hears about it, and only if
-- they are still in the group, want to hear about reactions, and it was not their own reaction.
-- Nothing here can undo the reaction: whatever goes wrong, the reaction is still saved.
create or replace function public.push_on_comment_reaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  about record;
begin
  select c.user_id, c.body, c.idea_id, c.group_id into about from comments c where c.id = new.comment_id;

  if about.user_id is null or about.user_id = new.user_id then
    return new;
  end if;
  if not exists (select 1 from group_members where group_id = about.group_id and user_id = about.user_id) then
    return new;
  end if;
  if exists (select 1 from notification_settings where user_id = about.user_id and not reactions) then
    return new;
  end if;
  if exists (
    select 1 from comment_reaction_pushes p
     where p.comment_id = new.comment_id
       and p.user_id = new.user_id
       and p.sent_at > now() - interval '10 minutes'
  ) then
    return new;
  end if;

  insert into comment_reaction_pushes (comment_id, user_id, sent_at)
  values (new.comment_id, new.user_id, now())
  on conflict (comment_id, user_id) do update set sent_at = excluded.sent_at;

  perform push_send(
    array[about.user_id],
    about.group_id,
    (select name from groups where id = about.group_id),
    coalesce((select name from profiles where id = new.user_id), 'Someone')
      || ' reacted ' || new.emoji || ' to your comment: ' || about.body,
    null,
    about.idea_id
  );
  return new;
exception when others then
  raise warning 'SomeDaisy push about a reaction to a comment not sent: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.push_on_comment_reaction() from public, anon, authenticated;

-- Only a new reaction. Changing its emoji is an update, and says nothing.
drop trigger if exists push_comment_reaction on public.comment_reactions;
create trigger push_comment_reaction
  after insert on public.comment_reactions
  for each row execute function public.push_on_comment_reaction();
