import { blockedIds, fromOthers } from './blocks';
import { countByIdea, latestByIdea, type Comment } from './comments';
import { coverChange, NO_COVERS, type Cover } from './covers';
import { COUNTED, everyRow } from './every-row';
import { toCheckIn, type CheckIn, type CheckInRow, type Daily } from './board';
import { answerOf, type DateAsk, type FreeDays, type FreeDaysRow } from './free-days';
import { NO_GARDEN_LOOK, type GardenLook } from './garden-look';
import { NO_IDEA_PHOTOS, type IdeaPhoto } from './idea-photos';
import { ALL_ON, sameOptions, type ListOptions } from './list-options';
import { NO_PICTURES } from './pictures';
import { NO_PLACES, type Place } from './places';
import { isHeld, type GroupPolls, type Poll, type PollOption, type PollPick, type PollVote } from './polls';
import { db } from './supabase';
import { DEFAULT_AVATAR } from './theme';

/** `photo_url` and `photo_hidden` need supabase/updates/004-profile-photo.sql; without it they are simply absent. */
export type Profile = { id: string; name: string; color: string; photo_url?: string | null; photo_hidden?: boolean };
/** `photo` is the person's Google picture, when they have one and show it. */
export type Member = { user_id: string; name: string; color: string; photo: string | null };
/**
 * `cover` is the word for one of the four classic colours. `cover_style` is everything newer about
 * the cover and needs supabase/updates/018-group-covers.sql; without it, it is simply absent. Read
 * the two together with `coverOf` in `src/lib/covers.ts`.
 */
export type GroupSummary = {
  id: string;
  name: string;
  cover: string;
  cover_style?: unknown;
  /** In the order they joined. */
  members: Member[];
  /** The member who can delete the group. See `ownerOf`. */
  owner: string | null;
};
/**
 * `icon` and `color` need supabase/updates/012-list-looks.sql, and `dates`, `links` and `notes`
 * need 015-list-options.sql, and `checks` needs 033-checklists.sql; without those updates they are
 * simply absent. See `optionsOf` in `src/lib/list-options.ts` for what an absent choice means.
 * `places` needs 039-idea-places.sql. It is empty until someone chooses, and the list then
 * follows its kind.
 */
export type List = {
  id: string;
  name: string;
  position: number;
  icon?: string | null;
  color?: string | null;
  dates?: boolean | null;
  checks?: boolean | null;
  links?: boolean | null;
  notes?: boolean | null;
  places?: boolean | null;
};
export type Idea = {
  id: string;
  list_id: string;
  title: string;
  link: string | null;
  note: string | null;
  added_by: string | null;
  planned_for: string | null;
  created_at: string;
  /** The preview picture of the page the link goes to. Absent until update 011 has been run. */
  image_url?: string | null;
  /** Where the idea's own picture is kept (see `src/lib/pictures.ts`). Absent until update 017 has been run. */
  picture?: string | null;
  /** A photo found by search (read it with `ideaPhoto` in `src/lib/idea-photos.ts`). Absent until update 022 has been run. */
  photo?: unknown;
  /** Where the idea is (read it with `placeOf` in `src/lib/places.ts`). Absent until update 039 has been run. */
  place?: unknown;
  /** How long it takes: "short", "medium" or "long". Absent until update 014 has been run. */
  takes?: string | null;
  /** "in" for staying in, "out" for going out. Absent until update 014 has been run. */
  setting?: string | null;
  /**
   * When the idea was marked as done on its list, and who by (see `src/lib/checklist.ts`). It stays
   * on the list all the same: this is not `done_at`, which takes an idea to "Things we did".
   * Absent until update 033 has been run.
   */
  checked_at?: string | null;
  checked_by?: string | null;
  /**
   * A moment on the plan's last day, when it lasts more than a day (see `lastDayOf` in
   * `src/lib/plans.ts`). Absent until update 034 has been run.
   */
  planned_until?: string | null;
  /** The kind of daily board the plan keeps: "tick", "score", "low" or "tries" (see `src/lib/board.ts`). Absent until update 035 has been run. */
  daily?: string | null;
  /** The most tries a "fewest tries" board allows. Empty means 6. Absent until update 037 has been run. */
  daily_max?: number | null;
  /** Who the group has named the winner, who named them, and when. The database writes the last two. Absent until update 035 has been run. */
  winner?: string | null;
  winner_by?: string | null;
  winner_at?: string | null;
  /**
   * The poll that holds the idea (see `src/lib/polls.ts`). An idea a poll holds shows in the poll
   * and not among the group's ideas. The database writes it. Absent until update 042 has been run.
   */
  poll_id?: string | null;
  /** When the idea won a poll, which makes it a "Group pick". The database writes it. Absent until update 042 has been run. */
  group_pick_at?: string | null;
};

