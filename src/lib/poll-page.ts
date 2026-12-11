// What a poll's page and its card show, worked out from what the group's page already loaded
// (`fetchGroup` in `src/lib/data.ts`). The rules for scores, order and ties are in
// `src/lib/polls.ts`. This file puts them together with the group's ideas and members. Nothing
// here asks the database.

import type { GroupData, Idea, Member } from './data';
import { siteName } from './links';
import { placeOf, shortArea } from './places';
import { dayLabel } from './plans';
import { closedPolls, eachOf, firstsWords, hasVoted, leaders, marksAmong, marksFrom, namesLine, NO_MARKS, OPTIONS_MAX, optionsOf, picksOf, scoreWords, standing, UNDO_MINUTES, votedCount, waitingOn, winnerOf, type Each, type Marks, type Poll, type Standing } from './polls';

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
  /** The options the poll holds now: all of them while it is open, and afterwards the ones made for it that did not win and are on no list. */
  held: ReadonlySet<string>;
  /** The options the group has since done. Only a closed poll has any. */
  finished: ReadonlySet<string>;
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
  const onLists = new Set<string>();
  for (const idea of [...group.ideas, ...group.held]) {
    known.set(idea.id, idea);
    onLists.add(idea.id);
  }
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
    held: new Set(options.filter((idea) => idea.poll_id === pollId).map((idea) => idea.id)),
    finished: new Set(options.filter((idea) => !onLists.has(idea.id)).map((idea) => idea.id)),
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

/** What the database says when the top is a tie and no winner was named. */
const TIE_SAID = /it is a tie/i;

/**
 * Why a poll did not close, in words for the person. Someone who has not voted cannot see how the
 * poll stands, so the database may tell them the top is a tie, and they cannot say which wins
 * until they can see the options that tied.
 */
export function closeRefusal(said: string | null | undefined, seesPicks: boolean): string {
  const words = (said ?? '').trim();
  if (TIE_SAID.test(words) && !seesPicks) return 'It is a tie, so someone has to choose which one wins. Vote first, and you can choose.';
  return words || 'Could not close the poll. Try again.';
}

// ---------- The closed poll ----------

/** "Closed by stef · 5 of 5 voted", under the question of a closed poll. */
export function closedLine(closer: string | null, voted: number, of: number): string {
  return `${closer ? `Closed by ${closer}` : 'Closed'} · ${voted} of ${of} voted`;
}

/** A closed poll in its parts: what won, and the rest. */
export type ClosedParts = {
  /** The idea that won. Null when the poll closed with no winner, and when the idea has since been deleted. */
  winner: Idea | null;
  /** The winner's name, which the poll keeps even after the idea is deleted. Null when nothing won. */
  winnerTitle: string | null;
  /** How the winner stood. Null when there is none to show. */
  won: Standing | null;
  /** Every other option, in order. */
  others: Standing[];
};

export function closedParts(view: Pick<PollView, 'poll' | 'options' | 'standing'>): ClosedParts {
  const { poll } = view;
  const winner = poll.winner_idea ? (view.options.find((idea) => idea.id === poll.winner_idea) ?? null) : null;
  return {
    winner,
    winnerTitle: winner?.title ?? poll.winner_title ?? null,
    won: winner ? (view.standing.find((row) => row.ideaId === winner.id) ?? null) : null,
    others: view.standing.filter((row) => row.ideaId !== winner?.id),
  };
}

/** Under the winner's name: "8 points · 3 first choices", or "3 votes" when everyone picked one. */
export function wonLine(row: Pick<Standing, 'score' | 'firsts'>, each: Each): string {
  return each === 2 ? `${scoreWords(row.score, each)} · ${firstsWords(row.firsts)}` : scoreWords(row.score, each);
}

/**
 * Where the winner is now: "Now on your Barcelona list". Once the group has done it, it says so.
 * Null when its list cannot be named.
 */
export function nowOnLine(listName: string | null | undefined, finished: boolean): string | null {
  if (finished) return 'You have done this one';
  const name = listName?.trim();
  return name ? `Now on your ${name} list` : null;
}

/** How many of the rest a closed poll shows before "See all". */
export const OTHERS_SHOWN = 3;

