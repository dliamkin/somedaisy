// Polls: a group puts a set of options to a vote (supabase/updates/042-polls.sql).
//
// Every option is an idea. While an idea is an option in an open poll, the poll holds it: it
// shows in the poll and not among the group's ideas. When the poll is closed, the winner goes on
// a list as an ordinary idea, marked as the group's pick. An option made for the poll that did
// not win stays with the closed poll until someone puts it on a list, and an idea borrowed from
// a list goes back to its own list.
//
// Everyone picks a first choice, and a second where the poll asks for two. On screen that is a
// "vote". Here and in the database, what a person chose are their picks.
//
// Nothing here asks the database. These are the rules the screens share: the scores, the order,
// who is ahead and whether the top is a tie. The database works out the winner by the same rule
// when a poll is closed, and both are checked against the same cases
// (supabase/tests/poll-cases.json), so the two cannot drift apart.

/** The most letters a question can have. The database refuses more. */
export const QUESTION_MAX = 80;
/** The fewest options a poll can start with, and the most it can ever have. */
export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 30;
/** How long after closing a poll it can be opened again. The database counts the same, on its own clock. */
export const UNDO_MINUTES = 10;

/** How many options each person chooses: one, or a first and a second. */
export type Each = 1 | 2;

export type Poll = {
  id: string;
  group_id: string;
  question: string;
  /** 1 or 2: how many options each person chooses. */
  picks: number;
  /** The list the winner goes on, if it was made for the poll. */
  list_id: string | null;
  started_by: string | null;
  created_at: string;
  /** Empty while the poll is open. */
  closed_at: string | null;
  closed_by: string | null;
  /** What won, and a copy of its name, which stays if the idea is later deleted. Both empty when the poll closed with no votes. */
  winner_idea: string | null;
  winner_title: string | null;
};

/**
 * One idea in a poll. `made` is true for an option made for the poll, and false for an idea
 * borrowed from a list. `seq` is the order options were added in: a number the database counts
 * up, since options made together share a moment.
 */
export type PollOption = { poll_id: string; idea_id: string; made: boolean; added_by: string | null; created_at: string; seq: number };
/** That a person has voted in a poll. It does not say what they chose. */
export type PollVote = { poll_id: string; user_id: string };
/** What a person chose: `place` is 1 for a first choice and 2 for a second. */
export type PollPick = { poll_id: string; user_id: string; idea_id: string; place: number };

/**
 * Everything about a group's polls, as it is read along with the group. `picks` has only what the
 * person looking may see: the database gives the picks of a poll to someone who has voted in it,
 * and to everyone in the group once it is closed.
 */
export type GroupPolls = { polls: Poll[]; options: PollOption[]; votes: PollVote[]; picks: PollPick[] };

export const NO_GROUP_POLLS: GroupPolls = { polls: [], options: [], votes: [], picks: [] };

/** Whether a poll holds an idea, so it shows in the poll and not among the group's ideas. */
export function isHeld(idea: { poll_id?: string | null }): boolean {
  return Boolean(idea.poll_id);
}

/** A poll's options in the order they were added. */
export function optionsOf(options: readonly PollOption[], pollId: string): PollOption[] {
  return options.filter((option) => option.poll_id === pollId).sort((a, b) => a.seq - b.seq || a.idea_id.localeCompare(b.idea_id));
}

/** The picks made in one poll, of those the person looking may see. */
export function picksOf(picks: readonly PollPick[], pollId: string): PollPick[] {
  return picks.filter((pick) => pick.poll_id === pollId);
}

/** Whether a person has voted in a poll. */
export function hasVoted(votes: readonly PollVote[], pollId: string, userId: string | null | undefined): boolean {
  return Boolean(userId) && votes.some((vote) => vote.poll_id === pollId && vote.user_id === userId);
}

/** The poll that holds an idea, if one does and it is among those given. */
export function pollHolding<P extends Pick<Poll, 'id'>>(polls: readonly P[], idea: { poll_id?: string | null } | null | undefined): P | null {
  if (!idea?.poll_id) return null;
  return polls.find((poll) => poll.id === idea.poll_id) ?? null;
}

/** The poll an idea won, for its "Group pick" label to open. The last one closed, if it won more than one. Null when that poll has been deleted. */
export function pollWonBy<P extends Pick<Poll, 'id' | 'closed_at' | 'winner_idea'>>(polls: readonly P[], ideaId: string): P | null {
  return closedPolls(polls).find((poll) => poll.winner_idea === ideaId) ?? null;
}