/** The two optional tags "Pick for us" goes by (see `src/lib/pick.ts`). Null means not said. */
export type IdeaTags = { takes: string | null; setting: string | null };
export type Reaction = { idea_id: string; user_id: string; emoji: string };
export type GroupData = {
  id: string;
  name: string;
  cover: string;
  /** The rest of the cover (see `GroupSummary`). Absent until update 018 has been run. */
  cover_style?: unknown;
  /** How the group's garden looks (read it with `gardenLook` in `src/lib/garden-look.ts`). Absent until update 023 has been run. */
  garden?: unknown;
  invite_code: string;
  /** The member who can remove people and replace the invite link. See `ownerOf`. */
  owner: string | null;
  members: Member[];
  lists: List[];
  /** The ideas on the group's lists that are still to do. An idea a poll holds is not among them: it is in `held`. */
  ideas: Idea[];
  /** The ideas a poll holds: the options of an open poll, and the ones made for a closed poll that did not win. They are shown in their poll and nowhere else. */
  held: Idea[];
  /** The group's polls, open and closed, with their options and votes (see `src/lib/polls.ts`). Null when polls are not set up in the database yet (update 042). */
  polls: GroupPolls | null;
  reactions: Reaction[];
  /** How many comments each idea has, by idea id. Ideas with none are left out. */
  commentCounts: Record<string, number>;
  /** The newest two comments on each idea, older one first, to show on its card. Comments from someone the person looking has blocked are left out. */
  latestComments: Record<string, Comment[]>;
  /** The points the group has earned by doing things. Null when points are not set up in the database yet (update 008). */
  points: number | null;
  /** The ideas the group is finding a day for (see `src/lib/free-days.ts`). Null when that is not set up in the database yet (update 032). */
  asks: DateAsk[] | null;
  /** The days each member has said they are free, and when on each, for those ideas. */
  freeDays: FreeDays[];
  /** Everyone's entries on the group's daily boards (see `src/lib/board.ts`). Null when boards are not set up in the database yet (update 035). */
  checkIns: CheckIn[] | null;
  /** The lists the person looking has muted, by id (see `src/lib/list-mutes.ts`). Null when muting a list is not set up in the database yet (update 038). */
  mutedLists: string[] | null;
  /** The people the person looking has blocked, by id, in any group (see `src/lib/blocks.ts`). Null when blocking is not set up in the database yet (update 041). */
  blocked: string[] | null;
};

type MemberProfile = { name: string; color: string; photo_url?: string | null };
type MemberRow = { user_id: string; profiles: MemberProfile | MemberProfile[] | null };