/** What the rest are headed with: "The other 24". With no winner they are all there is: "The options". */
export function othersHeading(count: number, hasWinner: boolean): string {
  if (!hasWinner) return count === 1 ? 'The option' : 'The options';
  return count === 1 ? 'The other one' : `The other ${count}`;
}

/**
 * What is said under the rest of a closed poll. `held` is how many of them the poll still holds,
 * which are the ones made for it. `away` is how many are not with the poll: ideas that went
 * back to their lists, and any put on a list since. Null when there are none of either.
 */
export function othersNote(held: number, away: number): string | null {
  if (held <= 0 && away <= 0) return null;
  if (away <= 0) return held === 1 ? 'It stays here with the poll, off your lists. Open it to put it on a list.' : 'They stay here with the poll, off your lists. Open one to put it on a list.';
  if (held <= 0) return away === 1 ? 'It is back on its list.' : 'They are back on their lists.';
  return 'The ones made for this poll stay here, off your lists. Open one to put it on a list. The rest are on your lists.';
}

/**
 * How many whole minutes are left to undo closing a poll, rounded up, so the last minute says 1.
 * Zero once the time has passed. The database has the final say, on its own clock.
 */
export function undoMinutesLeft(closedAt: string | null | undefined, now: Date): number {
  if (!closedAt) return 0;
  const left = UNDO_MINUTES * 60000 - (now.getTime() - new Date(closedAt).getTime());
  return left <= 0 ? 0 : Math.min(UNDO_MINUTES, Math.ceil(left / 60000));
}

/** Said beside "Undo": how long is left, and what undoing does. */
export function undoLine(minutes: number): string {
  return `${minutes === 1 ? 'For 1 more minute' : `For ${minutes} more minutes`}. Everything goes back as it was, votes included.`;
}

// ---------- The poll's menu ----------

/** What the "..." of a poll offers. An open poll can be changed and closed. Any poll can be deleted. */
export type PollMenu = { rename: boolean; add: boolean; close: boolean; remove: boolean; report: boolean };

export function pollMenu(view: Pick<PollView, 'poll' | 'closed' | 'options'>, userId: string | null | undefined): PollMenu {
  const open = !view.closed;
  return {
    rename: open,
    add: open && view.options.length < OPTIONS_MAX,
    close: open,
    remove: true,
    // Not for whoever started it, which the database refuses too. A poll whose starter has left can be reported by anyone.
    report: Boolean(userId) && view.poll.started_by !== userId,
  };
}

/** The options made for a poll that it still holds: the ones that go with the poll, or to its list, when it is deleted. */
export function madeHeld(view: Pick<PollView, 'options' | 'made' | 'held'>): Idea[] {
  return view.options.filter((idea) => view.made.has(idea.id) && view.held.has(idea.id));
}

/**
 * What "Delete poll" asks, which depends on what the poll holds:
 *   - `made`: it holds options made for it, so there are two things deleting could mean. They can
 *     go on the poll's list as ordinary ideas, or go for good.
 *   - `plain`: it holds none, so there is one. `says` is what becomes of the rest.
 */
export type DeleteAsk = { kind: 'made'; options: Idea[]; listName: string | null } | { kind: 'plain'; says: string };

export function deleteAsk(view: Pick<PollView, 'poll' | 'closed' | 'options' | 'made' | 'held'>, listName: string | null | undefined): DeleteAsk {
  const options = madeHeld(view);
  if (options.length > 0) return { kind: 'made', options, listName: listName?.trim() || null };
  if (!view.closed) return { kind: 'plain', says: view.options.length === 1 ? 'Its idea goes back to its list. Everyone\'s votes go with the poll.' : 'Its ideas go back to their lists. Everyone\'s votes go with the poll.' };
  return { kind: 'plain', says: view.poll.winner_idea ? 'The winner stays on its list and keeps its Group pick label. The votes go with the poll.' : 'The ideas that were in it stay on their lists.' };
}

/** The first choice when a poll holds options made for it: "Put the 3 options on the Barcelona list, then delete the poll". */
export function keepOptionsLabel(count: number, listName: string | null): string {
  const what = count === 1 ? 'the option' : `the ${count} options`;
  return `Put ${what} on ${listName ? `the ${listName} list` : 'the list'}, then delete the poll`;
}