/** How many options each person chooses in a poll, whatever the database happened to send. */
export function eachOf(poll: Pick<Poll, 'picks'>): Each {
  return poll.picks === 2 ? 2 : 1;
}

/** What one pick is worth. With two picks each, a first choice counts 2 and a second counts 1. With one, each counts 1. */
export function pointsFor(place: number, each: Each): number {
  return each === 2 && place === 1 ? 2 : 1;
}

/** One option as it stands: its score, how many first choices it has, its place, and who picked it. */
export type Standing = {
  ideaId: string;
  score: number;
  firsts: number;
  /** 1 for the top. Options level on score and on first choices share a place, and the next place is skipped. */
  place: number;
  /** Who picked it, first choices before second ones, each in the order the picks came. */
  pickers: { userId: string; place: number }[];
};

/**
 * How a poll stands. `options` are the ideas in it, in the order they should keep where nothing
 * else decides. `picks` are every pick made in this poll.
 *
 * Highest score first. Level on score, the one with more first choices is ahead. Still level,
 * they share a place. A pick of something that is not an option is left out.
 */
export function standing(options: readonly string[], picks: readonly Pick<PollPick, 'user_id' | 'idea_id' | 'place'>[], each: Each): Standing[] {
  const rows = new Map<string, Standing>(options.map((ideaId) => [ideaId, { ideaId, score: 0, firsts: 0, place: 1, pickers: [] }]));
  for (const pick of picks) {
    const row = rows.get(pick.idea_id);
    if (!row) continue;
    row.score += pointsFor(pick.place, each);
    if (pick.place === 1) row.firsts += 1;
    row.pickers.push({ userId: pick.user_id, place: pick.place });
  }
  const at = new Map(options.map((ideaId, place) => [ideaId, place]));
  const ahead = (a: Standing, b: Standing) => b.score - a.score || b.firsts - a.firsts;
  const sorted = [...rows.values()].sort((a, b) => ahead(a, b) || (at.get(a.ideaId) ?? 0) - (at.get(b.ideaId) ?? 0));
  sorted.forEach((row, index) => {
    const before = sorted[index - 1];
    row.place = before && ahead(before, row) === 0 ? before.place : index + 1;
    row.pickers.sort((a, b) => a.place - b.place);
  });
  return sorted;
}

/** The options at the top, once anyone has voted. One is a clear leader, more are a tie, and none means nobody has voted. */
export function leaders(rows: readonly Standing[]): Standing[] {
  return rows.filter((row) => row.place === 1 && row.score > 0);
}

/** Whether the top is a tie, so whoever closes the poll has to say which option wins. */
export function isTie(rows: readonly Standing[]): boolean {
  return leaders(rows).length > 1;
}

/** The option that wins if the poll is closed now. Null when it is a tie, or nobody has voted. */
export function winnerOf(rows: readonly Standing[]): Standing | null {
  const top = leaders(rows);
  return top.length === 1 ? top[0] : null;
}

/** A score in words. With one pick each it is a count of people: "3 votes". With two it is points: "8 points". */
export function scoreWords(score: number, each: Each): string {
  if (each === 2) return score === 1 ? '1 point' : `${score} points`;
  return score === 1 ? '1 vote' : `${score} votes`;
}

/** "3 first choices", for the winner of a poll that asked for two. */
export function firstsWords(firsts: number): string {
  return firsts === 1 ? '1 first choice' : `${firsts} first choices`;
}

/** What a poll asks of each person, as a heading: "Pick one" or "Pick your top two". */
export function ruleWords(each: Each): string {
  return each === 2 ? 'Pick your top two' : 'Pick one';
}

/** How two picks are counted, said wherever a poll asks for two. */
export const COUNTS = 'A first choice counts 2. A second choice counts 1.';

/** "25 options · pick your top two", for a poll's card. */
export function optionsLine(count: number, each: Each): string {
  return `${count === 1 ? '1 option' : `${count} options`} · ${ruleWords(each).toLowerCase()}`;
}

/** "3 of 5 voted". */
export function votedLine(voted: number, of: number): string {
  return `${voted} of ${of} voted`;
}

// ---------- A person's vote, while they are choosing ----------

/** The options a person has marked: their first choice, and their second where the poll asks for two. */
export type Marks = { first: string | null; second: string | null };