function toMembers(rows: MemberRow[] | null | undefined): Member[] {
  return (rows ?? []).map((r) => {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
    return { user_id: r.user_id, name: p?.name ?? 'Someone', color: p?.color ?? DEFAULT_AVATAR, photo: p?.photo_url ?? null };
  });
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

/** A plan as Home needs it: what it is and when, with its last day if it lasts more than one. */
export type PlanSummary = { title: string; planned_for: string; planned_until?: string | null };

/**
 * Every plan (an idea with a date that is not done yet) in the groups this person is in, by
 * group id. For the "Next:" line on each group's card on Home.
 */
export async function fetchPlansByGroup(): Promise<Record<string, PlanSummary[]>> {
  const read = (columns: string) =>
    everyRow((from, to) => db().from('ideas').select(columns, COUNTED).not('planned_for', 'is', null).is('done_at', null).order('planned_for').order('id').range(from, to));
  let { data, error } = await read('group_id, title, planned_for, planned_until');
  // Before update 034 no plan has a last day, and asking for one is refused.
  if (noSuchColumn(error)) ({ data, error } = await read('group_id, title, planned_for'));
  fail(error);
  const byGroup: Record<string, PlanSummary[]> = {};
  for (const row of (data ?? []) as unknown as { group_id: string; title: string; planned_for: string; planned_until?: string | null }[]) {
    (byGroup[row.group_id] ??= []).push({ title: row.title, planned_for: row.planned_for, planned_until: row.planned_until ?? null });
  }
  return byGroup;
}

export async function fetchGroups(): Promise<GroupSummary[]> {
  const { data, error } = await db()
    .from('groups')
    // "*" takes whatever a group has, so this works before and after update 018 (group covers).
    .select('*, group_members(user_id, profiles(*))')
    .order('created_at', { ascending: true })
    // Members in the order they joined, which is what says who the owner is once the person who started the group has gone.
    .order('joined_at', { referencedTable: 'group_members', ascending: true });
  fail(error);
  return (data ?? []).map((g) => {
    const members = toMembers(g.group_members as unknown as MemberRow[]);
    return {
      id: g.id as string,
      name: g.name as string,
      cover: g.cover as string,
      cover_style: g.cover_style as unknown,
      members,
      owner: ownerOf(g.created_by as string | null | undefined, members),
    };
  });
}

export async function fetchGroup(id: string): Promise<GroupData | null> {
  const client = db();
  const [g, m, l, i, r, c, p, a, f, b, u, k, q, o, v, x] = await Promise.all([
    // "*" again, for the same reason as the lists and ideas below: the cover's details came with update 018.
    client.from('groups').select('*').eq('id', id).maybeSingle(),
    client.from('group_members').select('user_id, profiles(*)').eq('group_id', id).order('joined_at'),
    // "*" takes whatever a list has, so this works before and after update 012 (icons and colours).
    client.from('lists').select('*').eq('group_id', id).order('position'),
    // The four below can pass the 1,000 rows one request gives, so each is read a page at a time
    // (see `everyRow`). Each is in an order no two rows share, which is what keeps the pages apart.
    everyRow<Idea>(
      (from, to) =>
        client
          .from('ideas')
          // "*" takes whatever an idea has, so this works before and after update 011 (preview pictures).
          .select('*', COUNTED)
          .eq('group_id', id)
          .is('done_at', null)
          .order('created_at', { ascending: false })
          .order('id')
          .range(from, to),
      (idea) => idea.id,
    ),
    everyRow<Reaction>(
      (from, to) => client.from('reactions').select('idea_id, user_id, emoji', COUNTED).eq('group_id', id).order('idea_id').order('user_id').order('emoji').range(from, to),
      (r) => `${r.idea_id} ${r.user_id} ${r.emoji}`,
    ),
    everyRow<Comment>(
      (from, to) => client.from('comments').select('id, idea_id, user_id, body, created_at', COUNTED).eq('group_id', id).order('created_at').order('id').range(from, to),
      (c) => c.id,
    ),
    everyRow<{ points: number }>((from, to) => client.from('completions').select('points', COUNTED).eq('group_id', id).order('id').range(from, to)),
    // What the group is finding a day for, and the days and times each person is free (update 032).
    everyRow<DateAsk>(
      (from, to) => client.from('date_asks').select('idea_id, asked_by, created_at', COUNTED).eq('group_id', id).order('idea_id').range(from, to),
      (ask) => ask.idea_id,
    ),
    everyRow<FreeDaysRow>(
      (from, to) => client.from('free_days').select('idea_id, user_id, days, starts, ends', COUNTED).eq('group_id', id).order('idea_id').order('user_id').range(from, to),
      (answer) => `${answer.idea_id} ${answer.user_id}`,
    ),
    // Everyone's entries on the group's daily boards (update 035).
    everyRow<CheckInRow>(
      (from, to) => client.from('check_ins').select(CHECK_IN, COUNTED).eq('group_id', id).order('idea_id').order('day').order('user_id').range(from, to),
      (entry) => `${entry.idea_id} ${entry.user_id} ${entry.day}`,
    ),
    // The lists this person has muted (update 038). The database only ever gives a person their own.
    client.from('list_mutes').select('list_id').eq('group_id', id),
    // The people this person has blocked (update 041), in this group or any other. The database only ever gives a person their own.
    client.from('blocks').select('blocked_id'),
    // The group's polls (update 042): the polls themselves, the ideas in each, who has voted, and
    // what they chose. The database gives a person the picks of a poll only once they have voted
    // in it themselves, or once it is closed.
    client.from('polls').select('*').eq('group_id', id).order('created_at', { ascending: false }).order('id'),
    everyRow<PollOption>(
      (from, to) => client.from('poll_options').select('poll_id, idea_id, made, added_by, created_at, seq', COUNTED).eq('group_id', id).order('poll_id').order('idea_id').range(from, to),
      (option) => `${option.poll_id} ${option.idea_id}`,
    ),
    everyRow<PollVote>(
      (from, to) => client.from('poll_votes').select('poll_id, user_id', COUNTED).eq('group_id', id).order('poll_id').order('user_id').range(from, to),
      (vote) => `${vote.poll_id} ${vote.user_id}`,
    ),
    everyRow<PollPick>(
      (from, to) => client.from('poll_picks').select('poll_id, user_id, idea_id, place', COUNTED).eq('group_id', id).order('poll_id').order('user_id').order('place').range(from, to),
      (pick) => `${pick.poll_id} ${pick.user_id} ${pick.place}`,
    ),
  ]);
  fail(g.error ?? m.error ?? l.error ?? i.error ?? r.error);
  if (!g.data) return null;
  const members = toMembers(m.data as unknown as MemberRow[]);
  // Without blocking the group still shows, with nobody blocked and no way to block anyone.
  const blocked = k.error ? null : ((k.data ?? []) as { blocked_id: string }[]).map((row) => row.blocked_id);
  // One place decides which ideas are listed, counted and searched: an idea a poll holds is kept
  // apart here, so no screen has to remember to leave it out.
  const all = i.data ?? [];
  return {
    id: g.data.id,
    name: g.data.name,
    cover: g.data.cover,
    cover_style: g.data.cover_style as unknown,
    garden: g.data.garden as unknown,
    invite_code: g.data.invite_code,
    owner: ownerOf(g.data.created_by as string | null | undefined, members),
    members,
    lists: (l.data ?? []) as List[],
    ideas: all.filter((idea) => !isHeld(idea)),
    held: all.filter(isHeld),
    // Without polls the group still shows, with no polls and no way to start one.
    polls: q.error || o.error || v.error || x.error ? null : { polls: (q.data ?? []) as Poll[], options: o.data ?? [], votes: v.data ?? [], picks: x.data ?? [] },
    reactions: r.data ?? [],
    // A failure here (comments not set up in the database yet) must not hide the whole group.
    commentCounts: c.error ? {} : countByIdea(c.data),
    // A card shows the newest comment, and never one from someone this person has blocked.
    latestComments: c.error ? {} : latestByIdea(fromOthers(c.data ?? [], blockedIds(blocked))),
    // The same goes for points: without them the group still shows, just with no bar.
    points: p.error ? null : (p.data ?? []).reduce((sum, row) => sum + row.points, 0),
    // And for finding a day: without it the group still shows, with no way to ask. That goes
    // for a database that keeps days without their times too, which an early draft of update 032 did.
    asks: a.error || f.error ? null : (a.data ?? []),
    freeDays: a.error || f.error ? [] : (f.data ?? []).map(answerOf),
    // And for daily boards: without them the group still shows, and no plan offers one.
    checkIns: b.error ? null : (b.data ?? []).map(toCheckIn),
    // And for muting a list: without it the group still shows, with every list followed and no way to mute one.
    mutedLists: u.error ? null : ((u.data ?? []) as { list_id: string }[]).map((row) => row.list_id),
    blocked,
  };
}

export async function createGroup(name: string, cover: string, lists: string[]): Promise<string> {
  const { data, error } = await db().rpc('create_group', { p_name: name, p_cover: cover, p_lists: lists });
  fail(error);
  return data as string;
}

export async function previewGroup(code: string): Promise<{ name: string; cover: string; member_count: number } | null> {
  const { data, error } = await db().rpc('group_preview', { p_code: code });
  fail(error);
  const rows = (data ?? []) as { name: string; cover: string; member_count: number }[];
  return rows[0] ?? null;
}

/** What is said when an invite code belongs to no group: the link was cut short, or it has been replaced. */
export const INVITE_NOT_VALID = 'This invite link is not valid. Ask your friend to send the link again.';

/**
 * Join the group an invite code belongs to. Returns the group's id. Since update 043 the
 * database answers a wrong code with nothing where it used to stop with an error, so that it can
 * keep count of wrong codes. Either way this throws, and the message can be shown as it is.
 */
export async function joinGroup(code: string): Promise<string> {
  const { data, error } = await db().rpc('join_group', { p_code: code });
  fail(error);
  if (typeof data !== 'string' || !data) throw new Error(INVITE_NOT_VALID);
  return data;
}

/**
 * A group's owner: the person who started it, or, once they have gone, whoever has been in it
 * longest. `members` must be in the order they joined. The database decides the same way
 * (supabase/updates/007-group-settings.sql) and has the final say.
 */
export function ownerOf(startedBy: string | null | undefined, members: Member[]): string | null {
  if (startedBy && members.some((m) => m.user_id === startedBy)) return startedBy;
  return members[0]?.user_id ?? null;
}

/** Rename a group or change its cover. Any member can. */
export async function updateGroup(groupId: string, change: { name: string; cover: string }): Promise<void> {
  const { error } = await db().from('groups').update({ name: change.name, cover: change.cover }).eq('id', groupId);
  fail(error);
}

/**
 * Save a group's cover. Any member can. A classic colour with the pattern on is saved as its word
 * alone, the way it always was; anything else needs update 018, and says so when it is missing.
 */
export async function saveCover(groupId: string, cover: Cover): Promise<void> {
  const change = coverChange(cover);
  let { error } = await db().from('groups').update(change).eq('id', groupId);
  if (noSuchColumn(error)) {
    // Without the update, only what the word alone can say is saved.
    if (change.cover_style !== null || !change.cover) throw new Error(NO_COVERS);
    ({ error } = await db().from('groups').update({ cover: change.cover }).eq('id', groupId));
  }
  fail(error);
}

/** Save how a group's garden looks: its house's paint, its lawn, and which earned things are out. Any member can. Needs update 023. */
export async function saveGardenLook(groupId: string, look: GardenLook): Promise<void> {
  const { error } = await db().from('groups').update({ garden: look }).eq('id', groupId);
  if (noSuchColumn(error)) throw new Error(NO_GARDEN_LOOK);
  fail(error);
}

/** A group's lists in their usual order, with whatever icon and colour each has. */
export async function fetchLists(groupId: string): Promise<List[]> {
  const { data, error } = await db().from('lists').select('*').eq('group_id', groupId).order('position');
  fail(error);
  return (data ?? []) as List[];
}

export async function renameList(listId: string, name: string): Promise<void> {
  const { error } = await db().from('lists').update({ name }).eq('id', listId);
  fail(error);
}

/** Said when a list cannot be removed because of what is on it. */
export const LIST_HAS_IDEAS = 'That list still has ideas on it, or ideas you have done. Move or remove them first.';
/** The same when the only ideas on it are ones a poll holds, which do not show on the list. */
export const LIST_HAS_OPTIONS = 'A poll is holding ideas on that list. Delete the poll first, or open its options and put them on another list.';
/** And when an open poll would put its winner there. */
export const LIST_HAS_POLL = 'An open poll puts its winner on that list. Close or delete the poll first.';

/**
 * Remove a list that has nothing on it. A list with ideas, including ones already done, is
 * refused: removing it would take those ideas with it. So is a list with ideas a poll holds,
 * and one an open poll puts its winner on, each with a message that says a poll is why.
 */
export async function removeList(listId: string): Promise<void> {
  const client = db();
  const { data, error } = await client.from('ideas').select('id').eq('list_id', listId).limit(1);
  fail(error);
  if ((data ?? []).length > 0) {
    // Whether any of them is on the list for people to see. Before update 042 every idea is.
    const seen = await client.from('ideas').select('id').eq('list_id', listId).is('poll_id', null).limit(1);
    throw new Error(!seen.error && (seen.data ?? []).length === 0 ? LIST_HAS_OPTIONS : LIST_HAS_IDEAS);
  }
  // A failure here (polls not set up in the database yet) is no reason to keep the list.
  const waiting = await client.from('polls').select('id').eq('list_id', listId).is('closed_at', null).limit(1);
  if (!waiting.error && (waiting.data ?? []).length > 0) throw new Error(LIST_HAS_POLL);
  const res = await client.from('lists').delete().eq('id', listId);
  fail(res.error);
}

/** One of a group's ideas by its id, whether it is on a list or a poll holds it. */
export function findIdea(group: Pick<GroupData, 'ideas' | 'held'> | null | undefined, ideaId: string | null | undefined): Idea | null {
  if (!group || !ideaId) return null;
  return group.ideas.find((idea) => idea.id === ideaId) ?? group.held.find((idea) => idea.id === ideaId) ?? null;
}

/** Group settings that go through the database's own functions (update 007). */
async function settingsCall<T>(name: string, args: Record<string, string>): Promise<T> {
  const { data, error } = await db().rpc(name, args);
  // PGRST202 is the database saying it has no such function: update 007 has not been run.
  if (error && (error as { code?: string }).code === 'PGRST202') throw new Error('This is not available yet. Try again later.');
  fail(error);
  return data as T;
}

/**
 * Whether this person has muted the group's notifications. Null when muting is not set up in
 * the database yet (update 010), so the screen can leave the switch out.
 */
export async function fetchMuted(groupId: string, userId: string): Promise<boolean | null> {
  const { data, error } = await db().from('group_members').select('muted').eq('group_id', groupId).eq('user_id', userId).maybeSingle();
  if (error || !data) return null;
  return typeof (data as { muted?: unknown }).muted === 'boolean' ? (data as { muted: boolean }).muted : null;
}

/** Mute or unmute a group for this person only. A muted group sends them no notifications. */
export async function setGroupMuted(groupId: string, muted: boolean): Promise<void> {
  const { error } = await db().rpc('set_group_muted', { p_group: groupId, p_muted: muted });
  fail(error);
}

/**
 * Mute or unmute a list for this person only (update 038). What that changes for them is in
 * `src/lib/list-mutes.ts`. Nobody else is affected, or can tell.
 */
export async function setListMuted(listId: string, muted: boolean): Promise<void> {
  const { error } = await db().rpc('set_list_muted', { p_list: listId, p_muted: muted });
  fail(error);
}

/** Leave a group. A group whose last member leaves is deleted. */
export async function leaveGroup(groupId: string): Promise<void> {
  await settingsCall('leave_group', { p_group: groupId });
}

/** Take someone out of a group. Only its owner can. */
export async function removeMember(groupId: string, userId: string): Promise<void> {
  await settingsCall('remove_member', { p_group: groupId, p_user: userId });
}

/** Replace a group's invite link, so the old one stops working. Only its owner can. Returns the new code. */
export async function resetInviteCode(groupId: string): Promise<string> {
  return settingsCall<string>('reset_invite_code', { p_group: groupId });
}

/** The database saying it has no such column: the update that adds it has not been run. */
const noSuchColumn = (error: unknown) => ['PGRST204', '42703'].includes((error as { code?: string } | null)?.code ?? '');

/** Whether the database's complaint names this column, for when a change touched more than one that may be missing. */
const namesColumn = (error: unknown, column: string) => new RegExp(`['"]${column}['"]`).test((error as { message?: string } | null)?.message ?? '');

/**
 * Said when a list's kind or boxes cannot be saved because the database does not have update 015.
 * It names the update on purpose: only whoever looks after the database can put this right.
 */
export const NO_LIST_OPTIONS = 'This kind of list cannot be saved yet. The database is missing update 015 (list options).';

/** Whether the database keeps what each list asks for (update 015). Null when there is no list to tell from. */
export function keepsListOptions(lists: List[]): boolean | null {
  if (lists.length === 0) return null;
  return lists.some((l) => typeof l.dates === 'boolean');
}

/**
 * Said when a checklist cannot be saved, or something on one cannot be marked as done, because the
 * database does not have update 033. It names the update for the same reason.
 */
export const NO_CHECKLISTS = 'Checklists cannot be saved yet. The database is missing update 033 (checklists).';

/** Whether the database keeps checklists (update 033). Null when there is no list to tell from. */
export function keepsChecklists(lists: List[]): boolean | null {
  if (lists.length === 0) return null;
  return lists.some((l) => typeof l.checks === 'boolean');
}

/**
 * Said beside the switch for a list's place box when the database does not have update 039, so
 * the choice cannot be kept. It names the update for the same reason.
 */
export const NO_LIST_PLACES = 'Whether a list asks for a place cannot be saved yet. The database is missing update 039 (idea places).';

/**
 * Whether the database keeps places (update 039). A list read from one that does always says
 * something for its place box, even if that is "nothing chosen". Null when there is no list to
 * tell from.
 */
export function keepsPlaces(lists: List[]): boolean | null {
  if (lists.length === 0) return null;
  return lists.some((l) => l.places !== undefined);
}

/** Lists in order of name, as people look for them: capitals and small letters together, and "List 2" before "List 10". */
export function listsByName<T extends { name: string }>(lists: T[]): T[] {
  return [...lists].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
}

/** What someone chose for a list's icon and colour. Null leaves the choice to the app. */
export type ListLookChoice = { icon: string | null; color: string | null };

/**
 * Add a list. Before update 012 a list cannot keep an icon or colour, and then it is made without
 * them. What the list asks for (update 015) is never dropped like that: a list made as "just a
 * list" that quietly became a list of things to do would be the wrong list. Without that update
 * the list is not made at all, and the person is told why. The same goes for a checklist, which
 * needs update 033 as well.
 *
 * Whether the list shows the place box (update 039) is the one choice that can be left behind.
 * Without that update nothing about a place can be saved anyway, and the form has already said
 * so (`NO_LIST_PLACES`), so the list is made without that choice and follows its kind.
 */
export async function addList(groupId: string, name: string, position: number, look?: ListLookChoice, options?: ListOptions): Promise<void> {
  const row = { group_id: groupId, name, position };
  const chosen = look && (look.icon || look.color) ? { icon: look.icon, color: look.color } : null;
  // Only said when it differs from what a list starts with: everything on, and not a checklist.
  // "Not a checklist" is never said at all, so the other kinds are made as they were before update 033.
  const asked =
    options && !sameOptions(options, ALL_ON) ? { dates: options.dates, links: options.links, notes: options.notes, ...(options.checks ? { checks: true } : null) } : null;
  // Only said once someone has switched it by hand.
  const placed = asked && options?.places !== undefined ? { places: options.places } : null;
  const tries = [
    ...(placed ? [{ ...row, ...chosen, ...asked, ...placed }] : []),
    { ...row, ...chosen, ...asked },
    ...(placed && chosen ? [{ ...row, ...asked, ...placed }] : []),
    ...(chosen ? [{ ...row, ...asked }] : []),
  ];
  for (const [i, attempt] of tries.entries()) {
    const { error } = await db().from('lists').insert(attempt);
    if (noSuchColumn(error)) {
      if (i < tries.length - 1) continue;
      if (asked) throw new Error(options?.checks ? NO_CHECKLISTS : NO_LIST_OPTIONS);
    }
    fail(error);
    return;
  }
}

/**
 * Change what a list asks for (update 015), and whether it is a checklist (update 033). Whether it
 * shows the place box (update 039) is saved with them once someone has chosen, and left behind
 * without that update: see `addList`.
 */
export async function setListOptions(listId: string, options: ListOptions): Promise<void> {
  const row = { dates: options.dates, links: options.links, notes: options.notes };
  const placed = options.places !== undefined ? { places: options.places } : null;
  let { error } = await db().from('lists').update({ ...row, checks: options.checks, ...placed }).eq('id', listId);
  if (placed && noSuchColumn(error)) ({ error } = await db().from('lists').update({ ...row, checks: options.checks }).eq('id', listId));
  if (noSuchColumn(error)) {
    // Before update 033 no list is a checklist, so there is nothing to turn off: the rest is
    // saved as it always was. Turning one on is never dropped quietly.
    if (options.checks) throw new Error(NO_CHECKLISTS);
    ({ error } = await db().from('lists').update(row).eq('id', listId));
  }
  if (noSuchColumn(error)) throw new Error(NO_LIST_OPTIONS);
  fail(error);
}

/** Change a list's icon and colour (update 012). Null hands the choice back to the app. */
export async function setListLook(listId: string, look: ListLookChoice): Promise<void> {
  const { error } = await db().from('lists').update({ icon: look.icon, color: look.color }).eq('id', listId);
  if (noSuchColumn(error)) throw new Error('This is not available yet. Try again later.');
  fail(error);
}

export async function addIdea(input: {
  groupId: string;
  listId: string;
  title: string;
  link?: string;
  note?: string;
  userId: string;
  thumbsUp: boolean;
  tags?: IdeaTags;
  /** Where the idea's own picture has been kept, if it has one. */
  picture?: string | null;
  /** A photo found by search, if one was chosen. */
  photo?: IdeaPhoto | null;
  /** Where the idea is, if a place was chosen. */
  place?: Place | null;
}): Promise<string> {
  const client = db();
  const row = {
    group_id: input.groupId,
    list_id: input.listId,
    title: input.title,
    link: input.link || null,
    note: input.note || null,
    added_by: input.userId,
    ...(input.picture ? { picture: input.picture } : {}),
    ...(input.photo ? { photo: input.photo } : {}),
    ...(input.place ? { place: input.place } : {}),
  };
  const tags = input.tags && (input.tags.takes || input.tags.setting) ? input.tags : null;
  let { data, error } = await client.from('ideas').insert(tags ? { ...row, ...tags } : row).select('id').single();
  // Before update 014 an idea cannot keep tags. The idea itself still gets added.
  if (tags && noSuchColumn(error)) ({ data, error } = await client.from('ideas').insert(row).select('id').single());
  // A place is never dropped like that: the person chose it, and would not see it was gone. It
  // is asked about first when the database says it is the place it has nowhere to keep.
  if (input.place && noSuchColumn(error) && namesColumn(error, 'place')) throw new Error(NO_PLACES);
  // Nor is a picture, for the same reason.
  if (input.picture && noSuchColumn(error)) throw new Error(NO_PICTURES);
  // Nor is a found photo.
  if (input.photo && noSuchColumn(error)) throw new Error(NO_IDEA_PHOTOS);
  if (input.place && noSuchColumn(error)) throw new Error(NO_PLACES);
  fail(error);
  if (input.thumbsUp && data) {
    const res = await client
      .from('reactions')
      .insert({ idea_id: data.id, group_id: input.groupId, user_id: input.userId, emoji: '👍' });
    fail(res.error);
  }
  return (data as { id: string }).id;
}

export async function setReaction(
  groupId: string,
  ideaId: string,
  userId: string,
  emoji: string,
  on: boolean,
): Promise<void> {
  const client = db();
  if (!on) {
    const { error } = await client
      .from('reactions')
      .delete()
      .match({ idea_id: ideaId, user_id: userId, emoji });
    fail(error);
    return;
  }
  // Thumbs up and thumbs down replace each other.
  const opposite = emoji === '👍' ? '👎' : emoji === '👎' ? '👍' : null;
  if (opposite) {
    const { error } = await client
      .from('reactions')
      .delete()
      .match({ idea_id: ideaId, user_id: userId, emoji: opposite });
    fail(error);
  }
  const { error } = await client
    .from('reactions')
    // If the reaction is already there (a double tap, or added from another device), leave it be.
    // Asking the database to overwrite it instead would be refused: reactions cannot be edited.
    .upsert({ idea_id: ideaId, group_id: groupId, user_id: userId, emoji }, { onConflict: 'idea_id,user_id,emoji', ignoreDuplicates: true });
  fail(error);
}

/**
 * Change an idea's words or move it to another list. Its reactions, comments and date stay.
 * `picture` is only given when the idea's own picture changes: a new place, or null to take it off.
 * `photo` is the same for a photo found by search, and `place` for where the idea is.
 */
export async function updateIdea(
  ideaId: string,
  change: { title: string; link: string | null; note: string | null; listId: string; tags?: IdeaTags; picture?: string | null; photo?: IdeaPhoto | null; place?: Place | null },
): Promise<void> {
  const row = {
    title: change.title,
    link: change.link || null,
    note: change.note || null,
    list_id: change.listId,
    ...(change.picture !== undefined ? { picture: change.picture } : {}),
    ...(change.photo !== undefined ? { photo: change.photo } : {}),
    ...(change.place !== undefined ? { place: change.place } : {}),
  };
  let { error } = await db().from('ideas').update(change.tags ? { ...row, ...change.tags } : row).eq('id', ideaId);
  // Before update 014 an idea cannot keep tags. The rest of the change is still saved.
  if (change.tags && noSuchColumn(error)) ({ error } = await db().from('ideas').update(row).eq('id', ideaId));
  if (change.place && noSuchColumn(error) && namesColumn(error, 'place')) throw new Error(NO_PLACES);
  if (change.picture !== undefined && noSuchColumn(error)) throw new Error(NO_PICTURES);
  // Taking a found photo off an idea that cannot have one is nothing to complain about.
  if (change.photo && noSuchColumn(error)) throw new Error(NO_IDEA_PHOTOS);
  // The same goes for a place.
  if (change.place && noSuchColumn(error)) throw new Error(NO_PLACES);
  fail(error);
}

/**
 * Give an idea a picture of its own, and nothing else about it changed. For a finished idea, whose
 * frame in the garden's house takes a photo the group adds afterwards. `picture` is where the
 * picture has been kept (see `uploadPicture`).
 */
export async function setIdeaPicture(ideaId: string, picture: string): Promise<void> {
  const { error } = await db().from('ideas').update({ picture }).eq('id', ideaId);
  if (noSuchColumn(error)) throw new Error(NO_PICTURES);
  fail(error);
}

/** One idea as the share screen needs it: with its group, and when it was done if it has been. */
export type SharedIdea = Idea & { group_id: string; done_at: string | null };

/** One idea by its id, done or not. Null when it is gone, or is not in one of this person's groups. */
export async function fetchIdea(ideaId: string): Promise<SharedIdea | null> {
  const { data, error } = await db().from('ideas').select('*').eq('id', ideaId).maybeSingle();
  fail(error);
  return (data as SharedIdea | null) ?? null;
}

/** Remove an idea for everyone in the group, along with its reactions and comments. */
export async function deleteIdea(ideaId: string): Promise<void> {
  const { error } = await db().from('ideas').delete().eq('id', ideaId);
  fail(error);
}

/**
 * Said when a plan cannot be given a last day because the database does not have update 034. It
 * names the update on purpose: only whoever looks after the database can put this right.
 */
export const NO_RANGES = 'A plan cannot last more than a day yet. The database is missing update 034 (date ranges).';

/** The same for a daily board, which needs update 035. */
export const NO_BOARDS = 'A daily challenge cannot be kept yet. The database is missing update 035 (daily board).';

/** And for the kinds of board that came later, "lowest score wins" and "fewest tries", which need update 037. */
export const NO_BOARD_KINDS = 'A daily challenge cannot be scored that way yet. The database is missing update 037 (board kinds).';

/** The database refusing a value it has no room for: here, a kind of board it does not know yet. */
const notAllowed = (error: unknown) => (error as { code?: string } | null)?.code === '23514';

/**
 * Give an idea a date, turning it into a plan. Pass null to take the date away again.
 *
 * `until` is a moment on the plan's last day, for one that lasts more than a day (update 034; see
 * `untilFor` in `src/lib/plans.ts`). `daily` is the kind of daily board such a plan keeps (update
 * 035, and 037 for the two newer kinds): leave it out to keep what the plan has now, or pass null
 * for none. `tries` is the most tries a "fewest tries" board allows.
 *
 * A plan that asks for neither is saved the same with or without those updates. One that does is
 * never saved as something less: without the update it needs, nothing is saved and the person is
 * told which update is missing.
 */
export async function planIdea(ideaId: string, when: Date | null, more: { until?: Date | null; daily?: Daily | null; tries?: number } = {}): Promise<void> {
  const until = when ? (more.until ?? null) : null;
  const start = { planned_for: when ? when.toISOString() : null };
  const end = { planned_until: until ? until.toISOString() : null };
  // A plan of one moment asks for nothing each day, whatever was chosen while it was longer.
  const kind = until ? (more.daily ?? null) : null;
  // The most tries is only said for the one kind that has it, so the others are saved the same with or without update 037.
  const asks = more.daily === undefined ? null : { daily: kind, ...(kind === 'tries' && more.tries ? { daily_max: more.tries } : null) };
  const newer = kind === 'low' || kind === 'tries';
  const save = (row: Record<string, string | number | null>) => db().from('ideas').update(row).eq('id', ideaId);

  let { error } = await save({ ...start, ...end, ...asks });
  // A kind the database does not know yet is refused by it, or has nowhere to keep its most tries.
  if (newer && (notAllowed(error) || noSuchColumn(error))) throw new Error(NO_BOARD_KINDS);
  if (noSuchColumn(error)) {
    if (asks?.daily) throw new Error(NO_BOARDS);
    if (asks) ({ error } = await save({ ...start, ...end }));
  }
  if (noSuchColumn(error)) {
    if (until) throw new Error(NO_RANGES);
    ({ error } = await save(start));
  }
  fail(error);
}

// "*" takes whatever an entry has, so this works before and after update 037 (a miss).
const CHECK_IN = '*';

/** PGRST202 is the database saying it has no such function: update 035 has not been run. */
const noBoards = (error: unknown) => (error as { code?: string } | null)?.code === 'PGRST202';

/** Everyone's entries on one idea's daily board, whether or not the idea is done. */
export async function fetchCheckIns(ideaId: string): Promise<CheckIn[]> {
  const { data, error } = await everyRow<CheckInRow>(
    (from, to) => db().from('check_ins').select(CHECK_IN, COUNTED).eq('idea_id', ideaId).order('day').order('user_id').range(from, to),
    (entry) => `${entry.user_id} ${entry.day}`,
  );
  fail(error);
  return (data ?? []).map(toCheckIn);
}

/**
 * Save this person's entry for one day of an idea's board, in place of any they saved for that
 * day before (update 035). `day` and `today` are calendar days such as "2026-12-05": the day the
 * entry is for, and today on this device, which is how the database tells that the day has come
 * and whether the entry is late. `score` is left out for a check-in. `missed` says it was not got
 * that day, on a "fewest tries" board (update 037).
 */
export async function saveCheckIn(ideaId: string, day: string, today: string, score: number | null, note?: string | null, missed = false): Promise<void> {
  const sent = { p_idea: ideaId, p_day: day, p_today: today, p_score: missed ? null : score, p_note: note?.trim() || null };
  // A miss is only said when it is one, so every other entry is saved the same with or without update 037.
  const { error } = await db().rpc('save_check_in', missed ? { ...sent, p_missed: true } : sent);
  if (noBoards(error)) throw new Error(missed ? NO_BOARD_KINDS : NO_BOARDS);
  fail(error);
}

/** Take back this person's entry for one day of an idea's board. */
export async function removeCheckIn(ideaId: string, day: string): Promise<void> {
  const { error } = await db().rpc('remove_check_in', { p_idea: ideaId, p_day: day });
  if (noBoards(error)) throw new Error(NO_BOARDS);
  fail(error);
}

/**
 * Name the winner of an idea, or with null take the name off (update 035). Anyone in the group
 * can, and anyone can name someone else afterwards. The database writes who named them and when.
 */
export async function nameWinner(ideaId: string, userId: string | null): Promise<void> {
  const { error } = await db().from('ideas').update({ winner: userId }).eq('id', ideaId);
  if (noSuchColumn(error)) throw new Error(NO_BOARDS);
  fail(error);
}

/** Mark an idea as done. Done ideas no longer show in the group's lists. */
export async function markDone(ideaId: string): Promise<void> {
  const { error } = await db().from('ideas').update({ done_at: new Date().toISOString() }).eq('id', ideaId);
  fail(error);
}

/**
 * Mark an idea as done on its list, or take the mark off again (update 033). It stays on the list
 * either way, and earns nothing: see `src/lib/checklist.ts`. The database writes the time and the
 * person itself, so the time sent here only says "done".
 */
export async function setIdeaChecked(ideaId: string, done: boolean): Promise<void> {
  const { error } = await db()
    .from('ideas')
    .update({ checked_at: done ? new Date().toISOString() : null })
    .eq('id', ideaId);
  if (noSuchColumn(error)) throw new Error(NO_CHECKLISTS);
  fail(error);
}

export type DoneIdea = Idea & { done_at: string };

/** The ideas a group has marked as done, most recently done first. */
export async function fetchDone(groupId: string): Promise<DoneIdea[]> {
  const { data, error } = await everyRow<DoneIdea>(
    (from, to) =>
      db()
        .from('ideas')
        // "*" takes whatever an idea has, so this works before and after update 017 (the idea's own picture).
        .select('*', COUNTED)
        .eq('group_id', groupId)
        .not('done_at', 'is', null)
        .order('done_at', { ascending: false })
        .order('id')
        .range(from, to),
    (idea) => idea.id,
  );
  fail(error);
  return data ?? [];
}

/** How many things a group has done, for the number on the way to "Things we did". Asks only for the count. */
export async function countDone(groupId: string): Promise<number> {
  const { count, error } = await db().from('ideas').select('id', { count: 'exact', head: true }).eq('group_id', groupId).not('done_at', 'is', null);
  fail(error);
  return count ?? 0;
}

/**
 * Nudge the members who have not voted on an idea, with a push to their phones (update 024).
 * Answers with the ids of the people nudged: empty when everyone has answered, or was already
 * nudged about this idea in the last 24 hours. Null when nudges are not set up in the database yet.
 */
export async function nudgeIdea(ideaId: string): Promise<string[] | null> {
  const { data, error } = await db().rpc('nudge_idea', { p_idea: ideaId });
  // PGRST202 is the database saying it has no such function: update 024 has not been run.
  if (error && (error as { code?: string }).code === 'PGRST202') return null;
  fail(error);
  return (data ?? []) as string[];
}

/** Undo "done": the idea goes back on its list, keeping its reactions and any date it had. */
export async function restoreIdea(ideaId: string): Promise<void> {
  const { error } = await db().from('ideas').update({ done_at: null }).eq('id', ideaId);
  fail(error);
}

/** An idea is "everyone's in" when the group has two or more members and all of them gave a thumbs up. */
export function everyoneIn(ideaId: string, members: Member[], reactions: Reaction[]): boolean {
  if (members.length < 2) return false;
  const ups = new Set(reactions.filter((r) => r.idea_id === ideaId && r.emoji === '👍').map((r) => r.user_id));
  return members.every((m) => ups.has(m.user_id));
}

/**
 * The idea that has just become "everyone's in": one that is now, and was still waiting on
 * someone at the last look (`waiting` holds the ids of the ideas that were). Null when there is
 * none, or when this is the first look and there is nothing to compare with. An idea not seen
 * at the last look is never the answer, even if everyone is in on it.
 */
export function newlyAllIn(group: Pick<GroupData, 'ideas' | 'members' | 'reactions'>, waiting: ReadonlySet<string> | null): Idea | null {
  if (!waiting) return null;
  return group.ideas.find((i) => waiting.has(i.id) && everyoneIn(i.id, group.members, group.reactions)) ?? null;
}

// A screen that changes a group marks it here, so the group page knows to tell the other members.
const dirty = new Set<string>();
export function markChanged(groupId: string): void {
  dirty.add(groupId);
}
export function takeChanged(groupId: string): boolean {
  return dirty.delete(groupId);
}

// A page that picks a list, or makes one, leaves word here of which list the group page should
// show when it comes back into view. A list that was just made is known by its name, since the
// group page has not loaded it yet.
export type ListToOpen = { id: string | null } | { name: string };
const toOpen = new Map<string, ListToOpen>();
export function openList(groupId: string, list: ListToOpen): void {
  toOpen.set(groupId, list);
}
export function takeListToOpen(groupId: string): ListToOpen | null {
  const list = toOpen.get(groupId) ?? null;
  toOpen.delete(groupId);
  return list;
}

// For a change that lands a moment after its screen has closed (a preview picture being found):
// the group page listens here while it is open, and shows the change at once instead of waiting
// for its next routine reload.
const watchers = new Map<string, Set<() => void>>();
export function onLateChange(groupId: string, listener: () => void): () => void {
  const set = watchers.get(groupId) ?? new Set();
  watchers.set(groupId, set);
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size === 0) watchers.delete(groupId);
  };
}
export function lateChange(groupId: string): void {
  const set = watchers.get(groupId);
  // Nobody is looking at the group right now: leave a mark for when its page next opens.
  if (!set || set.size === 0) dirty.add(groupId);
  else for (const listener of [...set]) listener();
}