/** The second: "Delete the poll and its 3 options". */
export function dropOptionsLabel(count: number): string {
  return count === 1 ? 'Delete the poll and its option' : `Delete the poll and its ${count} options`;
}

/** "2 people picked it.", for an option about to leave an open poll. Null when nobody did. */
export function pickedByLine(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? '1 person picked it.' : `${count} people picked it.`;
}

/**
 * What to say once an option has left an open poll. `made` is whether it was made for the poll,
 * and so deleted, or borrowed, and so back on its list. `pickers` is how many had picked it.
 */
export function removedLine(title: string, made: boolean, pickers: number): string {
  const gone = made ? `${title} was deleted.` : `${title} is back on its list.`;
  if (pickers <= 0) return gone;
  return `${gone} ${pickers === 1 ? '1 person had picked it.' : `${pickers} people had picked it.`}`;
}

// ---------- The Polls page ----------

/** One closed poll as the Polls page lists it, under "Past polls". */
export type PastPoll = {
  id: string;
  question: string;
  /** "Garden flat won", or "No winner" for a poll closed before anyone voted. */
  won: string;
  /** "Closed today", "Closed yesterday", "Closed Sat 21 Nov". */
  when: string;
  /** The winner's name, which the poll keeps. Null for a poll closed before anyone voted, which has no winner. */
  winner: string | null;
  /** The one line under the question: "Garden flat won · Sat 21 Nov", "No winner · closed today". */
  line: string;
  /**
   * The end of that line, after the winner's name: "won · Sat 21 Nov". The row draws it whole and
   * cuts a long name short to make room, since it is the part that says what happened. Empty for
   * a poll with no winner, whose line is drawn as it is.
   */
  tail: string;
};

/** A group's closed polls, the one closed last first. */
export function pastPolls(polls: readonly Poll[], now: Date): PastPoll[] {
  return closedPolls(polls).map((poll) => {
    const label = dayLabel(new Date(poll.closed_at), now);
    const day = label === 'Today' || label === 'Yesterday' ? label.toLowerCase() : label;
    const winner = poll.winner_title || null;
    // "Won" already says it is over. With no winner the line has to say so itself.
    const tail = winner ? `won · ${day}` : '';
    return {
      id: poll.id,
      question: poll.question,
      won: winner ? `${winner} won` : 'No winner',
      when: `Closed ${day}`,
      winner,
      line: winner ? `${winner} ${tail}` : `No winner · closed ${day}`,
      tail,
    };
  });
}

/** The button that starts a poll, pinned to the foot of the Polls page. */
export const START_A_POLL = 'Start a poll';

/**
 * What the Polls page says to a group that has never had a poll: what a poll is for, in two
 * lines, and three questions to start from. A tap on one opens a new poll with it filled in.
 * `picture` is the small made-up poll drawn over the words: decoration, which a screen reader
 * passes by.
 */
export const POLLS_INTRO = {
  title: "Can't agree? Ask everyone.",
  words: 'Put a few options to a vote. Everyone picks a favorite, and the winner goes on your list.',
  startFrom: 'Start from one of these',
  starters: ['Where do we stay?', 'Which restaurant?', 'What do we watch?'],
  picture: { question: 'Where do we stay?', options: ['Loft near the cathedral', 'Garden apartment', 'Beach studio'] },
} as const;

/** "2 open polls", for a screen reader, beside the heading over the open ones. */
export function openPollsSays(count: number): string {
  return count === 1 ? '1 open poll' : `${count} open polls`;
}

/** What the page says in place of that heading when no poll is open. */
export const NO_OPEN_POLLS = 'No open polls';

/**
 * The New poll page, as the part of a group's address after its id. `question` is one to fill
 * in, for a poll started from one of the questions above. `listId` is the list its winner goes
 * on to begin with.
 */
export function newPollPage({ question, listId }: { question?: string | null; listId?: string | null } = {}): string {
  const asked = [listId ? `list=${encodeURIComponent(listId)}` : null, question ? `question=${encodeURIComponent(question)}` : null].filter(Boolean);
  return asked.length ? `new-poll?${asked.join('&')}` : 'new-poll';
}
