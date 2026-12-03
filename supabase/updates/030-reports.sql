-- SomeDaisy update 030: report an idea, a comment or a person
--
-- Before running: run updates 003 (comments) and 020 (the admin page) first. Then paste this
-- whole file into the Supabase SQL editor and run it once. It is safe to run again.
--
-- What it is for: anyone in a group can report an idea, a comment or a person in that group, from
-- inside the app, when something breaks the terms of service. They choose what is wrong with it
-- and can add a few words. The report goes to the people who run SomeDaisy and to nobody else:
-- the group is not told, and neither is whoever it is about.
--
-- A report keeps a copy of what was reported, as it stood at that moment: an idea's name, note,
-- link and picture address, a comment's words, or a person's name. Whoever added it can change or
-- delete it a minute later, and the report still says what was there. The copy also stays when
-- the group or an account is deleted. The privacy policy says so (src/lib/privacy.ts).
--
-- Reading reports: the admin page (/admin) has a "Reports" tab. This is the one place that page
-- shows words people wrote, and only the words that were reported. An admin whose phone has
-- SomeDaisy's notifications on is also sent one when a report comes in. It says what kind of
-- thing was reported and nothing else.
--
-- Dealing with a report: the admin page only shows. Remove what needs removing in the Supabase
-- dashboard, as with everything else, then mark the report as dealt with by running this line
-- with the report's id, which the page shows under each report:
--
--   update public.reports set handled_at = now(), handled_note = 'What you did about it'
--   where id = '00000000-0000-0000-0000-000000000000';
--
-- A report that is dealt with moves to "Dealt with" on the page, and is removed for good a year
-- later by a daily job (when pg_cron is on, as update 009 asks).
--
-- What it adds:
--   * reports: the reports. Nobody can read or change it through the app.
--   * report: sends one. It is the only way a report gets in.
--   * admin_reports: what the admin page's "Reports" tab shows. It refuses anybody who is not on
--     the list of admins.
--   * remove_old_reports, and a daily job that runs it.
--
-- Limits: a person can have one report open about the same thing, and can send 20 in a day.
-- Nobody can report themselves or their own comment.

do $$
begin
  if to_regclass('public.comments') is null then
    raise exception 'Run update 003 (comments) first';
  end if;
  if to_regclass('public.admins') is null then
    raise exception 'Run update 020 (the admin page) first';
  end if;
end;
$$;

-- ---------- The reports ----------

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  -- What was reported, and what is wrong with it. The words for each reason are in the app
  -- (src/lib/reports.ts).
  kind text not null check (kind in ('idea', 'comment', 'person')),
  reason text not null check (reason in ('hateful', 'sexual', 'spam', 'unsafe', 'other')),
  -- What the person added in their own words, if anything.
  note text check (note is null or char_length(note) between 1 and 500),
  -- Who sent it. Empty once their account is gone. Their name is kept beside it.
  reporter uuid references auth.users (id) on delete set null,
  reporter_name text,
  -- The group it happened in. Not tied to the groups table, so the report outlives the group.
  group_id uuid not null,
  group_name text not null,
  -- The idea, the comment or the person, and for a comment the idea it is on.
  target uuid not null,
  idea_id uuid,
  -- Who it is about: whoever added the idea, wrote the comment, or the person themselves. Empty
  -- once their account is gone, or for an idea whose adder had already left.
  about uuid references auth.users (id) on delete set null,
  about_name text,
  -- What was there when it was reported.
  copy jsonb not null default '{}'::jsonb,
  -- Filled in by hand once it has been dealt with (see the top of this file).
  handled_at timestamptz,
  handled_note text
);

-- One open report from a person about the same thing.
create unique index if not exists reports_one_open on public.reports (reporter, kind, target) where handled_at is null;
create index if not exists reports_newest on public.reports (created_at desc);

-- Row level security with no rules at all: the app can neither read this table nor write to it.
-- Only the SQL editor, and the functions below, can.
alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;

-- ---------- Telling the admins ----------

-- Sends each admin's phone a notification that a report has come in. It carries what kind of
-- thing was reported and nothing else. Does nothing when notifications are not set up (update
-- 001), and a failure here never stops the report itself.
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
           'body', case p_kind when 'idea' then 'An idea was reported.' when 'comment' then 'A comment was reported.' else 'A person was reported.' end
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

-- Only the database itself sends these; the app cannot call it.
revoke all on function public.report_tell_admins(text) from public, anon, authenticated;

-- ---------- Sending a report ----------

-- Report an idea, a comment or a person in one of your groups. `p_target` is the id of the idea,
-- the comment or the person. True when the report was taken. False when this person already has
-- a report open about the same thing, which changes nothing.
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
  if p_kind is null or p_kind not in ('idea', 'comment', 'person') then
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

-- ---------- Reading them, on the admin page ----------

-- Reports, newest first. `p_open` true gives the ones waiting to be dealt with, false the ones
-- that have been. `there` says whether the idea or comment still exists, or the person is still
-- in the group. `total` is how many there are in all, so the page knows whether there are more.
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

-- ---------- Clearing out old ones ----------

-- Removes reports that were dealt with more than a year ago. A report still waiting is never
-- removed. Answers how many went.
create or replace function public.remove_old_reports(p_days int default 365)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed int;
begin
  delete from public.reports r
   where r.handled_at is not null
     and r.handled_at < now() - make_interval(days => greatest(coalesce(p_days, 365), 30));
  get diagnostics removed = row_count;
  return removed;
end;
$$;

-- Only the database itself runs this; the app cannot call it.
revoke all on function public.remove_old_reports(int) from public, anon, authenticated;

-- Once a day, in the small hours. Skipped, with a notice, when pg_cron is not turned on.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('somedaisy-remove-old-reports', '27 3 * * *', 'select public.remove_old_reports()');
  else
    raise notice 'pg_cron is not turned on, so old reports are not cleared out automatically. Turn it on and run this file again.';
  end if;
end;
$$;
