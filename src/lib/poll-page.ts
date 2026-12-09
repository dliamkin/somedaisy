// What a poll's page and its card show, worked out from what the group's page already loaded
// (`fetchGroup` in `src/lib/data.ts`). The rules for scores, order and ties are in
// `src/lib/polls.ts`. This file puts them together with the group's ideas and members. Nothing
// here asks the database.

import type { GroupData, Idea, Member } from './data';
import { siteName } from './links';
import { placeOf, shortArea } from './places';
import { eachOf, hasVoted, leaders, marksAmong, marksFrom, namesLine, NO_MARKS, optionsOf, picksOf, scoreWords, standing, votedCount, waitingOn, winnerOf, type Each, type Marks, type Poll, type Standing } from './polls';

/**
 * One line about an option, under its name: where it is, or the site its link is on, or its
 * note. Null when it has none of them.
 */
export function optionAbout(idea: Pick<Idea, 'title' | 'link' | 'note' | 'place'>): string | null {
  const place = placeOf(idea.place);
  if (place) {
    const where = shortArea(place.area) || place.name;
    // A place named after its idea, with no area, would only say the name twice.
    if (where && where.trim().toLowerCase() !== idea.title.trim().toLowerCase()) return where;
  }
  const site = idea.link ? siteName(idea.link) : '';
  if (site) return site;
  const note = (idea.note ?? '').replace(/\s+/g, ' ').trim();
  return note || null;
}

/** Everything a poll's page needs to know about one poll, for the person looking. */
export type PollView = {
  poll: Poll;
  each: Each;
  closed: boolean;
  /** The poll's options, in the order they were added. An option whose idea cannot be found is left out. */
  options: Idea[];
  /** The options that were made for the poll, by idea id. The rest were borrowed from a list. */
  made: ReadonlySet<string>;
  /** Whether the person looking has voted. */
  voted: boolean;
  /** Whether they can see what people chose: once they have voted, and once the poll is closed. */
  seesPicks: boolean;
  /** How many of the group's members have voted, and how many members there are. */
  votedCount: number;
  of: number;
  /** The members who have not voted. */
  waiting: Member[];
  /** What the person looking chose. Empty before they vote. */
  mine: Marks;
  /** How the poll stands, from the picks the person looking can see. All at nothing before they vote. */
  standing: Standing[];
  /** How many people's picks are counted in `standing`. */
  ballots: number;
};

type Group = Pick<GroupData, 'polls' | 'ideas' | 'held' | 'members'>;

/**
 * One poll as its page shows it. Null when the poll is not there: it was deleted, or polls are
 * not set up. `done` are the group's finished ideas, for a closed poll whose options have since
 * been done: without them those options are left out.
 */
export function viewPoll(group: Group, pollId: string, userId: string | null | undefined, done: readonly Idea[] = []): PollView | null {
  const polls = group.polls;
  const poll = polls?.polls.find((p) => p.id === pollId) ?? null;
  if (!polls || !poll) return null;
  const each = eachOf(poll);
  const known = new Map<string, Idea>();
  for (const idea of done) known.set(idea.id, idea);
  for (const idea of group.ideas) known.set(idea.id, idea);
  for (const idea of group.held) known.set(idea.id, idea);
  const rows = optionsOf(polls.options, pollId);
  const options = rows.flatMap((row) => {
    const idea = known.get(row.idea_id);
    return idea ? [idea] : [];
  });
  const ids = options.map((idea) => idea.id);
  const picks = picksOf(polls.picks, pollId);
  const voted = hasVoted(polls.votes, pollId, userId);
  const closed = Boolean(poll.closed_at);
  return {
    poll,
    each,
    closed,
    options,
    made: new Set(rows.filter((row) => row.made).map((row) => row.idea_id)),
    voted,
    seesPicks: voted || closed,
    votedCount: votedCount(group.members, polls.votes, pollId),
    of: group.members.length,
    waiting: waitingOn(group.members, polls.votes, pollId),
    mine: userId ? marksAmong(marksFrom(picks, userId), ids) : NO_MARKS,
    standing: standing(ids, picks, each),
    ballots: new Set(picks.map((pick) => pick.user_id)).size,
  };
}