export const NO_MARKS: Marks = { first: null, second: null };

/** The mark an option has: 1, 2, or null for none. */
export function markOf(marks: Marks, ideaId: string): 1 | 2 | null {
  return marks.first === ideaId ? 1 : marks.second === ideaId ? 2 : null;
}

/**
 * The marks after an option is tapped.
 *
 * Tapping a marked option clears its mark, and a second choice that is left becomes the first.
 * Tapping an unmarked one gives it the next free mark: first, then second. With one pick each,
 * tapping another option moves the mark. With two, and both already given, the tap changes the
 * second choice, since the first was the one chosen with most thought.
 */
export function tapMark(marks: Marks, ideaId: string, each: Each): Marks {
  if (marks.first === ideaId) return { first: marks.second, second: null };
  if (marks.second === ideaId) return { first: marks.first, second: null };
  if (each === 1 || !marks.first) return { first: ideaId, second: null };
  return { first: marks.first, second: ideaId };
}

/** The marks a person has saved in a poll, from the picks the database gave. */
export function marksFrom(picks: readonly Pick<PollPick, 'user_id' | 'idea_id' | 'place'>[], userId: string): Marks {
  const mine = picks.filter((pick) => pick.user_id === userId);
  return { first: mine.find((pick) => pick.place === 1)?.idea_id ?? null, second: mine.find((pick) => pick.place === 2)?.idea_id ?? null };
}

export function sameMarks(a: Marks, b: Marks): boolean {
  return a.first === b.first && a.second === b.second;
}

/** Marks without any option that has since left the poll. A second choice whose first has gone becomes the first. */
export function marksAmong(marks: Marks, options: readonly string[]): Marks {
  const first = marks.first && options.includes(marks.first) ? marks.first : null;
  const second = marks.second && options.includes(marks.second) ? marks.second : null;
  return first ? { first, second } : { first: second, second: null };
}

/** The picks so far in words, for when the marked rows have scrolled away: "1st: Loft · 2nd: Garden flat". Null with nothing marked. */
export function marksLine(marks: Marks, titleOf: (ideaId: string) => string | null | undefined): string | null {
  const parts = [marks.first ? `1st: ${titleOf(marks.first) ?? 'An option'}` : null, marks.second ? `2nd: ${titleOf(marks.second) ?? 'An option'}` : null].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** What to do, said over the options: one tap, or two. */
export function tapHint(each: Each): string {
  return each === 2 ? 'Tap your first choice, then your second.' : 'Tap your choice.';
}

// ---------- Who has voted ----------

/** The members who have not voted in a poll yet, in the order they were given. */
export function waitingOn<M extends { user_id: string }>(members: readonly M[], votes: readonly PollVote[], pollId: string): M[] {
  const voted = new Set(votes.filter((vote) => vote.poll_id === pollId).map((vote) => vote.user_id));
  return members.filter((member) => !voted.has(member.user_id));
}

/** How many of the members have voted. A vote from someone who has since left is not counted. */
export function votedCount(members: readonly { user_id: string }[], votes: readonly PollVote[], pollId: string): number {
  return members.length - waitingOn(members, votes, pollId).length;
}

/** Names as a sentence would list them: "Mom", "Mom and Dad", "Mom, Dad and Ana", "Mom, Dad and 2 more". */
export function namesLine(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

// ---------- Open and closed ----------

/** A group's open polls, newest first. */
export function openPolls<P extends Pick<Poll, 'id' | 'closed_at' | 'created_at'>>(polls: readonly P[]): P[] {
  return polls.filter((poll) => !poll.closed_at).sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
}

/** A group's closed polls, the one closed last first. */
export function closedPolls<P extends Pick<Poll, 'id' | 'closed_at'>>(polls: readonly P[]): (P & { closed_at: string })[] {
  return polls
    .filter((poll): poll is P & { closed_at: string } => Boolean(poll.closed_at))
    .sort((a, b) => b.closed_at.localeCompare(a.closed_at) || a.id.localeCompare(b.id));
}

/** Whether closing a poll can still be undone: for ten minutes after it was closed. The database has the final say. */
export function canReopen(closedAt: string | null | undefined, now: Date): boolean {
  if (!closedAt) return false;
  const since = now.getTime() - new Date(closedAt).getTime();
  return since < UNDO_MINUTES * 60000;
}