/** A group's open polls as their cards show them, newest first. */
export function openPollViews(group: Group, userId: string | null | undefined): PollView[] {
  const polls = group.polls?.polls ?? [];
  return polls
    .filter((poll) => !poll.closed_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
    .flatMap((poll) => {
      const view = viewPoll(group, poll.id, userId);
      return view ? [view] : [];
    });
}

/**
 * How much of an option's bar is filled, from 0 to 1: its score out of the most it could have,
 * which is every voter's first choice.
 */
export function barPart(score: number, ballots: number, each: Each): number {
  const most = ballots * (each === 2 ? 2 : 1);
  return most > 0 ? Math.max(0, Math.min(1, score / most)) : 0;
}

/** An option's score as a number and its word, drawn in two sizes: "6" and "points". */
export function scoreParts(score: number, each: Each): { count: string; word: string } {
  const [count, word] = scoreWords(score, each).split(' ');
  return { count, word };
}

/** How many options nobody picked there have to be before they are folded away. */
export const FOLD_FROM = 4;

/**
 * The standings in two parts: what is on show, and what is folded away under "Show the 19 nobody
 * picked". Options nobody picked are folded once there are several of them, and only when
 * someone has picked something: a poll with no votes shows every option.
 */
export function foldUnpicked(rows: readonly Standing[]): { shown: Standing[]; folded: Standing[] } {
  const picked = rows.filter((row) => row.score > 0);
  const unpicked = rows.filter((row) => row.score <= 0);
  if (picked.length === 0 || unpicked.length < FOLD_FROM) return { shown: [...rows], folded: [] };
  return { shown: picked, folded: unpicked };
}

/** The button that unfolds them: "Show the 19 nobody picked". */
export function foldLabel(count: number): string {
  return `Show the ${count} nobody picked`;
}

/** Whether an option is ahead: at the top with at least one pick. */
export function isAhead(row: Standing): boolean {
  return row.place === 1 && row.score > 0;
}

/** "Asked by you · 3 of 5 voted", under the question of a poll someone is voting in. */
export function askedLine(asker: string | null, voted: number, of: number): string {
  return [asker ? `Asked by ${asker}` : null, `${voted} of ${of} voted`].filter(Boolean).join(' · ');
}

/** "Waiting on Mom and Dad", over the standings. Null when nobody is left to wait for. */
export function waitingLine(names: readonly string[]): string | null {
  return names.length === 0 ? null : `Waiting on ${namesLine(names)}`;
}

/**
 * What to say after "Nudge" was tapped. `nudged` are the names of the people a notification was
 * sent to. With none, everyone waiting was nudged within the last day, has nudges switched off,
 * or has muted the group or the list, and the app does not say which.
 */
export function nudgedLine(nudged: readonly string[]): string {
  if (nudged.length === 0) return 'Nobody new to nudge. People are nudged about a poll once a day at most.';
  if (nudged.length === 1) return `Nudged ${nudged[0]}.`;
  if (nudged.length === 2) return `Nudged ${nudged[0]} and ${nudged[1]}.`;
  return `Nudged ${nudged.length} people.`;
}

// ---------- Closing ----------

/**
 * What "Close the poll" asks, which depends on how the poll stands:
 *   - `leader`: one option is ahead, and it wins.
 *   - `tie`: several are level at the top, and the person closing says which wins.
 *   - `nobody`: no one has voted, and it closes with no winner.
 *   - `unseen`: people have voted, and the person looking has not, so they cannot see how it
 *     stands. The database works out the winner, and refuses if the top is a tie.
 */
export type CloseAsk =
  | { kind: 'leader'; winner: Idea; score: number }
  | { kind: 'tie'; tied: Idea[] }
  | { kind: 'nobody' }
  | { kind: 'unseen' };

export function closeAsk(view: Pick<PollView, 'options' | 'standing' | 'seesPicks' | 'votedCount' | 'ballots'>): CloseAsk {
  // Counted from who has voted, which everyone can see, and from the picks, in case the two disagree for a moment.
  if (view.votedCount === 0 && view.ballots === 0) return { kind: 'nobody' };
  if (!view.seesPicks) return { kind: 'unseen' };
  const ideaOf = (ideaId: string) => view.options.find((idea) => idea.id === ideaId) ?? null;
  const one = winnerOf(view.standing);
  const winner = one ? ideaOf(one.ideaId) : null;
  if (one && winner) return { kind: 'leader', winner, score: one.score };
  const tied = leaders(view.standing).flatMap((row) => {
    const idea = ideaOf(row.ideaId);
    return idea ? [idea] : [];
  });
  if (tied.length > 1) return { kind: 'tie', tied };
  return { kind: 'nobody' };
}

/** "Gràcia garden apartment wins with 8 points." */
export function winsLine(title: string, score: number, each: Each): string {
  return `${title} wins with ${scoreWords(score, each)}.`;
}

/** "Mom hasn't voted yet.", said before closing. Null when everyone has. */
export function notVotedLine(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} hasn't voted yet.`;
  if (names.length === 2) return `${names[0]} and ${names[1]} haven't voted yet.`;
  return `${names.length} people haven't voted yet.`;
}
